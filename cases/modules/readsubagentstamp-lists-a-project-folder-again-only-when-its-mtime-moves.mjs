// protects: server/modules/providers/services/session-agents.service.ts
// writes: none
//
// Card "Each history-cache check lists a whole Claude project folder (3,618 entries) for legacy agent files
// that do not exist": readSubagentStamp listed the WHOLE project folder on every call to find loose agent-*.jsonl
// files of an older Claude layout. The card keeps, per project folder, the loose names with the folder's mtimeMs
// and lists again only when that mtime moved; the loose files' own stats stay per call, so the stamp is unchanged.
// This case holds both halves. In a scratch project folder (a transcript, one <sid>/subagents/ sidechain) a
// cloudcli-tsx child imports the live module, counts every listing of the project folder (fs/promises readdir and
// opendir, fs readdir and readdirSync), and calls the stamp: four times cold-then-warm, after a loose agent file is
// added, after its mtime alone moves, after it is removed. Held: one listing for the four calls, one more after the
// add and after the remove only, and each stamp is count:newestMs of the files as they stand. Run once per size, a
// fresh child and folder each, beside the signed-in app at 1440x900 and 390x844. Only scratch files are written.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase, CannotRun } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const MODULE = path.join(REPO, "server/modules/providers/services/session-agents.service.ts");
const TSX_HOME = path.join(os.homedir(), ".claude/scripts/cloudcli-tsx");
const TSX = fs.existsSync(TSX_HOME) ? TSX_HOME : "cloudcli-tsx";
const SID = "5b1f0c2e-0000-4000-8000-00000000c173";
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

const PROBE = `
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
const [modulePath, P, SID] = process.argv.slice(2);
let lists = 0;
const mine = (d) => { try { return path.resolve(String(d)) === P; } catch { return false; } };
for (const [obj, key] of [[fsp, "readdir"], [fsp, "opendir"], [fs, "readdir"], [fs, "readdirSync"], [fs, "opendir"], [fs, "opendirSync"]]) {
  const orig = obj[key];
  obj[key] = function (d, ...rest) { if (mine(d)) lists += 1; return orig.call(this, d, ...rest); };
}
const mod = await import(modulePath);
const T = path.join(P, SID + ".jsonl");
const steps = [];
const at = async (label) => steps.push({ label, stamp: await mod.readSubagentStamp(T, SID), lists });
const sub = path.join(P, SID, "subagents", "agent-a1.jsonl");
const subMs = fs.statSync(sub).mtimeMs;
for (const l of ["cold", "warm1", "warm2", "warm3"]) await at(l);
const loose = path.join(P, "agent-legacy1.jsonl");
fs.writeFileSync(loose, "{}\\n");
const t1 = new Date(Date.now() + 60000); fs.utimesSync(loose, t1, t1);
const t1Ms = fs.statSync(loose).mtimeMs;
await at("added");
const t2 = new Date(Date.now() + 120000); fs.utimesSync(loose, t2, t2);
const t2Ms = fs.statSync(loose).mtimeMs;
await at("touched");
fs.unlinkSync(loose);
await at("removed");
process.stdout.write("PROBE " + JSON.stringify({ steps, subMs, t1Ms, t2Ms }) + "\\n");
process.exit(0);
`;

function judge(r, size) {
  const wrong = [];
  const s = Object.fromEntries(r.steps.map((x) => [x.label, x]));
  const one = `1:${r.subMs}`;
  if (s.cold.lists < 1) throw new CannotRun(`at ${size}: no listing of the project folder was seen on a cold call — the probe cannot observe how the folder is read`);
  for (const l of ["cold", "warm1", "warm2", "warm3", "removed"]) if (s[l].stamp !== one) wrong.push(`${l} stamp ${s[l].stamp}, wanted ${one}`);
  if (s.added.stamp !== `2:${r.t1Ms}`) wrong.push(`added stamp ${s.added.stamp}, wanted 2:${r.t1Ms}`);
  if (s.touched.stamp !== `2:${r.t2Ms}`) wrong.push(`touched stamp ${s.touched.stamp}, wanted 2:${r.t2Ms} (the loose file's stat must stay per call)`);
  const base = s.cold.lists;
  if (s.warm3.lists !== base) wrong.push(`the project folder was listed ${s.warm3.lists} times over four calls with nothing changed, wanted ${base}`);
  if (s.added.lists !== s.warm3.lists + 1) wrong.push(`after a loose file was added the folder was listed ${s.added.lists - s.warm3.lists} more times, wanted 1`);
  if (s.touched.lists !== s.added.lists) wrong.push(`moving only the loose file's mtime listed the folder ${s.touched.lists - s.added.lists} more times, wanted 0`);
  if (s.removed.lists !== s.touched.lists + 1) wrong.push(`after the loose file was removed the folder was listed ${s.removed.lists - s.touched.lists} more times, wanted 1`);
  return wrong.map((w) => `${size}: ${w}`);
}

runCase(async (t) => {
  if (!fs.existsSync(MODULE)) return broken(`${MODULE}: the file is gone`);
  const wrong = [];
  const said = [];
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const inner = await page.evaluate(() => [window.innerWidth, window.innerHeight]);
    if (inner[0] !== size.viewport.width) throw new CannotRun(`the page opened ${inner.join("x")}, not ${size.name}`);
    const dir = await scratchDir(t, "stamp-" + size.name);
    const P = fs.realpathSync(path.join(dir));
    const proj = path.join(P, "project");
    fs.mkdirSync(path.join(proj, SID, "subagents"), { recursive: true });
    for (let i = 0; i < 40; i += 1) fs.writeFileSync(path.join(proj, `other-${i}.jsonl`), "{}\n");
    fs.writeFileSync(path.join(proj, SID + ".jsonl"), "{}\n");
    fs.writeFileSync(path.join(proj, SID, "subagents", "agent-a1.jsonl"), "{}\n");
    const probe = path.join(P, "probe.ts");
    fs.writeFileSync(probe, PROBE);
    let out;
    try {
      out = execFileSync(TSX, [probe, MODULE, proj, SID], { encoding: "utf8", timeout: 90000, stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      throw new CannotRun(`the probe did not run under ${TSX} — ${String(error.stderr || error.message).split("\n").filter(Boolean).slice(-2).join(" ")}`);
    }
    const line = out.split("\n").find((l) => l.startsWith("PROBE "));
    if (!line) throw new CannotRun(`the probe printed no answer: ${out.slice(-200)}`);
    const r = JSON.parse(line.slice(6));
    wrong.push(...judge(r, size.name));
    said.push(`${size.name}: listings ${r.steps.map((x) => x.label + "=" + x.lists).join(",")}`);
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held(`the project folder is listed only when its mtime moves, stamps unchanged — ${said.join("; ")}`);
});
