// protects: walk/app.mjs, src/modules/project-workspace/places/PlacesRail.tsx, src/modules/kanban/BugHead.tsx, src/modules/project-workspace/ScreenHead.tsx, src/modules/project-workspace/PlacesMenu.tsx, src/modules/project-workspace/WorkspaceMain.tsx, src/modules/project-workspace/home/WorkspaceHome.tsx, src/modules/project-workspace/places/PlacesWheel.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// CloudCLI's walk adapter decides the workspace is up by its landmarks: a data- attribute it locates and every role it
// seeks by name (the shell's "Views" navigation, the workspace's buttons). When the app renames or moves one, every walk fails at ready() (card: the app sometimes fails to load the
// workspace for a while, then the check gives up). This case reads each landmark out of walk/app.mjs and fails when src no
// longer holds it, so the rename shows here, at the change, instead of as walks that cannot reach the workspace.
// A copy of the adapter can be checked instead: node <this case> <path to app.mjs>.

import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe";
const ADAPTER = process.argv[2] ?? path.join(ROOT, "walk/app.mjs");
const SRC = path.join(ROOT, "src");
const SOURCE_FILE = /\.(tsx?|json)$/;
/** A data- attribute the adapter locates: [data-x] or [data-x="v"] in a selector string. */
const LOCATED_ATTRIBUTE = /\[(data-[a-z0-9-]+)(?:=(?:"[^"]*"|'[^']*'))?\]/g;
/** A role the adapter seeks by its accessible name: getByRole('<role>', { name: '<name>' }). */
const NAMED_ROLE = /getByRole\(\s*(['"])(\w+)\1\s*,\s*\{\s*name:\s*(['"])(.+?)\3/g;

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function landmarksOf(code) {
  const attributes = [...new Set([...code.matchAll(LOCATED_ATTRIBUTE)].map((m) => m[1]))];
  const seen = new Map([...code.matchAll(NAMED_ROLE)].map((m) => [m[2] + " " + m[4], { role: m[2], name: m[4] }]));
  return { attributes, named: [...seen.values()] };
}

function sourceTexts() {
  return fs.readdirSync(SRC, { recursive: true })
    .filter((file) => SOURCE_FILE.test(file))
    .map((file) => fs.readFileSync(path.join(SRC, file), "utf8"));
}

runCase(async () => {
  for (const file of [ADAPTER, SRC]) if (!fs.existsSync(file)) return cannotRun(file + " is missing");
  const { attributes, named } = landmarksOf(fs.readFileSync(ADAPTER, "utf8"));
  if (!attributes.length || !named.length) return broken(ADAPTER + ": no located data- attribute or named role read; the case no longer reads the adapter's landmarks");
  const texts = sourceTexts();
  const holds = (pattern) => texts.some((text) => pattern.test(text));
  // An attribute is drawn as written; a name stands in src as a quoted string or as element text (a label or a dictionary value).
  const lostAttributes = attributes.filter((attribute) => !holds(new RegExp(escaped(attribute) + "(?![a-z0-9-])")));
  const lostNamed = named.filter(({ name }) => !holds(new RegExp("[\"'>]" + escaped(name) + "[\"'<]")));
  const label = ({ role, name }) => role + ' "' + name + '"';
  if (lostAttributes.length || lostNamed.length) {
    return broken("walk/app.mjs seeks landmarks src no longer draws: " + [...lostAttributes, ...lostNamed.map(label)].join(", "));
  }
  return held("every landmark of walk/app.mjs is in src: " + [...attributes, ...named.map(label)].join(", "));
});
