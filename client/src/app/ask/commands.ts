import type { Locale } from "../content/locale";
import { formatPeriod } from "../content/period";
import { regionName } from "../content/place";
import type { AppContent } from "../content/schema";
import { fmt } from "../i18n/interpolate";
import type { AskCopy } from "./ask-copy";
import { wordOr } from "../content/word-or";

/**
 * The shell's own commands: parsing, completion, and the answers that need no
 * model — from the published content the page already has. Pure, so they are
 * tested without a browser; the store runs the side effects.
 */

export type LocalCommand =
  | "help"
  | "whoami"
  | "ls-projects"
  | "ls-skills"
  | "cat"
  | "open"
  | "cv"
  | "contact"
  | "lang"
  | "level"
  | "stats"
  | "inspect"
  | "evals"
  | "forget"
  | "news"
  | "tour"
  | "match"
  | "next"
  | "back"
  | "history"
  | "clear"
  | "reset"
  | "sudo"
  | "deep-usage"
  | "open-usage";

export type Parsed =
  | { kind: "empty" }
  | { kind: "local"; name: LocalCommand; arg: string }
  | { kind: "ask"; text: string; deep: boolean };

/** Commands for Tab completion, in the order `help` lists them. */
export const COMMANDS = [
  "help",
  "whoami",
  "ls projects",
  "ls skills",
  "cat ",
  "open ",
  "cv",
  "contact",
  "lang ",
  "level ",
  "deep ",
  "stats",
  "inspect",
  "evals",
  "forget",
  "news",
  "tour ",
  "next",
  "back",
  "history",
  "clear",
  "reset",
];

const EXACT: Record<string, LocalCommand> = {
  help: "help",
  "?": "help",
  whoami: "whoami",
  ls: "ls-projects",
  "ls projects": "ls-projects",
  "ls work": "ls-projects",
  "ls skills": "ls-skills",
  cv: "cv",
  resume: "cv",
  contact: "contact",
  stats: "stats",
  inspect: "inspect",
  evals: "evals",
  forget: "forget",
  // The tour's moves (visitor plan V16).
  next: "next",
  back: "back",
  history: "history",
  clear: "clear",
  reset: "reset",
  deep: "deep-usage",
  open: "open-usage",
  cd: "open-usage",
};

/**
 * A command only when the input is one: "help" runs `help`, "help me find his
 * projects" is a question.
 */
export function parseInput(raw: string): Parsed {
  const text = raw.trim();
  if (!text) {
    return { kind: "empty" };
  }
  const normal = text.toLowerCase().replaceAll(/\s+/g, " ");

  const exact = EXACT[normal];
  if (exact) {
    return { kind: "local", name: exact, arg: "" };
  }
  if (/^sudo contact( alireza)?\b/.test(normal)) {
    return { kind: "local", name: "sudo", arg: "" };
  }

  const [head, ...rest] = text.split(/\s+/);
  return withArgument(head.toLowerCase(), rest) ?? { kind: "ask", text, deep: false };
}

/** The kind's id for the word a visitor types: the shown word, or the id itself. */
const matchKindId = (word: string) => (word === "requirements" ? "role" : word);

function parseLocalCommand(head: string, arg: string, count: number): Parsed | null {
  switch (head) {
    case "cat":
      return count === 1 ? { kind: "local", name: "cat", arg } : null;
    case "open":
    case "cd":
      return count >= 1 && count <= 3 ? { kind: "local", name: "open", arg } : null;
    // "lang <locale>", "level expert" (V10), "news off" (V15).
    case "lang":
    case "level":
    case "news":
      return count <= 1 ? { kind: "local", name: head, arg: arg.toLowerCase() } : null;
    // "tour", "tour <interest>", "tour stop", "tour more like this" (V16).
    case "tour":
      return { kind: "local", name: "tour", arg };
    // "match requirements|project|problem", and "fit" for requirements (V20); "role" is the old word.
    case "match":
      return count <= 1
        ? { kind: "local", name: "match", arg: matchKindId(arg.toLowerCase()) }
        : null;
    case "fit":
      return count === 0 ? { kind: "local", name: "match", arg: "role" } : null;
    default:
      return null;
  }
}

/** A command that takes words after its name, when it has as many as it takes; null otherwise. */
function withArgument(head: string, rest: readonly string[]): Parsed | null {
  const arg = rest.join(" ");
  if (head === "ask") {
    return arg ? { kind: "ask", text: arg, deep: false } : null;
  }
  if (head === "deep") {
    return arg ? { kind: "ask", text: arg, deep: true } : null;
  }
  return parseLocalCommand(head, arg, rest.length);
}

/** Completes a command or a project name; null when nothing (or too much) matches. */
export function complete(input: string, content: AppContent): string | null {
  const lower = input.toLowerCase();
  if (!lower) {
    return null;
  }
  const argFor = /^(cat|open|cd) (.*)$/.exec(lower);
  if (argFor) {
    const candidates = [
      ...content.projects.map((p) => p.slug),
      ...(argFor[1] === "cat"
        ? []
        : ["projects", "experience", "skills", "writing", "about", "contact"]),
      ...(argFor[1] === "cat" ? [] : content.posts.map((p) => p.slug)),
    ].filter((c) => c.startsWith(argFor[2]));
    return candidates.length === 1 ? `${argFor[1]} ${candidates[0]}` : null;
  }
  const matches = COMMANDS.filter((c) => c.startsWith(lower) && c !== lower);
  return matches.length === 1 ? matches[0] : null;
}

export interface OutLine {
  text: string;
  /** A left column (a command name, a project slug). */
  label?: string;
  tone?: "dim" | "accent" | "error";
  href?: string;
  /** A site path the router can open, rather than a file or another site. */
  internal?: boolean;
  /** A question the line asks when clicked: the terminal's own kind of link. */
  ask?: string;
  /** Its label names commands, each a button (`help`, plan 4 U11). */
  run?: boolean;
}

/** A command a label names: one that stands alone runs; one that needs a word goes in the prompt. */
export interface LabelCommand {
  text: string;
  command: string;
  run: boolean;
}

/** `history · clear · reset` is three commands; `cat <project>` and `level a|b` wait for a word. */
export function labelCommands(label: string): LabelCommand[] {
  return label.split(" · ").map((text) => {
    const run = !/[<[|]/.test(text);
    return { text, run, command: run ? text : `${text.split(" ")[0]} ` };
  });
}

/** The empty console's suggestions on a case study or a post (plan 4 U12); else none. */
export function pageQuestions(
  page: string,
  content: AppContent,
  copy: AskCopy["pageQuestions"],
): string[] | null {
  const [, section, slug] = /^\/(work|writing)\/([^/]+)/.exec(page) ?? [];
  if (section === "work") {
    const title = content.projects.find((project) => project.slug === slug)?.name;
    return title ? copy.project.map((question) => fmt(question, { title })) : null;
  }
  return content.posts.some((post) => post.slug === slug) ? copy.post : null;
}

/** A usage line's choices, each a line that runs it when clicked (plan 4 U11). */
export function choiceLines(command: string, choices: readonly string[]): OutLine[] {
  return choices.map((choice) => ({ text: `${command} ${choice}`, ask: `${command} ${choice}` }));
}

/**
 * `help`; `evals` is listed only while the scorecard is published (visitor plan V13),
 * `match` only while the server offers it (V20).
 */
export function helpLines(
  copy: AskCopy,
  disclosure: string,
  options: { scorecard?: boolean; match?: boolean; matchHelp?: string } = {},
): OutLine[] {
  const rows = [...copy.help.rows];
  // After the tour's rows, as the help's order goes: explore, then hand over.
  if (options.match) {
    rows.splice(
      rows.findIndex(([label]) => label === "cv"),
      0,
      [copy.help.match[0], wordOr(options.matchHelp, copy.help.match[1])],
    );
  }
  if (options.scorecard) {
    rows.splice(-1, 0, copy.help.evals);
  }
  return [
    { text: copy.help.title, tone: "dim" },
    ...rows.map(([label, text]) => ({ label, text, run: true })),
    { text: copy.help.footer },
    { text: disclosure, tone: "dim" },
  ];
}

function projectBySlug(content: AppContent, name: string) {
  const wanted = name.toLowerCase().replace(/\.md$/, "");
  return content.projects.find(
    (p) => p.slug.toLowerCase() === wanted || p.name.toLowerCase() === wanted,
  );
}

export function whoamiLines(content: AppContent, locale: Locale, copy: AskCopy): OutLine[] {
  const { identity, ui } = content;
  const place = [
    identity.location.city,
    identity.location.country ? regionName(identity.location.country, locale) : "",
  ]
    .filter(Boolean)
    .join(", ");
  const availability = {
    open: ui.hero.availabilityOpen,
    limited: ui.hero.availabilityLimited,
    closed: ui.hero.availabilityClosed,
  }[identity.availability];
  return [
    { text: `${identity.name} — ${ui.profile.role}`, tone: "accent" },
    { text: ui.profile.heroHeadline },
    { label: copy.cmd.location, text: place || ui.profile.location },
    { label: wordOr(ui.ask.statusLabel, copy.cmd.availability), text: availability },
  ];
}

export function projectListLines(content: AppContent, locale: Locale, copy: AskCopy): OutLine[] {
  if (!content.projects.length) {
    return [{ text: copy.cmd.noProjects, tone: "dim" }];
  }
  return content.projects.map((p) => ({
    label: p.slug,
    text: [
      p.descriptor || p.name,
      p.period ? formatPeriod(p.period, locale, content.ui.experience.present) : "",
    ]
      .filter(Boolean)
      .join(" · "),
    ...(p.hasCaseStudy ? { href: `/${locale}/work/${p.slug}`, internal: true } : {}),
  }));
}

export function projectLines(
  content: AppContent,
  locale: Locale,
  name: string,
  copy: AskCopy,
): OutLine[] {
  const p = projectBySlug(content, name);
  if (!p) {
    return [{ text: fmt(copy.cmd.unknownProject, { x: name }), tone: "error" }];
  }
  return [
    { text: `${p.name} — ${p.descriptor}`, tone: "accent" },
    ...(p.hook ? [{ text: p.hook }] : []),
    ...(p.role ? [{ label: "role", text: p.role }] : []),
    ...(p.stack.length ? [{ label: copy.cmd.stack, text: p.stack.join(", ") }] : []),
    ...p.metrics.map((m) => ({ label: "·", text: `${m.value} ${m.label}` })),
    ...(p.hasCaseStudy
      ? [
          {
            label: "→",
            text: copy.cmd.caseStudy,
            href: `/${locale}/work/${p.slug}`,
            internal: true,
          },
        ]
      : []),
  ];
}

export function skillLines(content: AppContent, copy: AskCopy): OutLine[] {
  if (!content.skills.length) {
    return [{ text: copy.cmd.noSkills, tone: "dim" }];
  }
  return content.skills.map((s) => ({ label: s.title, text: s.items.join(", ") }));
}

const SECTIONS = ["projects", "experience", "skills", "writing", "about", "contact"] as const;

/** Where `open <arg>` goes: a section, a case study, a post, or nowhere. */
export function openTarget(content: AppContent, locale: Locale, arg: string): string | null {
  const wanted = arg.trim().toLowerCase().replace(/^#/, "").replace(/\/$/, "");
  if (!wanted) {
    return null;
  }
  if (["home", "~", "/", "."].includes(wanted)) {
    return `/${locale}`;
  }
  if (wanted === "work") {
    return `/${locale}#projects`;
  }
  if (wanted === "writing" && content.posts.length) {
    return `/${locale}/writing`;
  }
  if ((SECTIONS as readonly string[]).includes(wanted)) {
    return `/${locale}#${wanted}`;
  }
  const project = projectBySlug(content, wanted);
  if (project) {
    return project.hasCaseStudy ? `/${locale}/work/${project.slug}` : `/${locale}#projects`;
  }
  const post = content.posts.find((p) => p.slug === wanted || p.title.toLowerCase() === wanted);
  if (post) {
    return `/${locale}/writing/${post.slug}`;
  }
  // Section names as the page shows them ("Selected Work", "Werdegang").
  const byHeading: [string, string][] = [
    [content.ui.projects.heading, "projects"],
    [content.ui.experience.heading, "experience"],
    [content.ui.skills.heading, "skills"],
    [content.ui.writing.heading, "writing"],
    [content.ui.about.heading, "about"],
    [content.ui.contact.heading, "contact"],
  ];
  const heading = byHeading.find(([label]) => label.toLowerCase() === wanted);
  return heading ? `/${locale}#${heading[1]}` : null;
}

/**
 * When no model can answer (off, resting, every provider down): the common
 * questions still get something useful from the content, and a way to reach
 * Alireza. Keyword intents in both languages.
 */
export function offlineLines(
  question: string,
  content: AppContent,
  locale: Locale,
  copy: AskCopy,
): OutLine[] {
  const q = question.toLowerCase();
  const intents: [RegExp, () => OutLine[]][] = [
    [
      /\b(project|work|built|case stud|portfolio|projekt|arbeit)/,
      () => projectListLines(content, locale, copy),
    ],
    [
      /\b(skill|stack|tech|language|tool|framework|fähigkeit|technolog|sprache)/,
      () => skillLines(content, copy),
    ],
    [
      /\b(who|about|available|availability|hire|role|based|location|where|wer|verfügbar|wo |standort)/,
      () => whoamiLines(content, locale, copy),
    ],
    [
      /\b(cv|resume|résumé|lebenslauf)/,
      () =>
        content.identity.resume
          ? [{ label: "cv", text: `/${locale}/resume.pdf`, href: `/${locale}/resume.pdf` }]
          : [{ text: copy.cmd.noCv, tone: "dim" }],
    ],
  ];
  const match = intents.find(([pattern]) => pattern.test(q));
  return [
    { text: copy.offlineIntro, tone: "dim" },
    ...(match ? match[1]() : whoamiLines(content, locale, copy)),
    { text: copy.offlineContact, tone: "dim" },
  ];
}
