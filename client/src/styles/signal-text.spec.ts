import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/*
 * `--signal` is the brass for fills, lines and dots. On the light page it is 3.4:1, short of the
 * 4.5:1 a text colour needs (tokens.css), so it may colour text only where the text is a decorative
 * glyph that assistive technology skips: the full stop after a heading, the prompt's chevron.
 * This reads every template and style sheet for the two ways text takes it, `text-signal` and
 * `color: var(--signal)`, and holds both to that.
 */

const src = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The rules that may colour text with the signal: the console's prompt chevron (`aria-hidden`). */
const GLYPH_RULES = new Set([".prompt"]);

const TEXT_CLASS = "text-signal";
const SIGNAL_COLOUR = /(?<![\w-])color:\s*var\(--signal\)/;

/** Every opening tag that carries the `text-signal` class (not `text-signal-foreground`). */
function signalTags(source: string): string[] {
  const found: string[] = [];
  let at = source.indexOf(TEXT_CLASS);
  while (at !== -1) {
    const next = source[at + TEXT_CLASS.length] ?? "";
    if (!/[\w-]/.test(next)) {
      const tag = source.slice(source.lastIndexOf("<", at), source.indexOf(">", at) + 1);
      found.push(tag.replaceAll(/\s+/g, " "));
    }
    at = source.indexOf(TEXT_CLASS, at + 1);
  }
  return found;
}

/** The selector of every rule that sets `color: var(--signal)`, not `border-color` or `caret-color`. */
function signalTextSelectors(source: string): string[] {
  return source.split("}").flatMap((chunk) => {
    const open = chunk.lastIndexOf("{");
    if (open === -1 || !SIGNAL_COLOUR.test(chunk.slice(open))) {
      return [];
    }
    return [chunk.slice(0, open).split("\n").at(-1)?.trim() ?? ""];
  });
}

const exposed = (tags: string[]) => tags.filter((tag) => !tag.includes('aria-hidden="true"'));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sourceFiles(path);
    }
    return /\.(?:ts|css)$/.test(entry.name) && !entry.name.endsWith(".spec.ts") ? [path] : [];
  });
}

const files = sourceFiles(src).map((path) => ({
  name: relative(src, path).replaceAll("\\", "/"),
  source: readFileSync(path, "utf8"),
}));

describe("the signal as a text colour", () => {
  it("sees an exposed glyph and a rule that colours text, and nothing else", () => {
    expect(exposed(signalTags('<span class="text-signal">.</span>'))).toHaveLength(1);
    expect(exposed(signalTags('<span class="text-signal" aria-hidden="true">.</span>'))).toEqual(
      [],
    );
    expect(signalTags('<span class="text-signal-foreground">x</span>')).toEqual([]);
    expect(signalTextSelectors(".a { color: var(--signal); }")).toEqual([".a"]);
    expect(
      signalTextSelectors(".a { border-color: var(--signal); caret-color: var(--signal); }"),
    ).toEqual([]);
  });

  it("colours only decorative glyphs: each is aria-hidden, each rule is the prompt's", () => {
    const exposedTags = files.flatMap(({ name, source }) =>
      exposed(signalTags(source)).map((tag) => `${name}: ${tag}`),
    );
    expect(exposedTags, "a `text-signal` element must carry aria-hidden").toEqual([]);

    const textRules = files.flatMap(({ name, source }) =>
      signalTextSelectors(source)
        .filter((selector) => !GLYPH_RULES.has(selector))
        .map((selector) => `${name}: ${selector}`),
    );
    expect(
      textRules,
      "`color: var(--signal)` is for a glyph rule: text takes --accent-orange",
    ).toEqual([]);
  });

  it("still finds the glyphs it guards, so a pattern that stops matching cannot pass", () => {
    const tags = files.flatMap(({ source }) => signalTags(source));
    const rules = files.flatMap(({ source }) => signalTextSelectors(source));
    expect(tags.length).toBeGreaterThanOrEqual(6);
    expect(rules).toContain(".prompt");
  });
});
