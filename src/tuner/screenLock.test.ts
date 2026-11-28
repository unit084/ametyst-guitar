import { describe, expect, it, vi } from "vitest";
import { createScreenLock } from "./screenLock";

const sentinel = () => ({ release: vi.fn(async () => {}) });
const settle = () => new Promise((r) => setTimeout(r));

describe("createScreenLock", () => {
  it("holds a lock between on() and off()", async () => {
    const s = sentinel();
    const lock = createScreenLock(async () => s);
    lock.on();
    await settle();
    expect(s.release).not.toHaveBeenCalled();
    lock.off();
    expect(s.release).toHaveBeenCalledTimes(1);
  });

  it("releases a request that resolves after off()", async () => {
    const s = sentinel();
    let grant!: (v: typeof s) => void;
    const lock = createScreenLock(() => new Promise((r) => (grant = r)));
    lock.on();
    lock.off();
    grant(s);
    await settle();
    expect(s.release).toHaveBeenCalledTimes(1);
  });

  it("takes the lock again on refresh() only while on", async () => {
    const locks = [sentinel(), sentinel()];
    const request = vi.fn(async () => locks[request.mock.calls.length - 1]);
    const lock = createScreenLock(request);
    lock.refresh();
    expect(request).not.toHaveBeenCalled();
    lock.on();
    await settle();
    lock.refresh(); // the page became visible again
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    lock.off();
    expect(locks[1].release).toHaveBeenCalled();
    expect(locks[0].release).toHaveBeenCalled();
  });

  it("survives a browser without the API or a refusal", async () => {
    const none = createScreenLock(() => undefined);
    const refused = createScreenLock(async () => {
      throw new DOMException("low battery", "NotAllowedError");
    });
    for (const lock of [none, refused]) {
      lock.on();
      await settle();
      expect(() => lock.off()).not.toThrow();
    }
  });
});
