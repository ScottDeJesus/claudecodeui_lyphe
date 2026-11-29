// protects: src/modules/cerberus/fixes/FixOpenings.tsx, src/modules/cerberus/fixes/FixProblemRow.tsx, src/modules/cerberus/fixes/FixStandingLine.tsx, src/modules/cerberus/fixes/FixesView.tsx, src/modules/cerberus/fixes/fixModel.ts, src/modules/cerberus/fixes/fixRefusal.ts, src/modules/cerberus/fixes/useFixActions.ts, src/modules/cerberus/hooks/useCerberusFix.ts, src/modules/agent-launch/AgentLaunchCerberus.tsx, src/modules/agent-launch/AgentLaunchPanel.tsx, src/modules/cerberus/fleet/NeedCard.tsx, src/modules/cerberus/sheet/CheckSheet.tsx, src/modules/cerberus/sheet/DiagnosisPanel.tsx, src/shared/cerberus-fix-types.ts, src/shared/cerberus-types.ts
// writes: none
// THE FILL LEAVES NOTHING STANDING IN. Iris composed the Fixes page, the Needs-you card's and the sheet's standing line and the
// Agent Chains Cerberus section with FILL: markers over stand-in data (fixFakes.ts, FAKE_* constants, fixTypes.ts declaring the
// pipeline's shapes locally). Once filled, none of that is left: no marker, no FAKE_, no fixFakes, fixTypes.ts at most re-exports
// the one contract (src/shared/cerberus-fix-types.ts, re-exported by src/shared/cerberus-types.ts), and the two standing lines
// read the check's own need.fix (the card's need.fixStanding, set from it) and detail.fix. A reading of the source as it stands, comments stripped for the code checks.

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

const FIXES = "src/modules/cerberus/fixes";
const NEED = "src/modules/cerberus/fleet/NeedCard.tsx";
const SHEET = "src/modules/cerberus/sheet/CheckSheet.tsx";
const NAMED = ["src/modules/cerberus/hooks/useCerberusFix.ts", "src/modules/agent-launch/AgentLaunchCerberus.tsx", "src/modules/agent-launch/AgentLaunchPanel.tsx", NEED, SHEET, "src/modules/cerberus/sheet/DiagnosisPanel.tsx"];
const CONTRACT_FROM = /^@\/shared\/cerberus-(fix-)?types(\.js)?$/;

runCase(async () => {
  const wrong = [];
  const fixes = sourcesUnder(FIXES);
  if (fixes.length === 0) return broken(FIXES + " holds no source");
  for (const rel of [...fixes, ...NAMED]) {
    const text = read(rel);
    if (text === null) { wrong.push(rel + " is not there"); continue; }
    if (/\bFILL:/.test(text)) wrong.push("a FILL: marker is left in " + rel);
    if (/\bFAKE_[A-Z0-9_]+/.test(codeOf(text))) wrong.push("a FAKE_ stand-in is still in " + rel);
    if (/fixFakes/.test(codeOf(text))) wrong.push(rel + " still imports fixFakes");
  }
  if (read(FIXES + "/fixFakes.ts") !== null) wrong.push(FIXES + "/fixFakes.ts, the stand-in data, is still there");
  const types = read(FIXES + "/fixTypes.ts");
  if (types !== null) {
    const code = codeOf(types);
    const bare = code.replace(/export\s+type\s*\{[^}]*\}\s*from\s*['"][^'"]+['"]\s*;?/g, "").replace(/import\s+type\s*\{[^}]*\}\s*from\s*['"][^'"]+['"]\s*;?/g, "");
    if (/\b(type|interface)\s+[A-Z]\w*\s*(=|\{|<)/.test(bare)) wrong.push(FIXES + "/fixTypes.ts still declares its own types instead of re-exporting the contract's");
    for (const m of code.matchAll(/from\s*['"]([^'"]+)['"]/g)) if (!CONTRACT_FROM.test(m[1])) wrong.push(FIXES + "/fixTypes.ts takes its types from " + m[1] + ", not the contract");
  }
  const fixTypes = read("src/shared/cerberus-fix-types.ts");
  if (fixTypes === null || !/export\s+type\s+CerberusFixView\b/.test(fixTypes)) wrong.push("src/shared/cerberus-fix-types.ts does not declare CerberusFixView");
  const contract = read("src/shared/cerberus-types.ts") ?? "";
  if (!/from\s*['"](\.\/|@\/shared\/)cerberus-fix-types(\.js)?['"]/.test(contract)) wrong.push("src/shared/cerberus-types.ts does not re-export cerberus-fix-types");
  const card = codeOf(read(NEED) ?? "");
  const cardReads = card.match(/<FixStandingLine\b[^>]*\bstanding=\{\s*need\??\.(fix|fixStanding)\s*\}/);
  if (cardReads === null) wrong.push(NEED + " does not draw FixStandingLine from need.fix (or need.fixStanding)");
  else if (cardReads[1] === "fixStanding") {
    const declared = /\bfixStanding\??\s*:\s*CerberusFixStanding\b/.test(codeOf((read("src/shared/cerberus-types.ts") ?? "") + "\n" + (read("src/shared/cerberus-fix-types.ts") ?? "")));
    const served = sourcesUnder("server/modules/cerberus").some((rel) => /\bfixStanding\s*:/.test(codeOf(read(rel) ?? "")));
    const mapped = sourcesUnder("src/modules/cerberus").some((rel) => /\bfixStanding\s*:\s*[\w$.?]+\.fix\b/.test(codeOf(read(rel) ?? ""))) || (declared && served);
    if (!mapped) wrong.push(NEED + " draws need.fixStanding, which neither the contract declares and the read model fills, nor anything under src/modules/cerberus sets from the server need's fix");
  }
  if (!/\bdetail\??\.fix\b/.test(codeOf(read(SHEET) ?? ""))) wrong.push(SHEET + " does not read detail.fix for its standing line");
  if (wrong.length > 0) return broken([...new Set(wrong)].join("; "));
  return held("no FILL: marker, FAKE_ stand-in or fixFakes import in the Fixes page, its hook, the Cerberus section, the card or the sheet; fixFakes.ts is gone; fixTypes.ts declares nothing of its own; the contract re-exports cerberus-fix-types; the card draws CerberusNeed.fixStanding and the sheet detail.fix");
});
