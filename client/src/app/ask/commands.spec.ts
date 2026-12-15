import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { appContentSchema, type AppContent } from "../content/schema";
import { ASK_COPY } from "./ask-copy";
import {
  choiceLines,
  complete,
  helpLines,
  labelCommands,
  offlineLines,
  openTarget,
  pageQuestions,
  parseInput,
  projectLines,
  whoamiLines,
} from "./commands";

const here = dirname(fileURLToPath(import.meta.url));
const base = appContentSchema.parse(
  JSON.parse(readFileSync(resolve(here, "../content/fallback.en.json"), "utf8")),
);

/** The fallback content with one project that has a case study, and one post. */
const content: AppContent = {
  ...base,
  projects: base.projects.map((p, i) =>
    i === 0 ? { ...p, slug: "atlas", name: "Atlas", hasCaseStudy: true } : p,
  ),
  posts: [
    {
      slug: "evals-first",
      title: "Evals first",
      excerpt: "",
      publishedAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      tags: [],
      cover: null,
      readingMinutes: 3,
      alternates: { en: "/en/writing/evals-first", de: null },
    },
  ],
};
const copy = ASK_COPY.en;

describe("parseInput", () => {
  it("runs a command only when the whole input is one", () => {
    expect(parseInput("help")).toEqual({ kind: "local", name: "help", arg: "" });
    expect(parseInput("  LS   Projects ")).toEqual({ kind: "local", name: "ls-projects", arg: "" });
    expect(parseInput("help me find his projects")).toEqual({
      kind: "ask",
      text: "help me find his projects",
      deep: false,
    });
    expect(parseInput("cat atlas")).toEqual({ kind: "local", name: "cat", arg: "atlas" });
    expect(parseInput("cat is a nice animal right")).toMatchObject({ kind: "ask" });
  });

  it("opens a brief's paste box for a kind, `fit` for requirements, and reads more words as a question (visitor plan V20)", () => {
    expect(parseInput("match requirements")).toEqual({ kind: "local", name: "match", arg: "role" });
    expect(parseInput("match role")).toEqual({ kind: "local", name: "match", arg: "role" });
    expect(parseInput("Match PROJECT")).toEqual({ kind: "local", name: "match", arg: "project" });
    expect(parseInput("match")).toEqual({ kind: "local", name: "match", arg: "" });
    expect(parseInput("fit")).toEqual({ kind: "local", name: "match", arg: "role" });
    expect(parseInput("match my profile against yours")).toMatchObject({ kind: "ask" });
    expect(parseInput("fit for the project?")).toMatchObject({ kind: "ask" });
  });

  it("knows inspect alone, completes it, and reads more words as a question (visitor plan V12)", () => {
    expect(parseInput("inspect")).toEqual({ kind: "local", name: "inspect", arg: "" });
    expect(parseInput(" Inspect ")).toEqual({ kind: "local", name: "inspect", arg: "" });
    expect(parseInput("inspect his evals")).toMatchObject({ kind: "ask" });
    expect(complete("insp", content)).toBe("inspect");
  });

  it("knows evals alone, completes it, and reads more words as a question (visitor plan V13)", () => {
    expect(parseInput("evals")).toEqual({ kind: "local", name: "evals", arg: "" });
    expect(parseInput("evals of his work?")).toMatchObject({ kind: "ask" });
    expect(complete("eva", content)).toBe("evals");
  });

  it("knows forget alone, and reads more words as a question (visitor plan V14)", () => {
    expect(parseInput("forget")).toEqual({ kind: "local", name: "forget", arg: "" });
    expect(parseInput("forget his old projects?")).toMatchObject({ kind: "ask" });
    expect(complete("forg", content)).toBe("forget");
  });

  it("knows news with one word or none, and a question about news is a question (visitor plan V15)", () => {
    expect(parseInput("news")).toEqual({ kind: "local", name: "news", arg: "" });
    expect(parseInput("News OFF")).toEqual({ kind: "local", name: "news", arg: "off" });
    expect(parseInput("news about his RAG work?")).toMatchObject({ kind: "ask" });
    expect(complete("new", content)).toBe("news");
  });

  it("knows level with one word or none, and a question about a level is a question (visitor plan V10)", () => {
    expect(parseInput("level expert")).toEqual({ kind: "local", name: "level", arg: "expert" });
    expect(parseInput("LEVEL Plain")).toEqual({ kind: "local", name: "level", arg: "plain" });
    expect(parseInput("level")).toEqual({ kind: "local", name: "level", arg: "" });
    expect(parseInput("level of his German?")).toEqual({
      kind: "ask",
      text: "level of his German?",
      deep: false,
    });
    expect(complete("lev", content)).toBe("level ");
  });

  it("knows ask, deep, lang and the easter egg", () => {
    expect(parseInput("deep compare his projects")).toEqual({
      kind: "ask",
      text: "compare his projects",
      deep: true,
    });
    expect(parseInput("deep")).toEqual({ kind: "local", name: "deep-usage", arg: "" });
    expect(parseInput("ask what is atlas")).toEqual({
      kind: "ask",
      text: "what is atlas",
      deep: false,
    });
    expect(parseInput("lang DE")).toEqual({ kind: "local", name: "lang", arg: "de" });
    expect(parseInput("sudo contact alireza")).toMatchObject({ kind: "local", name: "sudo" });
    expect(parseInput("   ")).toEqual({ kind: "empty" });
  });
});

describe("complete", () => {
  it("completes commands and project names when only one matches", () => {
    expect(complete("wh", content)).toBe("whoami");
    expect(complete("ls s", content)).toBe("ls skills");
    expect(complete("ls", content)).toBeNull();
    expect(complete("cat at", content)).toBe("cat atlas");
    expect(complete("open con", content)).toBe("open contact");
  });
});

const helpLabels = (options: Parameters<typeof helpLines>[2] = {}) =>
  helpLines(ASK_COPY.en, "AI", options).map((l) => l.label);

describe("local answers", () => {
  it("lists match in help only while the server offers it, after the tour (visitor plan V20)", () => {
    expect(helpLabels()).not.toContain("match requirements|project|problem");
    const on = helpLabels({ match: true });
    expect(on.indexOf("match requirements|project|problem")).toBe(on.indexOf("cv") - 1);
    expect(helpLabels({ match: true, scorecard: true })).toContain("evals");
  });

  it("runs a help row's command, and leaves one that needs a word in the prompt (plan 4 U11)", () => {
    expect(labelCommands("ls projects")).toEqual([
      { text: "ls projects", run: true, command: "ls projects" },
    ]);
    expect(labelCommands("history · clear · reset").map((c) => c.command)).toEqual([
      "history",
      "clear",
      "reset",
    ]);
    for (const [label, stem] of [
      ["cat <project>", "cat "],
      ["tour [interest]", "tour "],
      ["level plain|standard|expert", "level "],
    ] as const) {
      expect(labelCommands(label)).toEqual([{ text: label, run: false, command: stem }]);
    }
    const rows = helpLines(ASK_COPY.de, "KI", { match: true, scorecard: true }).filter(
      (l) => l.run,
    );
    for (const row of rows) {
      if (!row.label) {
        throw new Error(`Missing label for help row: ${row.text}`);
      }
      for (const { run, command } of labelCommands(row.label)) {
        // What a button would type is what the prompt understands.
        if (run) {
          expect(parseInput(command).kind).toBe("local");
        }
      }
    }
  });

  it("asks about the page on a case study or a post, and only there (plan 4 U12)", () => {
    const questions = ASK_COPY.en.pageQuestions;
    expect(pageQuestions("/work/atlas", content, questions)?.[0]).toBe(
      "What problem did Atlas solve?",
    );
    expect(pageQuestions("/writing/evals-first", content, questions)).toEqual(questions.post);
    expect(pageQuestions("/work/gone", content, questions)).toBeNull();
    expect(pageQuestions("/writing", content, questions)).toBeNull();
    expect(pageQuestions("/", content, questions)).toBeNull();
  });

  it("offers a usage line's choices as lines that run them (plan 4 U11)", () => {
    expect(choiceLines("match", ["requirements"])).toEqual([
      { text: "match requirements", ask: "match requirements" },
    ]);
    expect(parseInput("match requirements")).toEqual({ kind: "local", name: "match", arg: "role" });
  });

  it("opens sections, case studies and posts, and nothing else", () => {
    expect(openTarget(content, "en", "contact")).toBe("/en#contact");
    expect(openTarget(content, "en", "atlas")).toBe("/en/work/atlas");
    expect(openTarget(content, "de", "evals-first")).toBe("/de/writing/evals-first");
    expect(openTarget(content, "en", "https://evil.test")).toBeNull();
    expect(openTarget(content, "en", "admin")).toBeNull();
  });

  it("prints a project and says when there is none", () => {
    const lines = projectLines(content, "en", "Atlas", copy);
    expect(lines[0].text).toMatch(/^Atlas — /);
    expect(lines.at(-1)).toMatchObject({ href: "/en/work/atlas", internal: true });
    expect(projectLines(content, "en", "nope", copy)).toEqual([
      { text: "No project called “nope”. Try `ls projects`.", tone: "error" },
    ]);
  });

  it("answers common questions offline, and always offers contact", () => {
    const lines = offlineLines("Which projects has he built?", content, "en", copy);
    expect(lines[0].text).toBe(copy.offlineIntro);
    expect(lines.some((l) => l.label === "atlas")).toBe(true);
    expect(lines.at(-1)?.text).toBe(copy.offlineContact);
    expect(offlineLines("Wo wohnt er?", content, "de", ASK_COPY.de)).toEqual(
      expect.arrayContaining(whoamiLines(content, "de", ASK_COPY.de)),
    );
  });
});
