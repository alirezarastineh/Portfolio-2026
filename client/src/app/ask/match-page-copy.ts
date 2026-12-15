import type { Locale } from "../content/locale";
import { wordOr } from "../content/word-or";
import type { MatchKind } from "./match";

/**
 * The match page's words (plan 3 W3). They live here, not in `i18n/chrome.ts`,
 * so only the page's chunk carries them. German stays neutral, as the console does.
 */
export interface MatchPageCopy {
  /** The page's heading, and its title. */
  heading: string;
  /** What the page does: server-rendered, and the search result's description. */
  intro: string;
  legend: string;
  kinds: Record<MatchKind, string>;
  /** In the field's place while its code and the assistant's settings load. */
  loading: string;
  /** The table's name, for screen readers. */
  caption: string;
  columns: { status: string; item: Record<MatchKind, string>; shows: string; evidence: string };
  handoff: string;
  print: string;
  /** Takes the rows, and the marks they put on his pages, out of this tab (plan 3 W4). */
  clear: string;
  /** Said once cleared: the button goes with the table. */
  cleared: string;
  /** On paper only, the AI disclosure: `{date}`, the match's day; `{url}`, the page. */
  printed: string;
  /** After match's "off" line, to the contact section. */
  contact: string;
}

export const MATCH_PAGE_COPY: Record<Locale, MatchPageCopy> = {
  en: {
    heading: "Compare with the work",
    intro:
      "The site’s AI assistant compares each point with Alireza’s published work, and every row shows the pages it rests on.",
    legend: "What do you want to compare?",
    kinds: { role: "A requirements list", project: "A project", problem: "A problem" },
    loading: "Loading…",
    caption: "Each point of the brief, with what his work shows",
    columns: {
      status: "Status",
      item: { role: "Requirement", project: "Need", problem: "Aspect" },
      shows: "What his work shows",
      evidence: "Evidence",
    },
    handoff: "Hand this to the contact form",
    print: "Print or save as PDF",
    clear: "Clear",
    cleared: "Cleared: the rows and the marks on his pages are gone.",
    printed:
      "Checked on {date} by the AI assistant on Alireza’s portfolio; each row cites a published page. {url}",
    contact: "Write to him instead",
  },
  de: {
    heading: "Mit der Arbeit abgleichen",
    intro:
      "Der KI-Assistent der Website gleicht jeden Punkt mit Alirezas veröffentlichter Arbeit ab, und jede Zeile zeigt die Seiten, auf denen sie beruht.",
    legend: "Was soll abgeglichen werden?",
    kinds: { role: "Eine Anforderungsliste", project: "Ein Projekt", problem: "Ein Problem" },
    loading: "Wird geladen…",
    caption: "Jeder Punkt der Beschreibung und was seine Arbeit zeigt",
    columns: {
      status: "Status",
      item: { role: "Anforderung", project: "Punkt", problem: "Aspekt" },
      shows: "Was seine Arbeit zeigt",
      evidence: "Belege",
    },
    handoff: "An das Kontaktformular übergeben",
    print: "Drucken oder als PDF speichern",
    clear: "Löschen",
    cleared: "Gelöscht: Die Zeilen und die Markierungen auf seinen Seiten sind weg.",
    printed:
      "Am {date} geprüft vom KI-Assistenten auf Alirezas Portfolio; jede Zeile nennt eine veröffentlichte Seite. {url}",
    contact: "Stattdessen direkt schreiben",
  },
};

/** The words the admin may change (`ui.ask`); an empty one keeps the built-in. */
export function matchPageCopy(
  locale: Locale,
  ask: Partial<Record<"matchHeading" | "matchIntro" | "matchLegend" | "matchKindRole", string>>,
): MatchPageCopy {
  const base = MATCH_PAGE_COPY[locale];
  return {
    ...base,
    heading: wordOr(ask.matchHeading, base.heading),
    intro: wordOr(ask.matchIntro, base.intro),
    legend: wordOr(ask.matchLegend, base.legend),
    kinds: { ...base.kinds, role: wordOr(ask.matchKindRole, base.kinds.role) },
  };
}
