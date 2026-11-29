// protects: src/index.css, src/tailwind/names.css, vite-plugins/styleChain.js, cases/lib/stylesheet_build.mjs
// writes: none
//
// src/index.css as the repo holds it → built by the repo's Vite through its CSS chain into the production stylesheet → it writes a rule for each class the early renames moved, with that class's own declaration (.shrink-0 flex-shrink:0), and no rule whose selector is a flex-shrink, flex-grow, overflow-ellipsis, decoration-slice/clone or *-opacity-N class

import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { buildStylesheet } from "../lib/stylesheet_build.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const STYLESHEET = path.join(REPO, "src/index.css");
// Each class the early renames moved, as the sources spelled it before them, and the declaration its rule must write.
const RENAMED = [{"from":"flex-shrink-0","to":"shrink-0","writes":"flex-shrink:0"},{"from":"bg-black bg-opacity-50","to":"bg-black/50","writes":"background-color:"}];
// A class selector's start in minified CSS, with any variant prefix (md\:) and the important mark (\!) before the name.
const PREFIX = "(?:^|[{},\\s>+~])\\.(?:[^{},\\s.]*?\\\\:)?(?:\\\\!)?";
// A bare .flex-shrink / .flex-grow rule is not judged: Tailwind 3 writes one for the CSS property name wherever source
// text spells it ("flex-shrink: 0" in a style string), with no class behind it.
const OLD = new RegExp(PREFIX + "(flex-shrink-\\d+|flex-grow-\\d+|overflow-ellipsis|decoration-slice|decoration-clone|(?:bg|text|border|ring|divide|placeholder)-opacity-\\d+)(?![\\w-])");
const reEscape = (text) => text.replace(/[.*+?^$(){}|[\]\\/]/g, "\\$&");
const cssEscape = (name) => name.replace(/[/.:[\]]/g, "\\$&");

runCase(async (t) => {
  const built = await buildStylesheet(t, STYLESHEET);
  if (!built.vite) return cannotRun("no Vite 8 or later in node_modules/vite");
  if (built.status !== 0 || !built.css) return cannotRun("Vite " + built.vite.version + " did not build src/index.css (exit " + built.status + "): " + (built.printed.trim().split("\n").slice(-1)[0] || "").slice(0, 160));
  const old = OLD.exec(built.css);
  if (old) return broken("the built stylesheet still writes a rule for ." + old[1] + ": " + built.css.slice(old.index, old.index + 100));
  const missing = RENAMED.filter(({ to, writes }) => !new RegExp(PREFIX + reEscape(cssEscape(to)) + "(?![\\w-])[^{]*\\{[^}]*" + reEscape(writes)).test(built.css));
  if (missing.length) return broken("no rule writing its declaration for " + missing.map((m) => "." + m.to + " (" + m.writes + ", was " + m.from + ")").join(", "));
  return held("Vite " + built.vite.version + " built stylesheet writes " + RENAMED.map((m) => "." + m.to).join(", ") + " with their declarations and no rule for an old spelling");
});
