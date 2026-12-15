import { DOCUMENT } from "@angular/common";
import { PLATFORM_ID } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sentry = vi.hoisted(() => ({
  init: vi.fn<(options: Record<string, unknown>) => void>(),
  captureException: vi.fn<(error: unknown) => void>(),
}));
vi.mock("@sentry/browser", () => sentry);

import { ReportingErrorHandler, SENTRY_DSN } from "./reporting-error-handler";

const DSN = "https://key@o1.ingest.sentry.io/1";

/** A script file a deploy replaced: Chrome's words for the import that asked for it. */
const STALE = new TypeError(
  "Failed to fetch dynamically imported module: https://example.test/assets/admin-hero.page-76P5sRAO.js",
);

/** A tab that reloaded `reloadedAgo` ms ago, if it did; its location records where it was sent. */
function tab(reloadedAgo?: number) {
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
    const { view, assign } = tab();
    handler("browser", DSN, view).handleError(STALE);
    await settle();
    expect(assign).toHaveBeenCalledExactlyOnceWith("https://example.test/admin/experience");
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  it("loads the page afresh even where nothing is reported", () => {
    const { view, assign } = tab();
    handler("browser", undefined, view).handleError(STALE);
    expect(assign).toHaveBeenCalledOnce();
  });

  it("reports the failure when a reload a moment ago did not cure it", async () => {
    const { view, assign } = tab(10_000);
    handler("browser", DSN, view).handleError(STALE);
    await vi.waitFor(() => expect(sentry.captureException).toHaveBeenCalledWith(STALE));
    expect(assign).not.toHaveBeenCalled();
  });
});
