// With server/modules/cerberus/MANUAL.md, warden/MANUAL.md and ~/.claude/hooks/MANUAL.md naming scripts/sunset-probe.sh and the cerberus manual pointing readers to the retired MAN-673 → the three manuals are read and docstore get MAN-673 is asked → every manual that names scripts/sunset-probe.sh names a file that exists, and every MAN-673 a manual cites is a standing docstore row.
//
// protects: server/modules/cerberus/MANUAL.md, warden/MANUAL.md, /home/lyphe/.claude/hooks/MANUAL.md, scripts/sunset-probe.sh
// writes: none
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const REPO = "/home/lyphe/.claude/claudecodeui_lyphe";
const LIB = path.join(REPO, "scripts/sunset-probe.sh");
const MANUALS = [
  ["server/modules/cerberus/MANUAL.md", path.join(REPO, "server/modules/cerberus/MANUAL.md")],
  ["warden/MANUAL.md", path.join(REPO, "warden/MANUAL.md")],
  ["/home/lyphe/.claude/hooks/MANUAL.md", "/home/lyphe/.claude/hooks/MANUAL.md"],
];
const DOCSTORE = fs.existsSync("/home/lyphe/.claude/scripts/docstore") ? "/home/lyphe/.claude/scripts/docstore" : "docstore";

let man673;
/** docstore get MAN-673, once: "" when the row stands, else the refusal's first line. */
function man673Refusal() {
  if (man673 !== undefined) return man673;
  const r = spawnSync(DOCSTORE, ["get", "MAN-673"], { encoding: "utf8", timeout: 60000, maxBuffer: 16 * 1024 * 1024 });
  if (r.error) throw new Error("docstore would not run: " + r.error.message);
  man673 = r.status === 0 ? "" : ((r.stderr || "").trim().split("\n")[0] || "exit " + r.status);
  return man673;
}

runCase(async () => {
  const parts = [];
  let read = 0;
  for (const [name, abs] of MANUALS) {
    if (!fs.existsSync(abs)) continue;
    read++;
    const text = fs.readFileSync(abs, "utf8");
    if (text.includes("scripts/sunset-probe.sh") && !fs.existsSync(LIB)) parts.push(name + " names scripts/sunset-probe.sh, which is not there");
    if (/\bMAN-673\b/.test(text)) {
      let why;
      try { why = man673Refusal(); } catch (e) { return cannotRun(String(e.message)); }
      if (why) parts.push(name + " cites MAN-673, which docstore get refuses (" + why + ")");
    }
  }
  if (!read) return cannotRun("none of the three manuals is on this box");
  if (parts.length) return broken(parts.join("; "));
  return held("every manual naming scripts/sunset-probe.sh names a file that exists, and every MAN-673 they cite is a standing row");
});
