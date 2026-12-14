// protects: .env.example
// writes: none
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import { runCase, held, broken, cannotRun } from "../lib/case.mjs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe";
const ENV_FILE = ROOT + "/.env.example";

// Starting from .env.example, whose header says it lists only variables the code reads -> every VAR= set on an
// uncommented line is git-grepped as a whole word outside .env.example, *.md and cases/ -> each has a reader
// (VITE_CONTEXT_WINDOW, read by nothing, is not set), and CONTEXT_WINDOW= is still set and read by server/.

const readers = (name, paths) => {
  const r = spawnSync("git", ["grep", "-l", "-w", name, "--", ...paths], { cwd: ROOT, encoding: "utf8" });
  if (r.status !== 0 && r.status !== 1) throw new Error("git grep " + name + " exited " + r.status + ": " + (r.stderr || "").trim());
  return r.stdout.split("\n").filter(Boolean);
};

runCase(async () => {
  if (!fs.existsSync(ENV_FILE)) return cannotRun(".env.example not readable at " + ENV_FILE);
  const lines = fs.readFileSync(ENV_FILE, "utf8").split("\n");
  const wrong = [];
  const set = [];
  lines.forEach((l, i) => {
    const m = /^\s*([A-Z_][A-Z0-9_]*)=/.exec(l);
    if (m) set.push({ name: m[1], line: i + 1 });
  });
  if (!set.length) return cannotRun(".env.example sets no variable at all");
  for (const v of set) {
    const found = readers(v.name, [".", ":!.env.example", ":!*.md", ":!cases/"]);
    if (!found.length) wrong.push(".env.example line " + v.line + " sets " + v.name + ", which no code outside .env.example, *.md and cases/ reads");
  }
  const cw = set.find((v) => v.name === "CONTEXT_WINDOW");
  if (!cw) wrong.push(".env.example no longer sets CONTEXT_WINDOW");
  const serverReads = readers("process.env.CONTEXT_WINDOW", ["server/"]);
  if (!serverReads.length) wrong.push("nothing under server/ reads process.env.CONTEXT_WINDOW");
  if (wrong.length) return broken(wrong.slice(0, 6).join("; "));
  return held(set.length + " variables set, each read by code; CONTEXT_WINDOW set at line " + cw.line + " and read by " + serverReads.join(", "));
});