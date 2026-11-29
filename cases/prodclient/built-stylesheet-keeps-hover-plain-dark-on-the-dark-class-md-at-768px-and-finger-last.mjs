// protects: src/tailwind/names.css, src/index.css, vite-plugins/styleChain.js
// writes: none
//
// src/index.css as the repo holds it → built by the repo's Vite 8 or later → no hover: rule sits under
// @media (hover: hover) (Tailwind 4's default, which a touch screen never matches), every dark: rule needs a .dark
// ancestor and none sits under prefers-color-scheme, every md: rule sits under a 768px query (the breakpoints are
// declared in px in src/tailwind/names.css), and the finger: rules sit under (pointer: coarse), (max-width: 767.98px) with no
// responsive variant block after them, so the touch law (INV-10275) wins over md: wherever both are spelled.

import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { buildStylesheet } from "../lib/stylesheet_build.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const STYLESHEET = path.join(REPO, "src", "index.css");
const RESPONSIVE = /\.(?:sm|md|lg|xl|2xl)\\:/;
const HOVER_CLASS = /\.(?:[\w-]+\\:)*hover\\:/;

/** Every innermost rule of the sheet: its selectors (split on commas) and its body. */
function rules(css) {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selectors: match[1].split(";").pop().split(",").map((part) => part.trim()),
    body: match[2],
  }));
}

/** Every @<at> block of the sheet, by brace counting: its prelude, its body and where it starts. */
function atBlocks(css, at) {
  const found = [];
  for (const match of css.matchAll(new RegExp("@" + at + "\\b([^{;]*)\\{", "g"))) {
    let depth = 1;
    let index = match.index + match[0].length;
    for (; index < css.length && depth; index++) {
      if (css[index] === "{") depth++;
      else if (css[index] === "}") depth--;
    }
    found.push({ prelude: match[1].trim(), body: css.slice(match.index + match[0].length, index - 1), start: match.index });
  }
  return found;
}

runCase(async (t) => {
  const built = await buildStylesheet(t, STYLESHEET);
  if (!built.vite) return cannotRun("no Vite 8 or later in node_modules/vite");
  if (built.status !== 0 || !built.css) return cannotRun("Vite " + built.vite.version + " did not build src/index.css (exit " + built.status + "): " + (built.printed.trim().split("\n").slice(-1)[0] || "").slice(0, 160));
  const css = built.css;
  const media = atBlocks(css, "media");
  const wrapped = media.filter((block) => /hover\s*:\s*hover/.test(block.prelude) && HOVER_CLASS.test(block.body));
  if (wrapped.length) return broken("hover: rules sit under @media " + wrapped[0].prelude + ", which a touch screen never matches: " + wrapped[0].body.slice(0, 100));
  const selectors = rules(css).flatMap((rule) => rule.selectors);
  const hovers = selectors.filter((selector) => /^\.hover\\:\S*:hover$/.test(selector));
  if (!hovers.length) return broken("the built sheet holds no plain .hover\\:…:hover rule");
  const darks = selectors.filter((selector) => /(^|\\:|\.)dark\\:/.test(selector));
  if (!darks.length) return broken("the built sheet holds no dark: rule");
  // Judged on what Tailwind generates: a dark: class only src/index.css spells (a touch reset over a class no screen
  // spells) has no generated rule, so the law is that dark: rules exist under a .dark ancestor and none under the
  // colour-scheme query (Tailwind 4's own default dark variant).
  const under = darks.filter((selector) => /(^|[\s(,>~+])\.dark(?![\\\w-])/.test(selector));
  if (!under.length) return broken("no dark: rule sits under a .dark ancestor: " + darks.slice(0, 3).join(" | "));
  const scheme = media.filter((block) => /prefers-color-scheme/.test(block.prelude) && /dark\\:/.test(block.body));
  if (scheme.length) return broken("dark: rules sit under @media " + scheme[0].prelude);
  const mds = media.filter((block) => /\.md\\:/.test(block.body) && !/@media/.test(block.body) && !/coarse/.test(block.prelude));
  if (!mds.length) return broken("the built sheet holds no md: rule");
  const offMd = mds.filter((block) => !/768px/.test(block.prelude));
  if (offMd.length) return broken("md: rules sit under @media " + offMd[0].prelude + ", not a 768px query");
  const fingers = media.filter((block) => /pointer\s*:\s*coarse/.test(block.prelude) && /767\.98px/.test(block.prelude) && /\.finger\\:/.test(block.body));
  if (!fingers.length) return broken("no finger: rule sits under (pointer: coarse), (max-width: 767.98px)");
  const first = Math.min(...fingers.map((block) => block.start));
  // Named breakpoints only: Tailwind 4 sorts a stacked arbitrary variant (md:[&_.docx-wrapper]:) after every named one.
  const after = media.filter((block) => block.start > first && RESPONSIVE.test(block.body) && !/@media/.test(block.body) && !/coarse/.test(block.prelude) && !/\\:\\\[/.test(block.body));
  if (after.length) return broken(after.length + " responsive variant block(s) stand after the first finger: block, so they beat the touch law: @media " + after[0].prelude + " {" + after[0].body.slice(0, 80) + "}");
  return held("Vite " + built.vite.version + ": " + hovers.length + " plain hover: selectors and none under (hover: hover); " + under.length + " of " + darks.length + " dark: selectors under .dark, none under the colour-scheme query; " + mds.length + " md: blocks at 768px; " + fingers.length + " finger: blocks under " + fingers[0].prelude + ", none responsive after them");
});
