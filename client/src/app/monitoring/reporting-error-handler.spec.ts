import { DOCUMENT } from "@angular/common";
import { PLATFORM_ID } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sentry = vi.hoisted(() => ({
  init: vi.fn<(options: Record<string, unknown>) => void>(),
  captureException: vi.fn<(error: unknown) => void>(),
}));
vi.mock("@sentry/browser", () => sentry);

import { loaderSource } from "../../../vite-plugins/boot-after-paint";
import { ReportingErrorHandler, SENTRY_DSN } from "./reporting-error-handler";

const DSN = "https://key@o1.ingest.sentry.io/1";

/** A script file that failed to load: Chrome's words for the import that asked for it. */
const STALE = new TypeError(
  "Failed to fetch dynamically imported module: https://example.test/assets/admin-hero.page-76P5sRAO.js",
);

const OLD = "/assets/index-OLD11111.js";
const NEW = "/assets/index-NEW22222.js";

/** The build's own loader, as the page holds it: it names the entry file the app starts from. */
const loaderOf = (entry: string): string =>
  `<script id="app-boot">${loaderSource(entry, [])}</script>`;

/**
 * A tab running the build OLD that reloaded `reloadedAgo` ms ago, if it did, on a server that now serves the
 * build `served`; its location records where it was sent.
 */
function tab(served: string, reloadedAgo?: number) {
  document.head.innerHTML = loaderOf(OLD);
  const store = new Map<string, string>(
    reloadedAgo === undefined
      ? []
      : [["stale-chunk-reloaded-at", String(Date.now() - reloadedAgo)]],
  );
  const assign = vi.fn<(url: string) => void>();
  const view = {
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    },
    location: { assign, href: "https://example.test/admin/experience" },
    document,
    fetch: () => Promise.resolve({ ok: true, text: () => Promise.resolve(loaderOf(served)) }),
  };
  return { view, assign };
}

function handler(
  platform: "browser" | "server",
  dsn: string | undefined,
  view?: ReturnType<typeof tab>["view"],
): ReportingErrorHandler {
  TestBed.configureTestingModule({
    providers: [
      ReportingErrorHandler,
      { provide: PLATFORM_ID, useValue: platform },
      { provide: SENTRY_DSN, useValue: dsn },
      ...(view ? [{ provide: DOCUMENT, useValue: { defaultView: view } }] : []),
    ],
  });
  return TestBed.inject(ReportingErrorHandler);
}

/** Long enough for a dynamic import that is going to happen to have happened. */
const settle = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 50);
  });

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.clearAllMocks();
  TestBed.resetTestingModule();
  document.head.innerHTML = "";
});

describe("ReportingErrorHandler", () => {
  it("still logs errors to the console", () => {
    const error = new Error("boom");
    handler("browser", undefined).handleError(error);
    expect(console.error).toHaveBeenCalledWith(error);
  });

  it("reports to Sentry in the browser when a DSN is configured", async () => {
    const error = new Error("boom");
    handler("browser", DSN).handleError(error);
    await vi.waitFor(() => expect(sentry.captureException).toHaveBeenCalledWith(error));
    expect(sentry.init).toHaveBeenCalledOnce();
    expect(sentry.init.mock.calls[0]?.[0]).toMatchObject({
      dsn: DSN,
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
      },
    });
  });

  it("never loads Sentry during server rendering", async () => {
    handler("server", DSN).handleError(new Error("boom"));
    await settle();
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  it("does nothing beyond logging without a DSN", async () => {
    handler("browser", "").handleError(new Error("boom"));
    await settle();
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  it("loads the page afresh for a script file a deploy replaced, and does not report it", async () => {
    const { view, assign } = tab(NEW);
    handler("browser", DSN, view).handleError(STALE);
    await vi.waitFor(() =>
      expect(assign).toHaveBeenCalledExactlyOnceWith("https://example.test/admin/experience"),
    );
    await settle();
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  it("loads the page afresh even where nothing is reported", async () => {
    const { view, assign } = tab(NEW);
    handler("browser", undefined, view).handleError(STALE);
    await vi.waitFor(() => expect(assign).toHaveBeenCalledOnce());
  });

  it("reports the failure on the same build: a visitor leaving the page cancels imports too", async () => {
    const { view, assign } = tab(OLD);
    handler("browser", DSN, view).handleError(STALE);
    await vi.waitFor(() => expect(sentry.captureException).toHaveBeenCalledWith(STALE));
    expect(assign).not.toHaveBeenCalled();
  });

  it("reports the failure when a reload a moment ago did not cure it", async () => {
    const { view, assign } = tab(NEW, 10_000);
    handler("browser", DSN, view).handleError(STALE);
    await vi.waitFor(() => expect(sentry.captureException).toHaveBeenCalledWith(STALE));
    expect(assign).not.toHaveBeenCalled();
  });
});
