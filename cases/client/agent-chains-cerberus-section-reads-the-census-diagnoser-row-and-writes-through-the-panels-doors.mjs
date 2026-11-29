// protects: src/modules/agent-launch/AgentLaunchCerberus.tsx, src/modules/agent-launch/AgentLaunchPanel.tsx, src/modules/agent-launch/hooks/useAgentLaunch.ts, src/shared/hooks/useCodeMode.ts
// writes: none
// THE CERBERUS SECTION OF AGENT CHAINS READS THE CENSUS AND WRITES THROUGH THE DOORS THAT EXIST. It is drawn only when the census
// holds the row of kind diagnoser; AgentLaunchCerberus keeps no FAKE_ row, model list or Code Mode reading; its models are
// census.choices.diagnoser_models; its row is saved by the panel's own useAgentLaunch door (no fetch, no api.agentLaunch call of
// its own); its Code Mode switch reads and writes the diagnoser kind through the Settings card's door (useCodeMode or
// api.settings.codeMode). A reading of the source as it stands, comments stripped.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;

const codeOf = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

function read(rel) {
  try { return fs.readFileSync(path.join(ROOT, rel), "utf8"); } catch { return null; }
}

function sourcesUnder(rel, found = []) {
  let entries = [];
  try { entries = fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true }); } catch { return found; }
  for (const entry of entries) {
    const r = rel + "/" + entry.name;
    if (entry.isDirectory()) sourcesUnder(r, found);
    else if (/\.(ts|tsx)$/.test(entry.name)) found.push(r);
  }
  return found;
}

const CERB = "src/modules/agent-launch/AgentLaunchCerberus.tsx";
const PANEL = "src/modules/agent-launch/AgentLaunchPanel.tsx";

runCase(async () => {
  const cerb = read(CERB);
  const panel = read(PANEL);
  if (cerb === null || panel === null) return broken((cerb === null ? CERB : PANEL) + " is not there");
  const c = codeOf(cerb);
  const p = codeOf(panel);
  const both = c + "\n" + p;
  const wrong = [];
  if (/\bFAKE_[A-Z0-9_]+/.test(c) || /\bFILL:/.test(cerb)) wrong.push(CERB + " still holds a stand-in row, model list or Code Mode reading");
  if (/\bFILL:/.test(panel)) wrong.push(PANEL + " still holds a FILL: marker");
  if (!/\bdiagnoser_models\b/.test(both)) wrong.push("the diagnoser's models are not read from census.choices.diagnoser_models");
  if (!/\b(kind|name)\s*===\s*['"]diagnoser['"]/.test(both)) wrong.push("nothing looks up the census row of kind diagnoser");
  if (!/\buseCodeMode\s*\(/.test(c) && !/\bapi\.settings\.(codeMode|saveCodeMode)\b/.test(c)) wrong.push(CERB + " does not reach the Settings card's Code Mode door (useCodeMode / api.settings.codeMode)");
  if (/\bfetch\s*\(/.test(c) || /\bapi\.agentLaunch\./.test(c)) wrong.push(CERB + " writes beside the panel's launch-table door");
  const passed = /<AgentLaunchCerberus\b[^>]*\bon[A-Z]\w*\s*=/.test(p) || /<AgentLaunchCerberus\b[^>]*\bsave\w*\s*=/.test(p);
  if (!passed && !/\buseAgentLaunch\s*\(/.test(c)) wrong.push("the diagnoser row is not saved through the panel's useAgentLaunch door");
  const at = p.search(/id=["']agent-cerberus["']/);
  const before = at < 0 ? "" : p.slice(Math.max(0, at - 400), at);
  const gated = /(&&|\?)\s*\(?\s*<AgentLaunchSection\s*$/.test(before) || /if\s*\([^)]*\)\s*return\s+null/.test(c);
  if (at < 0) wrong.push(PANEL + " draws no section agent-cerberus");
  else if (!gated) wrong.push("the Cerberus section is drawn whether or not the census holds the diagnoser row");
  if (wrong.length > 0) return broken([...new Set(wrong)].join("; "));
  return held("the Cerberus section is drawn only beside the census's diagnoser row, its models are census.choices.diagnoser_models, it saves through the panel's door and reads its Code Mode switch through the Settings card's door, with no stand-in left");
});
