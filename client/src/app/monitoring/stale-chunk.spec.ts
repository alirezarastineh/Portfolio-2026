import { describe, expect, it, vi } from "vitest";

import { isStaleChunkError, recoverFromStaleChunk } from "./stale-chunk";

const CHROME = new TypeError(
  "Failed to fetch dynamically imported module: https://alirezarastineh.me/assets/admin-hero.page-76P5sRAO.js",
);
const FIREFOX = new TypeError(
  "error loading dynamically imported module: https://example.test/a.js",
);
const SAFARI = new TypeError("Importing a module script failed.");

/** A tab with a real-enough session storage, and a location that records where it was sent. */
function tab(stored?: string) {
  const store = new Map<string, string>(
    stored === undefined ? [] : [["stale-chunk-reloaded-at", stored]],
  );
  const assign = vi.fn<(url: string) => void>();
  const win = {
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    },
    location: { assign },
  };
  return { win, assign, store };
}

describe("isStaleChunkError", () => {
  it("knows each engine's words for a script file that is gone", () => {
    for (const error of [CHROME, FIREFOX, SAFARI]) {
      expect(isStaleChunkError(error)).toBe(true);
    }
  });

  it("leaves every other error alone", () => {
    expect(isStaleChunkError(new Error("boom"))).toBe(false);
    expect(isStaleChunkError(new TypeError("Cannot read properties of undefined"))).toBe(false);
    expect(isStaleChunkError("Failed to fetch dynamically imported module")).toBe(false);
    expect(isStaleChunkError(undefined)).toBe(false);
  });
});

describe("recoverFromStaleChunk", () => {
  it("loads the page afresh, once, and says the error is dealt with", () => {
    const { win, assign, store } = tab();
    expect(recoverFromStaleChunk(win, CHROME, "/admin/hero", 100_000)).toBe(true);
    expect(assign).toHaveBeenCalledExactlyOnceWith("/admin/hero");
    expect(store.get("stale-chunk-reloaded-at")).toBe("100000");
  });

  it("does not reload twice for the error the router passes on a moment later", () => {
    const { win, assign } = tab();
    recoverFromStaleChunk(win, CHROME, "/admin/hero", 100_000);
    expect(recoverFromStaleChunk(win, CHROME, "/admin/experience", 100_050)).toBe(true);
    expect(assign).toHaveBeenCalledOnce();
  });

  it("reports a second failure soon after a reload, as the file is then really missing", () => {
    const { win, assign } = tab("100000");
    expect(recoverFromStaleChunk(win, CHROME, "/admin/hero", 110_000)).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });

  it("reloads again for a later deploy", () => {
    const { win, assign } = tab("100000");
    expect(recoverFromStaleChunk(win, CHROME, "/admin/hero", 131_000)).toBe(true);
    expect(assign).toHaveBeenCalledOnce();
  });

  it("does not touch other errors", () => {
    const { win, assign } = tab();
    expect(recoverFromStaleChunk(win, new Error("boom"), "/en", 100_000)).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });

  it("does not reload a tab that cannot remember it did", () => {
    const { win, assign } = tab();
    Object.defineProperty(win, "sessionStorage", {
      get() {
        throw new DOMException("denied", "SecurityError");
      },
    });
    expect(recoverFromStaleChunk(win, SAFARI, "/en", 100_000)).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });
});
