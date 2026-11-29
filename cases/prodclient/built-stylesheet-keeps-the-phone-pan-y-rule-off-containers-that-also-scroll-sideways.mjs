// protects: src/index.css, src/tailwind/names.css, vite-plugins/styleChain.js
// writes: none
//
// src/index.css as the repo holds it → built by the repo's Vite 8 or later through Tailwind and Lightning CSS → the
// built CSS gives touch-action pan-y to .overflow-y-auto:not(.overflow-x-auto) and never to a bare .overflow-y-auto
// selector, so on a phone a container that scrolls both ways keeps its sideways swipe (INV-7075) wherever its rule now
// stands in the stylesheet

import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { buildStylesheet } from "../lib/stylesheet_build.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const STYLESHEET = path.join(REPO, "src/index.css");

runCase(async (t) => {
  const built = await buildStylesheet(t, STYLESHEET);
  if (!built.vite) return cannotRun("no Vite 8 or later in node_modules/vite");
  if (built.status !== 0 || !built.css) return cannotRun("Vite " + built.vite.version + " did not build src/index.css (exit " + built.status + "): " + (built.printed.trim().split("\n").slice(-1)[0] || "").slice(0, 160));
  const narrowed = /\.overflow-y-auto:not\(\.overflow-x-auto\)[^{]*\{[^}]*touch-action:pan-y/.test(built.css);
  const bare = /(?:^|[{},])\.overflow-y-auto(?:,[^{]*)?\{[^}]*touch-action:pan-y/.exec(built.css);
  if (bare) return broken("the built CSS gives pan-y to a bare .overflow-y-auto again: " + bare[0].slice(0, 120));
  if (!narrowed) return broken("the built CSS holds no .overflow-y-auto:not(.overflow-x-auto) rule with touch-action:pan-y");
  return held("Vite " + built.vite.version + " built CSS gives pan-y to .overflow-y-auto:not(.overflow-x-auto) and to no bare .overflow-y-auto");
});
