/**
 * A tab opened before a deploy still names the old build's script files, which the new build
 * replaced. The next lazy page or section it asks for answers 404, and the dynamic import rejects
 * with the browser's own words for it: Chrome "Failed to fetch dynamically imported module",
 * Firefox "error loading dynamically imported module", Safari "Importing a module script failed".
 * A fresh load of the page fetches the new index, and with it the new file names.
 */
const STALE_CHUNK =
  /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed/i;

/** The tab's own memory of its last reload for a new build, in session storage. */
const RELOADED_AT = "stale-chunk-reloaded-at";

/** The router passes the same error on to the error handler a moment after its own handler saw it. */
const JUST_STARTED_MS = 2000;

/** A second failure within this long means the file is really missing: report it, do not loop. */
const LOOP_WINDOW_MS = 30_000;

/** The part of a `Window` a recovery uses: the tab's memory, and the way to load a page. */
interface Tab {
  sessionStorage: Pick<Storage, "getItem" | "setItem">;
  location: Pick<Location, "assign">;
}

export function isStaleChunkError(error: unknown): boolean {
  return error instanceof Error && STALE_CHUNK.test(error.message);
}

/**
 * Loads `url` afresh when `error` is a stale chunk, once. True means the error is dealt with: this
 * call began the reload, or one began a moment ago for the same failure. False means report it:
 * another error, a second failure after a reload, or a tab with no session storage to remember
 * the first one by (it would reload for ever).
 */
export function recoverFromStaleChunk(
  tab: Tab,
  error: unknown,
  url: string,
  now = Date.now(),
): boolean {
  if (!isStaleChunkError(error)) {
    return false;
  }
  try {
    const last = Number(tab.sessionStorage.getItem(RELOADED_AT));
    if (now - last < JUST_STARTED_MS) {
      return true;
    }
    if (now - last < LOOP_WINDOW_MS) {
      return false;
    }
    tab.sessionStorage.setItem(RELOADED_AT, String(now));
  } catch {
    return false;
  }
  tab.location.assign(url);
  return true;
}
