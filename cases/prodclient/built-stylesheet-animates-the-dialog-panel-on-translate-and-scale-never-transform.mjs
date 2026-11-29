// protects: src/tailwind/motion.css, src/index.css, vite-plugins/styleChain.js
// writes: none
//
// src/index.css as the repo holds it → built by the repo's Vite 8 or later through vite-plugins/styleChain.js →
// @keyframes dialog-content-show moves the panel with the translate and scale properties and never transform, so a
// panel that also wears -translate-x-1/2 -translate-y-1/2 (Tailwind 4 writes those as the translate property) stays
// centred from its first frame; and .animate-shape-rise and .animate-cerberus-ring-warn each run an animation whose
// @keyframes is in the sheet or in a stylesheet under src (Verve's vv-* keyframes live in the kit's own CSS).

import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { buildStylesheet } from "../lib/stylesheet_build.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const STYLESHEET = path.join(REPO, "src", "index.css");
const KEYWORDS = new Set(["none", "ease", "linear", "infinite", "both", "forwards", "backwards", "alternate", "alternate-reverse", "normal", "reverse", "running", "paused", "ease-in", "ease-out", "ease-in-out", "step-start", "step-end", "initial", "inherit"]);
let srcText = null;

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

/** Every stylesheet under src, read once and joined. */
function srcCss() {
  if (srcText !== null) return srcText;
  const parts = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".css")) parts.push(fs.readFileSync(full, "utf8"));
    }
  };
  walk(path.join(REPO, "src"));
  srcText = parts.join("\n");
  return srcText;
}

/** A value of var(--x) followed to the declaration of --x in the sheet, a few steps deep. */
function resolve(css, value) {
  let text = value.trim();
  for (let step = 0; step < 4; step++) {
    const ref = /^var\((--[\w-]+)\)$/.exec(text);
    if (!ref) break;
    const declared = new RegExp("(?:^|[;{])\\s*" + ref[1] + "\\s*:([^;}]*)").exec(css);
    if (!declared) break;
    text = declared[1].trim();
  }
  return text;
}

runCase(async (t) => {
  const built = await buildStylesheet(t, STYLESHEET);
  if (!built.vite) return cannotRun("no Vite 8 or later in node_modules/vite");
  if (built.status !== 0 || !built.css) return cannotRun("Vite " + built.vite.version + " did not build src/index.css (exit " + built.status + "): " + (built.printed.trim().split("\n").slice(-1)[0] || "").slice(0, 160));
  const css = built.css;
  const frames = atBlocks(css, "keyframes");
  const dialog = frames.find((block) => block.prelude === "dialog-content-show");
  if (!dialog) return broken("the built sheet holds no @keyframes dialog-content-show");
  const flat = dialog.body.replace(/\s+/g, "");
  if (/(^|[;{])transform:/.test(flat)) return broken("@keyframes dialog-content-show still animates transform, which meets the panel's translate utilities: " + flat.slice(0, 160));
  if (!/(^|[;{])translate:/.test(flat) || !/(^|[;{])scale:/.test(flat)) return broken("@keyframes dialog-content-show lacks the translate or the scale property: " + flat.slice(0, 160));
  const all = rules(css);
  const named = [];
  for (const selector of [".animate-shape-rise", ".animate-cerberus-ring-warn"]) {
    // A motion is judged on the class as the screens spell it: bare, or behind a variant (motion-safe:animate-…), since
    // Tailwind writes a rule only for a spelling some source holds.
    const name = selector.slice(1);
    const bodies = all.filter((rule) => rule.selectors.some((s) => s === selector || (s.startsWith(".") && s.endsWith("\\:" + name)))).map((rule) => rule.body);
    if (!bodies.length) return broken("the built sheet holds no rule for " + selector + ", bare or behind a variant");
    const declaration = bodies.map((body) => /(?:^|;)\s*animation\s*:([^;]*)/.exec(body)).find(Boolean);
    if (!declaration) return broken(selector + " sets no animation: {" + bodies[0].slice(0, 120) + "}");
    const value = resolve(css, declaration[1]);
    const names = value.split(/[\s,]+/).filter((word) => /^[a-z][\w-]*$/i.test(word) && !KEYWORDS.has(word));
    const found = names.find((name) => frames.some((block) => block.prelude === name) || new RegExp("@keyframes\\s+" + name + "\\s*\\{").test(srcCss()));
    if (!found) return broken(selector + " runs " + value.slice(0, 100) + ", and no @keyframes of " + (names.join("/") || "any name") + " is in the sheet or under src");
    named.push(selector + " runs " + found);
  }
  return held("Vite " + built.vite.version + ": @keyframes dialog-content-show {" + flat.slice(0, 110) + "} on translate and scale; " + named.join("; "));
});
