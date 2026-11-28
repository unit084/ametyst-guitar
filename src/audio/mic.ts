/**
 * Microphone + AudioContext lifecycle for iOS Safari.
 *
 * - start() must be called from a user gesture: the AudioContext is created
 *   and resumed synchronously inside that gesture, before awaiting the mic.
 * - Safari suspends/interrupts the context when the screen locks or the app
 *   goes to the background, and may end the mic track or leave it live but
 *   muted. All of these map to "suspended"; resume() (from a tap) restores it
 *   without a reload. Concurrent resume() calls share one attempt.
 */
export type MicState = "idle" | "starting" | "running" | "suspended" | "denied" | "unsupported" | "error";

type GetUserMedia = (c: MediaStreamConstraints) => Promise<MediaStream>;

export type MicDeps = {
  getUserMedia?: GetUserMedia;
  createContext?: () => AudioContext;
};

export type Mic = {
  state: () => MicState;
  onState(fn: (s: MicState) => void): () => void;
  start(): Promise<void>;
  resume(): Promise<void>;
  stop(): void;
  read(buf: Float32Array<ArrayBuffer>): boolean;
  sampleRate(): number;
};

const FFT_SIZE = 4096;

const CONSTRAINTS: MediaStreamConstraints = {
  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
};

function defaultGetUserMedia(): GetUserMedia | undefined {
  const md = globalThis.navigator?.mediaDevices;
  return md?.getUserMedia ? (c) => md.getUserMedia(c) : undefined;
}

function defaultCreateContext(): AudioContext {
  return new AudioContext({ latencyHint: "interactive" });
}

export function createMic(deps: MicDeps = {}): Mic {
  const getUserMedia = deps.getUserMedia ?? defaultGetUserMedia();
  const createContext = deps.createContext ?? defaultCreateContext;

  let current: MicState = "idle";
  const listeners = new Set<(s: MicState) => void>();
  let ctx: AudioContext | null = null;
  let stream: MediaStream | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let analyser: AnalyserNode | null = null;
  let resuming: Promise<void> | null = null;

  function set(s: MicState) {
    if (s === current) return;
    current = s;
    for (const fn of listeners) fn(s);
  }

  /** No usable input: track gone, ended, or muted by the system (interruption). */
  function trackEnded(): boolean {
    const t = stream?.getAudioTracks()[0];
    return !t || t.readyState === "ended" || t.muted;
  }

  function onContextState() {
    if (!ctx) return;
    if (ctx.state === "running") {
      if (current === "suspended" && !trackEnded()) set("running");
    } else if (current === "running") {
      set("suspended");
    }
  }

  function onVisibility() {
    if (!ctx || current !== "running") return;
    if (globalThis.document?.visibilityState === "visible" && (ctx.state !== "running" || trackEnded())) {
      set("suspended");
    }
  }

  async function acquire(): Promise<void> {
    const owner = ctx;
    if (!owner || !getUserMedia) return;
    stream?.getTracks().forEach((t) => t.stop());
    source?.disconnect();
    const granted = await getUserMedia(CONSTRAINTS);
    if (ctx !== owner) {
      // stop() ran while the permission prompt was open: don't keep listening.
      granted.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = granted;
    const track = stream.getAudioTracks()[0];
    if (track) {
      track.onended = () => {
        if (current === "running") set("suspended");
      };
      // Safari keeps the track live but muted after a call or Siri.
      track.onmute = () => {
        if (current === "running") set("suspended");
      };
      track.onunmute = () => {
        if (current === "suspended" && ctx?.state === "running" && !trackEnded()) set("running");
      };
    }
    source = ctx.createMediaStreamSource(stream);
    if (!analyser) {
      analyser = ctx.createAnalyser();
      analyser.fftSize = FFT_SIZE;
    }
    source.connect(analyser);
  }

  function failWith(e: unknown) {
    const name = (e as { name?: string } | null)?.name;
    set(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "error");
  }

  return {
    state: () => current,

    onState(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    async start() {
      if (current === "running" || current === "starting") return;
      if (!getUserMedia) {
        set("unsupported");
        return;
      }
      set("starting");
      globalThis.document?.addEventListener?.("visibilitychange", onVisibility);
      let owner: AudioContext | null = null;
      try {
        // Create + resume inside the gesture, before any await.
        ctx ??= createContext();
        owner = ctx;
        ctx.onstatechange = onContextState;
        const resumed = ctx.resume();
        await acquire();
        await resumed;
        if (ctx !== owner) return; // stopped meanwhile
        set(ctx.state === "running" ? "running" : "suspended");
      } catch (e) {
        if (ctx === owner) failWith(e);
      }
    },

    resume() {
      if (!ctx) return this.start();
      // A second tap while the first is still asking for the mic must not
      // open a second stream (the first would be left live).
      resuming ??= (async () => {
        const owner = ctx!;
        try {
          const resumed = owner.resume();
          if (trackEnded()) await acquire();
          await resumed;
          if (ctx !== owner) return;
          set(owner.state === "running" ? "running" : "suspended");
        } catch (e) {
          if (ctx === owner) failWith(e);
        } finally {
          resuming = null;
        }
      })();
      return resuming;
    },

    stop() {
      stream?.getTracks().forEach((t) => t.stop());
      source?.disconnect();
      if (ctx) {
        ctx.onstatechange = null;
        void ctx.close().catch(() => {});
      }
      stream = null;
      source = null;
      analyser = null;
      ctx = null;
      globalThis.document?.removeEventListener?.("visibilitychange", onVisibility);
      set("idle");
    },

    read(buf) {
      if (current !== "running" || !analyser) return false;
      analyser.getFloatTimeDomainData(buf);
      return true;
    },

    sampleRate: () => ctx?.sampleRate ?? 48000,
  };
}
