/**
 * Draws the site's own social card, `public/og.png`: the `og:image` of home,
 * the writing index and the legal pages (the CMS's `seo.ogImage` points at
 * it), and what a case study's or post's card falls back to when drawing it
 * fails. Same renderer as those cards (src/server/utils/og.ts), from the
 * outage copy of the live English content (`src/server/fallback/fallback.en.json`),
 * not the frozen seed in `src/app/content/`, which still holds the launch role.
 *
 * Run it after changing the cards' design, or after `pnpm fallback:refresh`
 * brought a new name, role or headline:
 *
 *   node_modules/.bin/tsx scripts/og-default.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { appContentSchema } from "../src/app/content/schema";
import { ogSiteCard, renderOgPng } from "../src/server/utils/og";

const here = dirname(fileURLToPath(import.meta.url));
const font = (file: string) => readFileSync(resolve(here, "../src/server/assets/og", file));

const content = appContentSchema.parse(
  JSON.parse(readFileSync(resolve(here, "../src/server/fallback/fallback.en.json"), "utf8")),
);
const png = await renderOgPng(ogSiteCard(content, "en"), {
  regular: font("instrument-sans-latin-400-normal.woff"),
  semibold: font("instrument-sans-latin-600-normal.woff"),
  data: font("b612-latin-400-normal.woff"),
});

const out = resolve(here, "../public/og.png");
writeFileSync(out, png);
console.log(`[og] wrote ${out} (${png.length} bytes)`);
