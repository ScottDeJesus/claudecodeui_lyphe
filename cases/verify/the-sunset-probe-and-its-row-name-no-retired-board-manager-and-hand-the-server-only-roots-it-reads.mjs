// With scripts/sunset-probe.sh restored and a docstore row governing it → the script is read, each scratch root its boot hands the probe server (NAME="${prefix}…") is looked up in the repo's tracked code outside scripts/, cases/, docs/ and markdown, and every row governing the script is read → neither the script nor any governing row names the retired board manager or her board server, and every scratch root the boot hands the server is one the code reads.
//
// protects: scripts/sunset-probe.sh, server
// writes: none
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { spawnSync } from "node:child_process";
import fs from "node:fs";

const REPO = "/home/lyphe/.claude/claudecodeui_lyphe";
const LIB = REPO + "/scripts/sunset-probe.sh";
const HER = new RegExp("me" + "tis|kanban[-_]pm", "i"); // the retired board manager and her board server, never whole in this file
const HER_ALL = new RegExp("me" + "tis|kanban[-_]pm", "gi");
const DOCSTORE = fs.existsSync("/home/lyphe/.claude/scripts/docstore") ? "/home/lyphe/.claude/scripts/docstore" : "docstore";
const ROOT_HANDED = /\b([A-Z][A-Z0-9_]+)="\$\{?prefix\}?/g;
const CODE = ["--", ".", ":!scripts", ":!cases", ":!docs", ":!*.md", ":!.verify"];
const masked = (s) => s.replace(HER_ALL, "<her name>");

runCase(async () => {
  if (!fs.existsSync(LIB)) return broken("scripts/sunset-probe.sh is missing");
  const text = fs.readFileSync(LIB, "utf8");
  const parts = [];
  const lines = text.split("\n").map((l, i) => (HER.test(l) ? i + 1 : 0)).filter(Boolean);
  if (lines.length) parts.push("scripts/sunset-probe.sh names the retired board manager or her board server on line(s) " + lines.join(", "));
  const vars = [...new Set([...text.matchAll(ROOT_HANDED)].map((m) => m[1]))];
  for (const v of vars) {
    const g = spawnSync("git", ["-C", REPO, "grep", "-l", "-w", v, ...CODE], { encoding: "utf8" });
    if (g.status === 1) parts.push("scripts/sunset-probe.sh hands the probe server " + masked(v) + ", which no tracked code reads");
    else if (g.status !== 0) return cannotRun("git grep failed for " + masked(v) + ": " + (g.stderr || "").split("\n")[0]);
  }
  const gov = spawnSync(DOCSTORE, ["govern", LIB], { encoding: "utf8", timeout: 60000, maxBuffer: 16 * 1024 * 1024 });
  if (gov.error || gov.status !== 0) return cannotRun("docstore govern would not answer: " + (gov.error?.message || (gov.stderr || "").split("\n")[0]));
  const tokens = [...new Set((gov.stdout.match(/\b(?:MAN|INV)-\d+\b/g) || []))];
  if (!tokens.length) parts.push("no docstore row governs scripts/sunset-probe.sh");
  for (const t of tokens) {
    const r = spawnSync(DOCSTORE, ["get", t, "--text"], { encoding: "utf8", timeout: 60000, maxBuffer: 16 * 1024 * 1024 });
    if (r.status === 0 && HER.test(r.stdout)) parts.push(t + " (governing the script) names the retired board manager or her board server");
  }
  if (parts.length) return broken(parts.join("; "));
  return held("the probe and its " + tokens.length + " governing row(s) name neither, and all " + vars.length + " scratch roots it hands the server are read by the code");
});
