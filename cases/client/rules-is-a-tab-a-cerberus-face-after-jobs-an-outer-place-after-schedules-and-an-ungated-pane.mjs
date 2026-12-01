// protects: src/shared/types.ts, src/shared/constants.ts, src/modules/project-workspace/hooks/useProjectsState.ts, src/modules/project-workspace/hooks/useWorkspaceViews.ts, src/modules/project-workspace/context/PlacesContext.tsx, src/modules/project-workspace/ProjectCommandPalette.tsx, src/modules/project-workspace/WorkspaceMain.tsx
// writes: none
//
// Rules is a place and Cerberus's third face (rules-screen phase 5, interface 7): 'rules' joins AppTab and PlaceId; VALID_TABS
// holds it, so a stored tab restores; PLACE_VIEWS lists it with the palette's places; SCREEN_PLACES stands it on the outer ring and
// the places list picks it after schedules; HOUSE_VIEWS carries it in group house with lucide's Scale and the design's keywords;
// WorkspaceMain frames it and draws the lazy RulesTab in a Suspense, gated by nothing but activeTab; PLACE_GROUPS.cerberus.faces
// lists { id: 'rules', tab: 'rules', sub: null, label: 'Rules' } after Jobs, so the Cerberus strip offers it.
//
// Read as source, each piece by the shape it is written in today; a reshaped declaration is a change to how this case finds
// it, never to what it checks.

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const RULES = path.join(REPO, "src/modules/rules");
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
async function source(rel) {
  try {
    return await readFile(path.join(REPO, rel), "utf8");
  } catch {
    return null;
  }
}
async function filesUnder(dir) {
  const out = [];
  let ents;
  try {
    ents = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of ents) {
    if (ent.name === "node_modules" || ent.name === "story") continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...(await filesUnder(full)));
    else out.push(full);
  }
  return out;
}
// The text inside the first { at or after from, braces matched.
function blockAt(text, from) {
  const open = text.indexOf("{", from);
  if (open < 0) return "";
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}") {
      depth--;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  return text.slice(open + 1);
}
const verdict = (wrong, said) => (wrong.length > 0 ? broken(wrong.slice(0, 8).join("; ") + (wrong.length > 8 ? " (+" + (wrong.length - 8) + ")" : "")) : held(said));

const W = "src/modules/project-workspace/";
const literals = (text) => Array.from((text ?? "").matchAll(/'([^']+)'/g), (m) => m[1]);
const body = (text, pattern) => {
  const found = (text ?? "").match(pattern);
  return found ? found[1] : null;
};
const KEYWORDS = "rules house rules instructions claude.md rules.md requirements docstore invariants hooks remove";

runCase(async () => {
  const files = ["src/shared/types.ts", W + "hooks/useProjectsState.ts", W + "hooks/useWorkspaceViews.ts", W + "context/PlacesContext.tsx", W + "ProjectCommandPalette.tsx", W + "WorkspaceMain.tsx", "src/shared/constants.ts"];
  const texts = await Promise.all(files.map(source));
  const gone = files.filter((file, i) => texts[i] === null);
  if (gone.length > 0) return broken("not on disk: " + gone.join(", "));
  const [types, state, views, places, palette, main, constants] = texts;
  const wrong = [];
  if (!literals(body(types, /export type AppTab =([^;]+);/)).includes("rules")) wrong.push("AppTab has no 'rules'");
  if (!literals(body(types, /export type PlaceId =([^;]+);/)).includes("rules")) wrong.push("PlaceId has no 'rules'");
  if (!literals(body(state, /const VALID_TABS[^=]*=\s*new Set(?:<[^>]*>)?\(\[([^\]]*)\]/)).includes("rules")) wrong.push("VALID_TABS has no 'rules'");
  if (!literals(body(palette, /const PLACE_VIEWS[^=]*=\s*new Set(?:<[^>]*>)?\(\[([^\]]*)\]/)).includes("rules")) wrong.push("PLACE_VIEWS has no 'rules'");
  const screens = body(places, /const SCREEN_PLACES[^=]*=\s*\[([\s\S]*?)\n\];/) ?? "";
  if (!/\{\s*id:\s*'rules',\s*tab:\s*'rules',\s*ring:\s*'outer'\s*\}/.test(screens)) wrong.push("SCREEN_PLACES has no { id: 'rules', tab: 'rules', ring: 'outer' }");
  const rulesPick = places.indexOf("...pick('rules')");
  const schedulesPick = places.indexOf("...pick('schedules')");
  if (rulesPick === -1) wrong.push("the places list does not pick('rules')");
  else if (schedulesPick === -1 || rulesPick < schedulesPick) wrong.push("pick('rules') does not come after pick('schedules')");
  const house = body(views, /const HOUSE_VIEWS[^=]*=\s*\[([\s\S]*?)\n\];/);
  if (house === null) wrong.push("useWorkspaceViews has no HOUSE_VIEWS list");
  else {
    const entry = (house.match(/\{[^{}]*\bid:\s*'rules'[^{}]*\}/) ?? [null])[0];
    if (!entry) wrong.push("HOUSE_VIEWS has no rules view");
    else {
      if (!/\bgroup:\s*'house'/.test(entry)) wrong.push("the rules view is not in group house");
      if (!/\bicon:\s*Scale\b/.test(entry)) wrong.push("the rules view's icon is not Scale");
      const words = body(entry, /\bkeywords:\s*'([^']*)'/);
      if (words !== KEYWORDS) wrong.push("the rules view's keywords read " + JSON.stringify(words));
    }
  }
  if (!/import\s*\{[^}]*\bScale\b[^}]*\}\s*from\s*'lucide-react'/.test(views)) wrong.push("Scale is not imported from lucide-react");
  if (!literals(body(main, /FRAMED_VIEWS[^=]*=\s*(?:new Set(?:<[^>]*>)?\()?\[([^\]]*)\]/)).includes("rules")) wrong.push("FRAMED_VIEWS has no 'rules'");
  const pane = main.match(/\{\s*activeTab\s*===\s*'rules'\s*(?:&&|\?)\s*\(?([\s\S]{0,600})/);
  if (!pane) wrong.push("WorkspaceMain draws no pane under activeTab === 'rules' alone (none, or a gate stands before it)");
  else {
    const suspense = pane[1].indexOf("<Suspense");
    const tab = pane[1].indexOf("<RulesTab");
    if (tab === -1) wrong.push("the rules pane draws no <RulesTab />");
    else if (suspense === -1 || suspense > tab) wrong.push("RulesTab is not drawn inside a Suspense");
  }
  if (!/import\s*\{[^}]*\bRulesTab\b[^}]*\}\s*from\s*'@\/modules\/rules'/.test(main)) wrong.push("WorkspaceMain does not take RulesTab from '@/modules/rules'");
  const cerberus = body(constants, /\n  cerberus:\s*\{([\s\S]*?)\n  \},/) ?? "";
  const jobs = cerberus.search(/\{\s*id:\s*'jobs'/);
  const face = cerberus.search(/\{\s*id:\s*'rules',\s*tab:\s*'rules',\s*sub:\s*null,\s*label:\s*'Rules'\s*\}/);
  if (face === -1) wrong.push("PLACE_GROUPS.cerberus.faces has no { id: 'rules', tab: 'rules', sub: null, label: 'Rules' }");
  else if (jobs === -1 || face < jobs) wrong.push("the Rules face does not come after Jobs");
  return verdict(wrong, "rules is an AppTab, a PlaceId, a valid tab, a palette place, an outer place picked after schedules, a house view with Scale and its keywords, a framed ungated Suspense pane drawing RulesTab, and Cerberus's face after Jobs");
});
