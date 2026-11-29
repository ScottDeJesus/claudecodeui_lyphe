// protects: src/modules/agent-launch/AgentLaunchPanel.tsx, src/modules/agent-launch/AgentLaunchCerberus.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// Agent Chains' Cerberus section (cerberus--fix-pipeline, phase 9, ruling 5): AgentLaunchPanel draws a section agent-cerberus,
// titled by agentLaunch.cerberus.title ("Cerberus" in en), after the agent-hunts section (agentLaunch.hunts.title, "Bug hunters"),
// and the section holds AgentLaunchCerberus. That piece draws the diagnoser row through exactly one AgentLaunchRowItem passed
// required and models, and exactly one Switch from the kit, the Code Mode switch, with the kind's says sentence drawn as its helper.
// Files are read as text, comments left out; nothing is imported or run.

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
async function source(rel) {
  try {
    return code(await readFile(path.join(REPO, rel), "utf8"));
  } catch {
    return null;
  }
}
async function english() {
  try {
    return JSON.parse(await readFile(path.join(REPO, "src/modules/i18n/locales/en/common.json"), "utf8"));
  } catch {
    return {};
  }
}
const importsFrom = (text, name, from) =>
  new RegExp("import\\s*(type\\s*)?\\{[^}]*\\b" + name + "\\b[^}]*\\}\\s*from\\s*['\"]" + from.replace(/[/.]/g, "\\$&") + "['\"]").test(text);
const at = (o, key) => key.split(".").reduce((x, k) => (x && typeof x === "object" ? x[k] : undefined), o);

runCase(async () => {
  const panel = await source("src/modules/agent-launch/AgentLaunchPanel.tsx");
  if (panel === null) return broken("src/modules/agent-launch/AgentLaunchPanel.tsx is not on disk");
  const wrong = [];
  const hunts = panel.indexOf('id="agent-hunts"');
  const cerb = panel.indexOf('id="agent-cerberus"');
  if (cerb === -1) wrong.push("AgentLaunchPanel.tsx draws no agent-cerberus section");
  else {
    if (hunts === -1 || cerb < hunts) wrong.push("the Cerberus section does not stand after the Bug hunters section");
    if (!/title=\{t\('agentLaunch\.cerberus\.title'\)\}/.test(panel.slice(cerb, cerb + 200))) wrong.push("the agent-cerberus section is not titled agentLaunch.cerberus.title");
    const mount = panel.indexOf("<AgentLaunchCerberus", cerb);
    const next = panel.indexOf("<AgentLaunchSection", cerb + 1);
    if (mount === -1 || (next !== -1 && mount > next)) wrong.push("the Cerberus section does not hold AgentLaunchCerberus");
  }
  if (!importsFrom(panel, "AgentLaunchCerberus", "@/modules/agent-launch/AgentLaunchCerberus")) wrong.push("AgentLaunchPanel.tsx does not import AgentLaunchCerberus");
  const en = await english();
  if (at(en, "agentLaunch.cerberus.title") !== "Cerberus") wrong.push("en agentLaunch.cerberus.title reads " + JSON.stringify(at(en, "agentLaunch.cerberus.title")));
  if (at(en, "agentLaunch.hunts.title") !== "Bug hunters") wrong.push("en agentLaunch.hunts.title reads " + JSON.stringify(at(en, "agentLaunch.hunts.title")));
  const piece = await source("src/modules/agent-launch/AgentLaunchCerberus.tsx");
  if (piece === null) wrong.push("src/modules/agent-launch/AgentLaunchCerberus.tsx is not on disk");
  else {
    const rows = [...piece.matchAll(/<AgentLaunchRowItem\b[\s\S]{0,500}?\/>/g)].map((m) => m[0]);
    if (rows.length !== 1) wrong.push("AgentLaunchCerberus draws " + rows.length + " AgentLaunchRowItem, not one");
    else {
      if (!/\srequired(\s|=|\/)/.test(rows[0])) wrong.push("the diagnoser's AgentLaunchRowItem is not passed required");
      if (!/\smodels=\{/.test(rows[0])) wrong.push("the diagnoser's AgentLaunchRowItem is not passed models");
    }
    if (!importsFrom(piece, "AgentLaunchRowItem", "@/modules/agent-launch/AgentLaunchRowItem")) wrong.push("AgentLaunchCerberus does not import AgentLaunchRowItem");
    const switches = [...piece.matchAll(/<Switch\b/g)].length;
    if (switches !== 1) wrong.push("AgentLaunchCerberus draws " + switches + " Switch, not one");
    if (!importsFrom(piece, "Switch", "@/shared/ui")) wrong.push("AgentLaunchCerberus does not take Switch from @/shared/ui");
    if (!/\{[^{}]*\.says\s*\}/.test(piece)) wrong.push("AgentLaunchCerberus draws no says sentence");
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the Cerberus section stands after Bug hunters and draws one required AgentLaunchRowItem with models and one Code Mode Switch helped by its says sentence");
});
