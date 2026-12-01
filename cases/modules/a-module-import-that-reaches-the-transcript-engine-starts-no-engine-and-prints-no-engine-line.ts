// protects: server/modules/transcript-engine/index.ts, server/modules/providers/services/provider-token-usage.service.ts, server/modules/companion/eyes/eyes-answer.ts, server/modules/companion/eyes/line-words.ts, server/modules/companion/eyes/git-lines.ts, server/modules/companion/eyes/card-lines.ts, server/modules/companion/eyes/cerberus-lines.ts, server/modules/companion/eyes/memory-lines.ts, server/modules/companion/eyes/kanban-lines.ts
// writes: none
//
// The transcript engine's door started its resident Rust process at the top of its file, so any process whose imports reached
// it (a probe, a script, a case importing a pure eyes module) started the engine and engine-status.ts logged
// "[transcript-engine] ready: ..." (stdout) or "[transcript-engine] not available: ..." (stderr) into that process's output.
// The case imports each module alone in its own fresh process (cloudcli-tsx, scratch DATABASE_PATH and CERBERUS_DB_PATH so no
// live database is opened), waits 4 s for an engine that would start, and reads both streams: any [transcript-engine] line
// means that module's import started the engine.

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MODULES = [
  "server/modules/transcript-engine/index.ts",
  "server/modules/providers/services/provider-token-usage.service.ts",
  "server/modules/companion/eyes/eyes-answer.ts",
  "server/modules/companion/eyes/line-words.ts",
  "server/modules/companion/eyes/git-lines.ts",
  "server/modules/companion/eyes/card-lines.ts",
  "server/modules/companion/eyes/cerberus-lines.ts",
  "server/modules/companion/eyes/memory-lines.ts",
  "server/modules/companion/eyes/kanban-lines.ts",
];
const WAIT_MS = 4000;
const SCRATCH_PREFIX = path.join(os.tmpdir(), "engine-import-case-");

function childRun(dir: string, tag: string, body: string, timeoutMs = 120000): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const file = path.join(dir, tag + ".ts");
  fs.writeFileSync(file, body);
  return new Promise((resolve) => {
    const child = spawn("cloudcli-tsx", [file], {
      cwd: REPO,
      env: { ...process.env, DATABASE_PATH: path.join(dir, tag + "-db.sqlite"), CERBERUS_DB_PATH: path.join(dir, tag + "-cerberus.sqlite") },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (b) => { stdout += b; });
    child.stderr.on("data", (b) => { stderr += b; });
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("close", (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

runCase(async () => {
  const dir = fs.mkdtempSync(SCRATCH_PREFIX);
  try {
    const runs = await Promise.all(MODULES.map((rel, i) => childRun(dir, "import-" + i,
      "await import(" + JSON.stringify(path.join(REPO, rel)) + ");\n"
      + "await new Promise((r) => setTimeout(r, " + WAIT_MS + "));\n"
      + "process.stderr.write('IMPORTED-ALONE\\n');\n"
      + "process.exit(0);\n")));
    const failed: string[] = [];
    const unrun: string[] = [];
    runs.forEach((run, i) => {
      const lines = (run.stdout + "\n" + run.stderr).split("\n").filter((l) => l.includes("[transcript-engine]"));
      if (lines.length > 0) {
        failed.push(MODULES[i] + ": importing it alone printed " + JSON.stringify(lines[0].trim().slice(0, 120)));
      } else if (!run.stderr.includes("IMPORTED-ALONE")) {
        unrun.push(MODULES[i] + " (exit " + run.code + "): " + run.stderr.trim().split("\n").slice(-1)[0]?.slice(0, 200));
      }
    });
    if (failed.length > 0) return broken(failed.join("; "));
    if (unrun.length > 0) return cannotRun("a module did not finish importing: " + unrun.join("; "));
    return held("each of " + MODULES.length + " modules imported alone printed no [transcript-engine] line within " + WAIT_MS + " ms");
  } finally {
    if (dir.startsWith(SCRATCH_PREFIX)) fs.rmSync(dir, { recursive: true, force: true });
  }
});
