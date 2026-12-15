import { DOCUMENT } from "@angular/common";
import { provideHttpClient } from "@angular/common/http";
import {
  ApplicationConfig,
  ErrorHandler,
  inject,
  provideBrowserGlobalErrorListeners,
} from "@angular/core";
import { provideClientHydration, withEventReplay } from "@angular/platform-browser";
import {
  withInMemoryScrolling,
  withNavigationErrorHandler,
  withRouterConfig,
  withViewTransitions,
} from "@angular/router";
import { provideFileRouter } from "@analogjs/router";

import { provideLocaleRouteGuard } from "./content/locale-route";
import { ReportingErrorHandler } from "./monitoring/reporting-error-handler";
import { recoverFromStaleChunk } from "./monitoring/stale-chunk";
import { providePageScroll } from "./navigation/page-scroll";
import { animatePageChangesOnly } from "./navigation/view-transitions";

/**
 * No app-wide content preload: public pages load their locale's content in the
 * `[locale]` route's resolver, so `/admin` never waits for (or fetches) public
 * content. The admin's HTTP interceptor lives on the admin route for the same
 * reason — it and the admin API client stay out of the public bundle.
 */
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: ReportingErrorHandler },
    provideFileRouter(
      // The `[locale]` param reaches every page below it, including the
      // empty-path children Analog creates for each file route.
      withRouterConfig({ paramsInheritanceStrategy: "always" }),
      withInMemoryScrolling({ anchorScrolling: "enabled" }),
      // A cross-fade between pages, and a project card's image morphing into
      // its case study's cover. Browsers without the API navigate as before.
      withViewTransitions({
        skipInitialTransition: true,
        onViewTransitionCreated: animatePageChangesOnly,
      }),
      // A tab from before a deploy asks for a page file that is gone: go where the click meant,
      // on the new build. Other errors pass on to the error handler as before.
      withNavigationErrorHandler(({ error, url }) => {
        const win = inject(DOCUMENT).defaultView;
        if (win) {
          void recoverFromStaleChunk(win, error, url);
        }
      }),
    ),
    // Before the first navigation: `/fr` must not match `:locale`.
    provideLocaleRouteGuard(),
    providePageScroll(),
    // `provideFileRouter()` adds Analog's request-context interceptor itself.
    provideHttpClient(),
    // Incremental hydration is on by default since Angular 22: `@defer
    // (hydrate on …)` blocks (the home page's sections) arrive server-rendered
    // and load their code only when needed.
    provideClientHydration(withEventReplay()),
  ],
};
