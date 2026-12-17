// protects: server/modules/settings/single-session-switches.ts, server/modules/settings/deepseek-flash-switch.ts, /home/lyphe/.claude/hooks/plan_runner/single/switch.py
// writes: none
// Usage-saving mode's four switches (single-session-builds, settings seam S10). CloudCLI writes and reads the four flag files the house's
// plan_runner.single.switch reads: single_session.flag (master) and single_session_<scope>.flag (cards, inline, auto), in the folder
// SINGLE_SESSION_FLAG_DIR names at CALL time, else ~/.claude/state. A scope counts only under an on master (cardsLive), a stored scope keeps its
// value under an off master. Only the flag helpers touch the files. This case points the folder at scratch and only LOOKS at the operator's files.
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const MODULE = path.join(ROOT, "server/modules/settings/single-session-switches.ts");
const OPERATOR_DIR = path.join(os.homedir(), ".claude", "state");
const OPERATOR_FILES = ["single_session.flag", "single_session_cards.flag", "single_session_inline.flag", "single_session_auto.flag"];
const PY = 'import json;from plan_runner.single import switch;print(json.dumps([switch.on(),switch.on("cards"),switch.on("auto")]))';
const KEYS = ["auto", "autoLive", "cards", "cardsLive", "inline", "inlineLive", "master"];

async function word(file: string): Promise<string> {
  try { return (await readFile(file, "utf8")).trim(); } catch { return "(absent)"; }
}
async function fingerprint(file: string): Promise<string> {
  try { const s = await stat(file); return String(s.mtimeMs) + ":" + (await word(file)); } catch { return "(absent)"; }
}
function house(dir: string): string {
  const ran = spawnSync("python3", ["-c", PY], { encoding: "utf8", timeout: 60000, env: { ...process.env, PYTHONPATH: path.join(os.homedir(), ".claude", "hooks"), SINGLE_SESSION_FLAG_DIR: dir } });
  return ran.status === 0 ? String(ran.stdout).trim().split("\n").pop() ?? "" : "python failed: " + String(ran.stderr).trim().split("\n").pop();
}

runCase(async (t: any) => {
  const dir = await scratchDir(t, "single-switches");
  const other = path.join(dir, "second");
  await mkdir(other);
  const before = await Promise.all(OPERATOR_FILES.map((f) => fingerprint(path.join(OPERATOR_DIR, f))));
  process.env.SINGLE_SESSION_FLAG_DIR = dir;
  let mod: any;
  try { mod = await import(pathToFileURL(MODULE).href); }
  catch (e: any) {
    const said = String(e?.message ?? e).split("\n")[0];
    return /Cannot find module|ENOENT|ERR_MODULE_NOT_FOUND/.test(said) ? broken("server/modules/settings/single-session-switches.ts is not there yet: " + said) : cannotRun("single-session-switches.ts would not load: " + said);
  }
  for (const name of ["readSingleSessionSwitches", "writeSingleSessionSwitch", "SINGLE_SESSION_SCOPES"]) {
    if (!(name in mod)) return broken("single-session-switches.ts exports no " + name);
  }
  const wrong: string[] = [];
  const at = (d: string) => { process.env.SINGLE_SESSION_FLAG_DIR = d; };
  const read = async () => { const r = await mod.readSingleSessionSwitches(); return r; };
  const scopeKeys = Object.keys(mod.SINGLE_SESSION_SCOPES).sort().join(",");
  if (scopeKeys !== "auto,cards,inline") wrong.push("SINGLE_SESSION_SCOPES holds " + scopeKeys + ", not auto,cards,inline");

  let r = await read();
  if (Object.keys(r).sort().join(",") !== KEYS.join(",")) wrong.push("the read answered the keys " + Object.keys(r).sort().join(",") + ", not " + KEYS.join(","));
  if (KEYS.some((k) => r[k] !== false)) wrong.push("with no flag files some switch did not read false: " + JSON.stringify(r));

  await mod.writeSingleSessionSwitch("master", true);
  if ((await word(path.join(dir, "single_session.flag"))) !== "on") wrong.push("master on left single_session.flag holding " + (await word(path.join(dir, "single_session.flag"))));
  r = await read();
  if (r.master !== true || r.cards !== false || r.cardsLive !== false) wrong.push("after master on the read was " + JSON.stringify(r));

  await mod.writeSingleSessionSwitch("cards", true);
  if ((await word(path.join(dir, "single_session_cards.flag"))) !== "on") wrong.push("cards on left single_session_cards.flag holding " + (await word(path.join(dir, "single_session_cards.flag"))));
  r = await read();
  if (r.cards !== true || r.cardsLive !== true || r.inlineLive !== false || r.autoLive !== false) wrong.push("after cards on the read was " + JSON.stringify(r));
  const both = house(dir);
  if (both !== "[true, true, false]") wrong.push("with master and cards on the house's switch.on() / on(cards) / on(auto) read " + both + ", not [true, true, false]");
  for (const f of ["single_session_inline.flag", "single_session_auto.flag"]) {
    const w = await word(path.join(dir, f));
    if (w !== "(absent)" && w !== "off") wrong.push(f + " was written to " + w + " though no scope named it");
  }

  await mod.writeSingleSessionSwitch("master", false);
  r = await read();
  if (r.master !== false || r.cards !== true || r.cardsLive !== false) wrong.push("with master off the read was " + JSON.stringify(r) + ", not a stored cards true with cardsLive false");
  const off = house(dir);
  if (off !== "[false, false, false]") wrong.push("with master off the house read " + off + ", not [false, false, false]");

  at(other);
  r = await read();
  if (KEYS.some((k) => r[k] !== false)) wrong.push("the folder was not read at call time: pointed at an empty folder the read was " + JSON.stringify(r));
  at(dir);
  if ((await read()).cards !== true) wrong.push("pointed back at the first folder the stored cards switch did not read true");

  const agree = path.join(dir, "agree");
  await mkdir(agree);
  const disagree: string[] = [];
  for (const text of ["on", "ON\n", "off\n", "", "maybe", "on 5\n", "garbage text\n"]) {
    await writeFile(path.join(agree, "single_session.flag"), text);
    at(agree);
    const ts = (await read()).master;
    const py = house(agree).startsWith("[true");
    if (ts !== py) disagree.push(JSON.stringify(text) + " reads " + ts + " here and " + py + " in the house");
  }
  if (disagree.length) wrong.push("the two sides disagree on a flag text: " + disagree.join("; "));

  const after = await Promise.all(OPERATOR_FILES.map((f) => fingerprint(path.join(OPERATOR_DIR, f))));
  if (JSON.stringify(after) !== JSON.stringify(before)) wrong.push("an operator flag file under ~/.claude/state changed while the folder pointed at scratch");
  if (wrong.length) return broken(wrong.join("; ").slice(0, 900));
  return held("master and cards written to their own files, cardsLive only under both, a stored cards kept under an off master, the folder read per call, the house's switch.on() agreed for every flag text, the operator's files untouched");
});