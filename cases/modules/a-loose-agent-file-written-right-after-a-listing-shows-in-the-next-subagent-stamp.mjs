// protects: server/modules/providers/services/session-agents.service.ts
// writes: none
//
// Review of card-b-157-c-1737: readSubagentStamp now caches a project folder's loose agent-*.jsonl names keyed
// by the folder's mtimeMs. Linux stamps a directory's mtime from a coarse clock (one tick is milliseconds), so a
// file created in the same tick as the listing leaves the mtime equal to the cached one and the new file is
// never seen until the folder changes again (measured: 152 of 200 fresh folders missed it, all still 50 ms on).
// This case: a cloudcli-tsx child imports the live module and, over 200 fresh scratch folders, stamps a session
// (listing cached), writes a loose agent file at once, and stamps again. Held when every second stamp counts the
// file. Run beside the signed-in app at 1440x900 and 390x844, a fresh child each. Only scratch files are written.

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
const TRIALS = 200;
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

const PROBE = `
import fs from "node:fs";
import path from "node:path";
const [modulePath, base, trials] = process.argv.slice(2);
const mod = await import(modulePath);
let missed = 0;
let example = "";
for (let i = 0; i < Number(trials); i += 1) {
  const P = path.join(base, "p" + i);
  fs.mkdirSync(P);
  const T = path.join(P, "s.jsonl");
  fs.writeFileSync(T, "{}\\n");
  await mod.readSubagentStamp(T, "s");
  fs.writeFileSync(path.join(P, "agent-x.jsonl"), "{}\\n");
  const s = await mod.readSubagentStamp(T, "s");
  if (!s.startsWith("1:")) { missed += 1; if (!example) example = JSON.stringify(s); }
}
process.stdout.write("PROBE " + JSON.stringify({ missed, example }) + "\\n");
process.exit(0);
`;

runCase(async (t) => {
  if (!fs.existsSync(MODULE)) return broken(`${MODULE}: the file is gone`);
  const wrong = [];
  const said = [];
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const inner = await page.evaluate(() => window.innerWidth);
    if (inner !== size.viewport.width) throw new CannotRun(`the page opened ${inner} wide, not ${size.name}`);
    const dir = fs.realpathSync(await scratchDir(t, "tick-" + size.name));
    const base = path.join(dir, "folders");
    fs.mkdirSync(base);
    const probe = path.join(dir, "probe.ts");
    fs.writeFileSync(probe, PROBE);
    let out;
    try {
      out = execFileSync(TSX, [probe, MODULE, base, String(TRIALS)], { encoding: "utf8", timeout: 120000, stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      throw new CannotRun(`the probe did not run under ${TSX} — ${String(error.stderr || error.message).split("\n").filter(Boolean).slice(-2).join(" ")}`);
    }
    const line = out.split("\n").find((l) => l.startsWith("PROBE "));
    if (!line) throw new CannotRun(`the probe printed no answer: ${out.slice(-200)}`);
    const r = JSON.parse(line.slice(6));
    if (r.missed > 0) wrong.push(`${size.name}: ${r.missed} of ${TRIALS} stamps taken right after a loose agent file was written still read ${r.example}, the cached listing's answer`);
    else said.push(`${size.name}: all ${TRIALS} counted the new file`);
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held(said.join("; "));
});
