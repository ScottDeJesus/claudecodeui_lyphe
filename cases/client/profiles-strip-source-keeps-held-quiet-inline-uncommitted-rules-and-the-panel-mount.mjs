// protects: src/modules/agent-launch/AgentLaunchProfiles.tsx, src/modules/agent-launch/AgentLaunchPanel.tsx, src/modules/i18n/locales/en/common.json
// writes: none
//
// THE PROFILES STRIP KEEPS THE RULES THE PAGE CANNOT SHOW. A reading of the source as it stands, comments stripped: the file is under
// 300 lines; nothing is `disabled` (a held strip is dimmed, pointer-off, aria-busy); no window.confirm, no kit Tooltip, no browser
// storage; no state holds which profile is current; a comment stands above each useState; every Button is the quiet one; every
// agentLaunch.profiles.* key it names is in en/common.json; the panel mounts it between the notices and the defaults only when
// the census has profiles.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const STRIP = "src/modules/agent-launch/AgentLaunchProfiles.tsx";
const PANEL = "src/modules/agent-launch/AgentLaunchPanel.tsx";
const codeOf = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");
const read = (rel) => { try { return fs.readFileSync(path.join(ROOT, rel), "utf8"); } catch { return null; } };

runCase(async () => {
  const src = read(STRIP);
  const panel = read(PANEL);
  const en = read("src/modules/i18n/locales/en/common.json");
  if (src === null || panel === null || en === null) return broken("the strip, the panel or the en bundle is not there");
  const wrong = [];
  const lines = src.split("\n");
  if (lines.length >= 300) wrong.push(`the strip is ${lines.length} lines, not under 300`);
  const c = codeOf(src);
  if (/\bdisabled\b/.test(c.replace(/aria-disabled/g, ""))) wrong.push("the strip sets or reads disabled; a held strip is dimmed, pointer-off and aria-busy");
  if (!/aria-busy/.test(c) || !/pointer-events-none/.test(c)) wrong.push("the strip lacks aria-busy or pointer-events-none for its held state");
  if (/window\.confirm|\bconfirm\s*\(/.test(c)) wrong.push("the strip calls confirm");
  if (/\bTooltip\b/.test(c)) wrong.push("the strip uses the kit Tooltip, which draws behind the window");
  if (/localStorage|sessionStorage|indexedDB|\bfetch\s*\(|api\.agentLaunch/.test(c)) wrong.push("the strip stores or fetches something of its own");
  const states = [...c.matchAll(/const \[(\w+), set\w+\] = useState/g)].map((m) => m[1]);
  if (states.some((s) => /current/i.test(s))) wrong.push("a state holds which profile is current; it is read from props");
  lines.forEach((line, i) => {
    if (!/useState[<(]/.test(line) || /^\s*(\/\/|\*)/.test(line)) return;
    let j = i - 1;
    while (j >= 0 && lines[j].trim() === "") j -= 1;
    if (j < 0 || !/^\s*(\/\/|\*\/|\*)/.test(lines[j])) wrong.push(`no comment above the useState at line ${i + 1}`);
  });
  const buttons = [...c.matchAll(/<Button\b[^>]*>/g)].map((m) => m[0]);
  if (buttons.length === 0 || buttons.some((b) => !/\{\.\.\.QUIET\}/.test(b))) wrong.push("a Button of the strip is not the quiet one");
  const quiet = /const QUIET = \{([^}]*)\}/.exec(c);
  if (!quiet || /primary|default|solid/.test(quiet[1])) wrong.push("QUIET names a primary variant");
  let bundle;
  try { bundle = JSON.parse(en).agentLaunch?.profiles ?? {}; } catch { bundle = {}; }
  const keys = new Set([...src.matchAll(/agentLaunch\.profiles\.(\w+)/g)].map((m) => m[1]));
  const missing = [...keys].filter((k) => typeof bundle[k] !== "string");
  if (keys.size === 0 || missing.length > 0) wrong.push(`en/common.json lacks agentLaunch.profiles.${missing.join(", ")}`);
  const p = codeOf(panel);
  const at = (s) => p.indexOf(s);
  if (!(at("<AgentLaunchNotices") >= 0 && at("<AgentLaunchNotices") < at("<AgentLaunchProfiles") && at("<AgentLaunchProfiles") < at("<AgentLaunchDefaults"))) wrong.push("the panel does not mount the strip between the notices and the defaults");
  if (!/profiles\s*!==\s*undefined\s*&&\s*\(?\s*<AgentLaunchProfiles/.test(p)) wrong.push("the panel mounts the strip without gating it on the census carrying profiles");
  if (wrong.length > 0) return broken([...new Set(wrong)].join("; "));
  return held("the strip is under 300 lines, never disabled, asks no confirm or tooltip, keeps nothing in the browser or of which profile is current, comments each state, draws only quiet buttons, has every string in en/common.json, and sits between the notices and defaults only when the census has profiles");
});
