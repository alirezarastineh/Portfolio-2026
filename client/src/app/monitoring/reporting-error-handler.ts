import { DOCUMENT, isPlatformBrowser } from "@angular/common";
import { ErrorHandler, inject, Injectable, InjectionToken, PLATFORM_ID } from "@angular/core";

import { recoverFromStaleChunk } from "./stale-chunk";

type BrowserSdk = typeof import("@sentry/browser");

/**
 * Public Sentry DSN; reporting is off when empty. A token rather than a direct
 * `import.meta.env` read because Vite inlines those at build time.
 */
export const SENTRY_DSN = new InjectionToken<string | undefined>("SENTRY_DSN", {
  providedIn: "root",
  factory: () => import.meta.env.VITE_SENTRY_DSN,
});

/** Resolved once, on the first error that is actually reported. */
let sdk: Promise<BrowserSdk> | undefined;

function loadSdk(dsn: string): Promise<BrowserSdk> {
  const sha = import.meta.env.VITE_GIT_SHA ?? "";
  sdk ??= import("@sentry/browser").then((Sentry) => {
    Sentry.init({
      dsn,
      release: sha === "" ? undefined : sha,
      environment: import.meta.env.MODE,
      // Nothing personal leaves the browser: SDK 11 collects user info,
      // cookies, headers, query strings and bodies unless told not to (it
      // replaced `sendDefaultPii`). Assistant questions travel in request
      // bodies, so bodies in particular stay out.
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
        genAI: { inputs: false, outputs: false },
      },
      integrations: (defaults) =>
        defaults.filter(
          (integration) =>
            // Angular already forwards window errors and unhandled rejections
            // here (provideBrowserGlobalErrorListeners); Sentry's own handlers
            // would report each of them twice.
            integration.name !== "GlobalHandlers" &&
            // Release-health session pings: a request on every page load for a
            // metric this site does not need.
            integration.name !== "BrowserSession",
        ),
    });
    return Sentry;
  });
  return sdk;
}

/**
 * Logs like Angular's default handler and, when a Sentry DSN is configured,
 * reports the error. The SDK is a separate chunk imported only once an error
 * happens, so visitors whose session never errors never download it.
 *
 * A tab from before a deploy asks for script files the new build replaced:
 * that failure loads the page afresh (once) and is not reported.
 */
@Injectable()
export class ReportingErrorHandler implements ErrorHandler {
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly dsn = inject(SENTRY_DSN);
  private readonly win = inject(DOCUMENT).defaultView;

  handleError(error: unknown): void {
    console.error(error);

    if (!this.isBrowser) {
      return;
    }
    const reloading = this.win
      ? recoverFromStaleChunk(this.win, error, this.win.location.href)
      : Promise.resolve(false);
    void reloading.then(async (reloaded) => {
      if (!reloaded) {
        await this.report(error);
      }
    });
  }

  private async report(error: unknown): Promise<void> {
    const dsn = this.dsn;
    if (!dsn) {
      return;
    }
    try {
      const Sentry = await loadSdk(dsn);
      Sentry.captureException(error);
    } catch {
      // Reporting must never become a second error of its own.
    }
  }
}
