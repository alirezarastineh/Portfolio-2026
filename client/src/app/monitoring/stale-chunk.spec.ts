import { afterEach, describe, expect, it, vi } from "vitest";

import { loaderSource } from "../../../vite-plugins/boot-after-paint";
import { isStaleChunkError, recoverFromStaleChunk } from "./stale-chunk";

const CHROME = new TypeError(
  "Failed to fetch dynamically imported module: https://alirezarastineh.me/assets/admin-hero.page-76P5sRAO.js",
);
const FIREFOX = new TypeError(
  "error loading dynamically imported module: https://example.test/a.js",
);
const SAFARI = new TypeError("Importing a module script failed.");

const OLD = "/assets/index-OLD11111.js";
const NEW = "/assets/index-NEW22222.js";

/** The build's own loader, as the page holds it: it names the entry file the app starts from. */
const loaderOf = (entry: string): string =>
  `<script id="app-boot">${loaderSource(entry, [])}</script>`;

/** What the server sends: a page with its loader (`ok` false: an error status), or a failed request. */
type Server = { page: string; ok: boolean } | Error;

const serving = (entry: string): Server => ({ page: loaderOf(entry), ok: true });

/**
 * A tab running the build OLD: its loader in the document, a session storage, a location that records where it
 * was sent, and a server that answers as given.
 */
function tab(server: Server, stored?: string) {
  document.head.innerHTML = loaderOf(OLD);
  const store = new Map<string, string>(
    stored === undefined ? [] : [["stale-chunk-reloaded-at", stored]],
  );
  const assign = vi.fn<(url: string) => void>();
  const get = vi.fn<(url: string, init: RequestInit) => Promise<Pick<Response, "ok" | "text">>>(
    () =>
      server instanceof Error
        ? Promise.reject(server)
        : Promise.resolve({ ok: server.ok, text: () => Promise.resolve(server.page) }),
  );
  const win = {
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    },
    location: { assign, href: "https://example.test/en/writing" },
    document,
    fetch: get,
  };
  return { win, assign, get, store };
}

afterEach(() => {
  document.head.innerHTML = "";
});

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
  it("loads the page afresh, once, when the server serves another build", async () => {
    const { win, assign, get, store } = tab(serving(NEW));
    await expect(recoverFromStaleChunk(win, CHROME, "/admin/hero", 100_000)).resolves.toBe(true);
    expect(get).toHaveBeenCalledExactlyOnceWith("https://example.test/en/writing", {
      cache: "no-store",
    });
    expect(assign).toHaveBeenCalledExactlyOnceWith("/admin/hero");
    expect(store.get("stale-chunk-reloaded-at")).toBe("100000");
  });

  it("leaves the page alone on the same build: the visitor's own click cancels imports too", async () => {
    const { win, assign, store } = tab(serving(OLD));
    await expect(recoverFromStaleChunk(win, SAFARI, "/en/writing", 100_000)).resolves.toBe(false);
    expect(assign).not.toHaveBeenCalled();
    expect(store.size).toBe(0);
  });

  it("leaves the page alone when the server cannot be reached", async () => {
    const { win, assign } = tab(new TypeError("Load failed"));
    await expect(recoverFromStaleChunk(win, FIREFOX, "/en", 100_000)).resolves.toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });

  it("leaves the page alone when the server answers with an error", async () => {
    const { win, assign } = tab({ page: loaderOf(NEW), ok: false });
    await expect(recoverFromStaleChunk(win, CHROME, "/en", 100_000)).resolves.toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });

  it("leaves the page alone when the answer is no page of the app", async () => {
    const { win, assign } = tab({ page: "<html><body>Bad gateway</body></html>", ok: true });
    await expect(recoverFromStaleChunk(win, CHROME, "/en", 100_000)).resolves.toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });

  it("leaves a tab without its loader alone", async () => {
    const { win, assign } = tab(serving(NEW));
    document.head.innerHTML = "";
    await expect(recoverFromStaleChunk(win, CHROME, "/en", 100_000)).resolves.toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });

  it("does one recovery for the error that the router and the error handler both see", async () => {
    const { win, assign, get } = tab(serving(NEW));
    const both = await Promise.all([
      recoverFromStaleChunk(win, CHROME, "/admin/hero", 100_000),
      recoverFromStaleChunk(win, CHROME, "/admin/experience", 100_000),
    ]);
    expect(both).toEqual([true, true]);
    expect(assign).toHaveBeenCalledExactlyOnceWith("/admin/hero");
    expect(get).toHaveBeenCalledOnce();
  });

  it("does not reload twice for an error that arrives a moment after the reload began", async () => {
    const { win, assign } = tab(serving(NEW));
    await recoverFromStaleChunk(win, CHROME, "/admin/hero", 100_000);
    await expect(recoverFromStaleChunk(win, CHROME, "/admin/experience", 100_050)).resolves.toBe(
      true,
    );
    expect(assign).toHaveBeenCalledOnce();
  });

  it("reports a second failure soon after a reload, as the new build then lacks the file too", async () => {
    const { win, assign, get } = tab(serving(NEW), "100000");
    await expect(recoverFromStaleChunk(win, CHROME, "/admin/hero", 110_000)).resolves.toBe(false);
    expect(assign).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it("reloads again for a later deploy", async () => {
    const { win, assign } = tab(serving(NEW), "100000");
    await expect(recoverFromStaleChunk(win, CHROME, "/admin/hero", 131_000)).resolves.toBe(true);
    expect(assign).toHaveBeenCalledOnce();
  });

  it("does not touch other errors", async () => {
    const { win, assign, get } = tab(serving(NEW));
    await expect(recoverFromStaleChunk(win, new Error("boom"), "/en", 100_000)).resolves.toBe(
      false,
    );
    expect(assign).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it("does not reload a tab that cannot remember it did", async () => {
    const { win, assign } = tab(serving(NEW));
    Object.defineProperty(win, "sessionStorage", {
      get() {
        throw new DOMException("denied", "SecurityError");
      },
    });
    await expect(recoverFromStaleChunk(win, SAFARI, "/en", 100_000)).resolves.toBe(false);
    expect(assign).not.toHaveBeenCalled();
  });
});
