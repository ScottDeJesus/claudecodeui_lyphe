// protects: src/index.css, src/tailwind/names.css, src/tailwind/stock.css, vite-plugins/styleChain.js
// writes: none
//
// src/index.css as the repo holds it → built by the repo's Vite 8 or later through vite-plugins/styleChain.js → the
// rules for .bg-primary\/10, .bg-tone-soft, .shadow-lift and .rounded-xl read their Verve token through var(), and the
// sheet declares no --shadow-rest, --ease-spring or --color-border and no stock colour in oklch of its own. The names
// are declared `@theme inline reference` (src/tailwind/names.css) and `--color-*: initial` clears Tailwind's own
// palette (src/tailwind/stock.css), so src/shared/ui/verve/tokens.css stays the one source of every value: a name
// Tailwind declared itself would shadow the token (a `--shadow-rest: var(--shadow-rest)` is a cycle, and no shadow).

import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { buildStylesheet } from "../lib/stylesheet_build.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const STYLESHEET = path.join(REPO, "src", "index.css");
const WANTED = [[".bg-primary\\/10", "var(--accent)"], [".bg-tone-soft", "var(--"], [".shadow-lift", "var(--shadow-lift)"], [".rounded-xl", "var(--radius-card)"]];
const OWN = /(?:^|[;{])\s*(--(?:shadow-rest|ease-spring|color-border))\s*:/g;
const STOCK = /(?:^|[;{])\s*(--color-[a-z]+-\d{2,3})\s*:\s*oklch\(/g;

/** Every innermost rule of the sheet: its selectors (split on commas) and its body. */
function rules(css) {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selectors: match[1].split(";").pop().split(",").map((part) => part.trim()),
    body: match[2],
  }));
}

runCase(async (t) => {
  const built = await buildStylesheet(t, STYLESHEET);
  if (!built.vite) return cannotRun("no Vite 8 or later in node_modules/vite");
  if (built.status !== 0 || !built.css) return cannotRun("Vite " + built.vite.version + " did not build src/index.css (exit " + built.status + "): " + (built.printed.trim().split("\n").slice(-1)[0] || "").slice(0, 160));
  const css = built.css;
  const all = rules(css);
  const read = [];
  for (const [selector, token] of WANTED) {
    const bodies = all.filter((rule) => rule.selectors.includes(selector)).map((rule) => rule.body);
    if (!bodies.length) return broken("the built sheet holds no rule for " + selector);
    const body = bodies.find((text) => text.replace(/\s+/g, "").includes(token));
    if (!body) return broken(selector + " does not read its token through " + token + ": {" + bodies[0].slice(0, 140) + "}");
    read.push(selector + "{" + body.slice(0, 70) + "}");
  }
  const own = [...new Set([...css.matchAll(OWN)].map((match) => match[1]))];
  if (own.length) return broken("the sheet declares " + own.join(", ") + " itself, over the token tokens.css declares");
  const stock = [...new Set([...css.matchAll(STOCK)].map((match) => match[1]))];
  if (stock.length) return broken("the sheet declares Tailwind's stock colours " + stock.slice(0, 4).join(", ") + (stock.length > 4 ? " and " + (stock.length - 4) + " more" : ""));
  return held("Vite " + built.vite.version + ": " + read.join(" ") + "; no --shadow-rest, --ease-spring, --color-border or oklch stock colour declared");
});
