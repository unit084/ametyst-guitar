import { describe, expect, it, vi } from "vitest";
import { createMic, type MicState } from "./mic";

class FakeTrack {
  readyState: "live" | "ended" = "live";
  muted = false;
  onended: (() => void) | null = null;
  onmute: (() => void) | null = null;
  onunmute: (() => void) | null = null;
  stop = vi.fn(() => {
    this.readyState = "ended";
  });
}

class FakeStream {
  track = new FakeTrack();
  getTracks() {
    return [this.track];
  }
  getAudioTracks() {
    return [this.track];
  }
}

class FakeContext {
  state: "running" | "suspended" | "closed" | "interrupted" = "suspended";
  sampleRate = 48000;
  onstatechange: (() => void) | null = null;
  analyser = {
    fftSize: 0,
    getFloatTimeDomainData: vi.fn((b: Float32Array) => b.fill(0.25)),
  };
  resume = vi.fn(async () => {
    this.setState("running");
  });
  close = vi.fn(async () => {
    this.setState("closed");
  });
  createMediaStreamSource = vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() }));
  createAnalyser = vi.fn(() => this.analyser);
  setState(s: FakeContext["state"]) {
    this.state = s;
    this.onstatechange?.();
  }
}

function setup(gum?: () => Promise<unknown>) {
  const ctx = new FakeContext();
  const stream = new FakeStream();
  const getUserMedia = vi.fn(gum ?? (async () => stream));
  const mic = createMic({
    getUserMedia: getUserMedia as never,
    createContext: () => ctx as never,
  });
  return { ctx, stream, getUserMedia, mic };
}

describe("createMic", () => {
  it("starts idle", () => {
    expect(setup().mic.state()).toBe("idle");
  });

  it("goes to denied on NotAllowedError", async () => {
    const { mic } = setup(async () => {
      throw new DOMException("no", "NotAllowedError");
    });
    await mic.start();
    expect(mic.state()).toBe("denied");
  });

  it("goes to error on other getUserMedia failures", async () => {
    const { mic } = setup(async () => {
      throw new DOMException("busy", "NotReadableError");
    });
    await mic.start();
    expect(mic.state()).toBe("error");
  });

  it("is unsupported without navigator.mediaDevices", async () => {
    vi.stubGlobal("navigator", {});
    const mic = createMic({ createContext: () => new FakeContext() as never });
    await mic.start();
    expect(mic.state()).toBe("unsupported");
    vi.unstubAllGlobals();
  });

  it("runs after a successful start with raw-audio constraints", async () => {
    const { mic, getUserMedia, ctx } = setup();
    const seen: MicState[] = [];
    mic.onState((s) => seen.push(s));
    await mic.start();
    expect(mic.state()).toBe("running");
    expect(seen).toContain("starting");
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    expect(ctx.analyser.fftSize).toBe(4096);
    const buf = new Float32Array(4096);
    expect(mic.read(buf)).toBe(true);
    expect(buf[0]).toBeCloseTo(0.25);
    expect(mic.sampleRate()).toBe(48000);
  });

  it("goes to suspended when the context is suspended, and back on resume()", async () => {
    const { mic, ctx } = setup();
    await mic.start();
    ctx.setState("suspended");
    expect(mic.state()).toBe("suspended");
    expect(mic.read(new Float32Array(16))).toBe(false);
    await mic.resume();
    expect(mic.state()).toBe("running");
  });

  it("treats Safari's 'interrupted' state as suspended", async () => {
    const { mic, ctx } = setup();
    await mic.start();
    ctx.setState("interrupted");
    expect(mic.state()).toBe("suspended");
  });

  it("re-acquires the microphone on resume when the track ended", async () => {
    const { mic, stream, getUserMedia } = setup();
    await mic.start();
    stream.track.readyState = "ended";
    stream.track.onended?.();
    expect(mic.state()).toBe("suspended");
    await mic.resume();
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(mic.state()).toBe("running");
  });

  it("stop() releases the track and returns to idle", async () => {
    const { mic, stream, ctx } = setup();
    await mic.start();
    mic.stop();
    expect(stream.track.stop).toHaveBeenCalled();
    expect(ctx.close).toHaveBeenCalled();
    expect(mic.state()).toBe("idle");
  });

  it("releases the mic when stop() happens while permission is still pending", async () => {
    let grant!: (s: unknown) => void;
    const late = new FakeStream();
    const { mic, ctx } = setup(() => new Promise((r) => (grant = r)));
    const starting = mic.start();
    mic.stop();
    grant(late);
    await starting;
    expect(late.track.stop).toHaveBeenCalled();
    expect(ctx.createMediaStreamSource).not.toHaveBeenCalled();
    expect(mic.state()).toBe("idle");
  });

  it("stays idle when permission is refused after stop()", async () => {
    let refuse!: (e: unknown) => void;
    const { mic } = setup(() => new Promise((_r, reject) => (refuse = reject)));
    const starting = mic.start();
    mic.stop();
    refuse(new DOMException("no", "NotAllowedError"));
    await starting;
    expect(mic.state()).toBe("idle");
  });

  it("onState returns an unsubscribe function", async () => {
    const { mic } = setup();
    const fn = vi.fn();
    const off = mic.onState(fn);
    off();
    await mic.start();
    expect(fn).not.toHaveBeenCalled();
  });

  it("runs one getUserMedia for two quick taps on Wznów and leaves no extra stream live", async () => {
    const streams: FakeStream[] = [];
    const { ctx, mic, getUserMedia } = setup(async () => {
      const st = new FakeStream();
      streams.push(st);
      await new Promise((r) => setTimeout(r, 5));
      return st;
    });
    await mic.start();
    streams[0].track.readyState = "ended";
    ctx.setState("suspended");
    expect(mic.state()).toBe("suspended");

    await Promise.all([mic.resume(), mic.resume()]);
    expect(getUserMedia).toHaveBeenCalledTimes(2); // start + one resume
    expect(streams.filter((s) => s.track.readyState === "live")).toHaveLength(1);
    expect(mic.state()).toBe("running");
  });

  it("treats a muted track as suspended and recovers on unmute", async () => {
    const { mic, stream } = setup();
    await mic.start();
    expect(mic.state()).toBe("running");
    stream.track.muted = true;
    stream.track.onmute?.();
    expect(mic.state()).toBe("suspended");
    stream.track.muted = false;
    stream.track.onunmute?.();
    expect(mic.state()).toBe("running");
  });

  it("re-acquires the mic on resume when the track stayed muted", async () => {
    const { mic, stream, getUserMedia } = setup();
    await mic.start();
    stream.track.muted = true;
    stream.track.onmute?.();
    await mic.resume();
    expect(getUserMedia).toHaveBeenCalledTimes(2);
  });
});
