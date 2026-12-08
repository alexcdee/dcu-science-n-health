import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type FakeScript = { src: string; onload?: () => void; onerror?: () => void; remove: () => void };
let scripts: FakeScript[];
let fakeWindow: { turnstile?: object };

const load = async () => (await import("@/lib/turnstile-loader")).loadTurnstile;

beforeEach(() => {
  vi.resetModules();
  scripts = [];
  fakeWindow = {};
  vi.stubGlobal("window", fakeWindow);
  vi.stubGlobal("document", {
    createElement: () => ({ src: "", remove: vi.fn() }),
    head: { appendChild: (script: FakeScript) => scripts.push(script) },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("loadTurnstile", () => {
  it("adds the script once and resolves every waiter when it loads", async () => {
    const loadTurnstile = await load();
    const waiters = [loadTurnstile(), loadTurnstile(), loadTurnstile()];
    expect(scripts).toHaveLength(1);
    fakeWindow.turnstile = { id: "api" };
    scripts[0].onload?.();
    expect(await Promise.all(waiters)).toEqual(Array(3).fill(fakeWindow.turnstile));
  });

  it("reuses an already loaded API", async () => {
    fakeWindow.turnstile = { id: "api" };
    expect(await (await load())()).toBe(fakeWindow.turnstile);
    expect(scripts).toHaveLength(0);
  });

  it("can be retried after a failure", async () => {
    const loadTurnstile = await load();
    const first = loadTurnstile();
    scripts[0].onerror?.();
    await expect(first).rejects.toThrow("could not load");
    expect(scripts[0].remove).toHaveBeenCalled();

    const second = loadTurnstile();
    expect(scripts).toHaveLength(2);
    scripts[1].onload?.();
    await expect(second).rejects.toThrow("could not load");
  });
});
