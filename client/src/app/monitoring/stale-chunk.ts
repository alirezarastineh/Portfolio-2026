/**
 * A tab opened before a deploy still names the old build's script files, which the new build replaced.
 * The next lazy page or section it asks for answers 404, and the dynamic import rejects with the browser's own
 * words for it: Chrome "Failed to fetch dynamically imported module", Firefox "error loading dynamically imported
 * module", Safari "Importing a module script failed". A fresh load of the page fetches the new index, and with it
 * the new file names.
 *
 * Those words alone prove nothing: Firefox and Safari also cancel the imports in flight when the visitor's own
 * navigation starts (a click on a link before the app has loaded), and reloading then would override that click.
 * So the page is reloaded only when the server serves another build than the one this tab runs.
 */
const STALE_CHUNK = /dynamically imported module|importing a module script failed/i;

/** The tab's own memory of its last reload for a new build, in session storage. */
const RELOADED_AT = "stale-chunk-reloaded-at";

/** The router passes the same error on to the error handler a moment after its own handler saw it. */
const JUST_STARTED_MS = 2000;

/** A second failure within this long means the new build lacks the file too: report it, do not loop. */
const LOOP_WINDOW_MS = 30_000;

/**
 * The build's inline loader (`vite-plugins/boot-after-paint.ts`, which holds the id too) names the entry file the
 * app starts from, and the entry's name changes with every build that renames any chunk.
 */
const LOADER_ID = "app-boot";
const ENTRY = /entry="([^"]+)"/;

/** What a recovery uses of a window; a real `Window` has all of it. */
interface Tab {
  sessionStorage: Pick<Storage, "getItem" | "setItem">;
  location: Pick<Location, "assign" | "href">;
  document: Pick<Document, "getElementById">;
  fetch: (url: string, init: RequestInit) => Promise<Pick<Response, "ok" | "text">>;
}

const entryOf = (text: string | null | undefined): string | undefined =>
  ENTRY.exec(text ?? "")?.[1];

/** One recovery at a time: the router's handler and the error handler both see the same failure. */
let pending: Promise<boolean> | undefined;

export function isStaleChunkError(error: unknown): boolean {
  return error instanceof Error && STALE_CHUNK.test(error.message);
}

/** True when the server answers with another entry file than the one this tab started from. */
async function serverHasNewBuild(tab: Tab): Promise<boolean> {
  try {
    const running = entryOf(tab.document.getElementById(LOADER_ID)?.textContent);
    const page = await tab.fetch(tab.location.href, { cache: "no-store" });
    const served = entryOf(await page.text());
    return page.ok && running !== undefined && served !== undefined && served !== running;
  } catch {
    return false;
  }
}

async function reload(tab: Tab, url: string, now: number): Promise<boolean> {
  try {
    const last = Number(tab.sessionStorage.getItem(RELOADED_AT));
    if (now - last < JUST_STARTED_MS) {
      return true;
    }
    if (now - last < LOOP_WINDOW_MS || !(await serverHasNewBuild(tab))) {
      return false;
    }
    tab.sessionStorage.setItem(RELOADED_AT, String(now));
  } catch {
    return false;
  }
  tab.location.assign(url);
  return true;
}

/**
 * Loads `url` afresh when `error` is a failed script file and a new build is live, once. True means the error is
 * dealt with: this call began the reload, or one began a moment ago for the same failure. False means report it:
 * another error, the same build (the visitor is leaving the page, or the network failed), a second failure after a
 * reload, or a tab with no session storage to remember the first one by (it would reload for ever).
 */
export async function recoverFromStaleChunk(
  tab: Tab,
  error: unknown,
  url: string,
  now = Date.now(),
): Promise<boolean> {
  if (!isStaleChunkError(error)) {
    return false;
  }
  pending ??= reload(tab, url, now).finally(() => {
    pending = undefined;
  });
  return pending;
}
