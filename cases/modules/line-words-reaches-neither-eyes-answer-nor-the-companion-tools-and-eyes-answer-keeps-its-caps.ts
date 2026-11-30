// protects: server/modules/companion/eyes/line-words.ts, server/modules/companion/eyes/git-lines.ts, server/modules/companion/eyes/eyes-answer.ts
// writes: none
//
// line-words.ts is the eyes' small helper with no I/O and git-lines.ts calls itself pure, yet line-words.ts took LIST_MAX,
// INLINE_MAX_CHARACTERS, moreLine and whenWords from eyes-answer.ts, which imports the companion tool files and through them
// about 1,424 server import links down to the transcript engine. The case follows the static import closure of line-words.ts
// and of git-lines.ts (relative and @/ = server/ specifiers; type-only imports and packages skipped) and fails when it reaches
// eyes-answer.ts, companion/tools/ or transcript-engine/, naming the chain. Then it imports eyes-answer.ts in a fresh process
// (scratch DATABASE_PATH and CERBERUS_DB_PATH) and reads that the four values it re-exports are still there, unchanged.

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SERVER = path.join(REPO, "server");
const EYES = "server/modules/companion/eyes/";
const ROOTS = [EYES + "line-words.ts", EYES + "git-lines.ts"];
const FORBIDDEN = [EYES + "eyes-answer.ts", "server/modules/companion/tools/", "server/modules/transcript-engine/"];
const SCRATCH_PREFIX = path.join(os.tmpdir(), "line-words-closure-case-");
const SPECIFIER = /(?:^|[\n;])\s*(?:import|export)\s+(type\s+)?(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/g;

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

function resolveSpecifier(fromFile: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith(".")) base = path.resolve(path.dirname(fromFile), spec);
  else if (spec.startsWith("@/")) base = path.join(SERVER, spec.slice(2));
  else return null;
  const stem = base.replace(/\.(js|mjs|ts)$/, "");
  for (const candidate of [base, stem + ".ts", stem + ".tsx", stem + ".js", stem + ".mjs", path.join(base, "index.ts"), path.join(base, "index.js")]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

function firstForbidden(root: string): { chain: string[] | null; size: number } {
  const start = path.join(REPO, root);
  const parent = new Map<string, string | null>([[start, null]]);
  const queue = [start];
  while (queue.length > 0) {
    const file = queue.shift() as string;
    const rel = path.relative(REPO, file);
    if (file !== start && FORBIDDEN.some((f) => rel === f || rel.startsWith(f))) {
      const chain: string[] = [];
      for (let at: string | null | undefined = file; at; at = parent.get(at)) chain.unshift(path.relative(REPO, at));
      return { chain, size: parent.size };
    }
    const text = fs.readFileSync(file, "utf8");
    for (const match of text.matchAll(SPECIFIER)) {
      if (match[1]) continue;
      const next = resolveSpecifier(file, match[2]);
      if (next && !parent.has(next)) {
        parent.set(next, file);
        queue.push(next);
      }
    }
  }
  return { chain: null, size: parent.size };
}

runCase(async () => {
  const failed: string[] = [];
  const sizes: string[] = [];
  for (const root of ROOTS) {
    const { chain, size } = firstForbidden(root);
    if (chain) failed.push(root + ": its imports reach " + chain[chain.length - 1] + " (" + chain.join(" -> ") + ")");
    else sizes.push(root + " closure " + size + " files");
  }
  const dir = fs.mkdtempSync(SCRATCH_PREFIX);
  let caps: Record<string, unknown> | null = null;
  let tail = "";
  try {
    const run = await childRun(dir, "caps",
      "const m = await import(" + JSON.stringify(path.join(REPO, EYES + "eyes-answer.ts")) + ");\n"
      + "process.stdout.write('\\nCAPS ' + JSON.stringify({ LIST_MAX: m.LIST_MAX, INLINE_MAX_CHARACTERS: m.INLINE_MAX_CHARACTERS, moreLine: typeof m.moreLine, whenWords: typeof m.whenWords }) + '\\n');\n"
      + "process.exit(0);\n");
    const line = run.stdout.split("\n").find((l) => l.startsWith("CAPS "));
    if (line) caps = JSON.parse(line.slice(5));
    tail = "exit " + run.code + ": " + (run.stderr.trim().split("\n").slice(-1)[0] ?? "").slice(0, 200);
  } finally {
    if (dir.startsWith(SCRATCH_PREFIX)) fs.rmSync(dir, { recursive: true, force: true });
  }
  if (!caps) {
    if (failed.length > 0) return broken(failed.join("; ") + "; and " + EYES + "eyes-answer.ts could not be imported (" + tail + ")");
    return cannotRun(EYES + "eyes-answer.ts could not be imported: " + tail);
  }
  const want: Record<string, unknown> = { LIST_MAX: 20, INLINE_MAX_CHARACTERS: 2000, moreLine: "function", whenWords: "function" };
  const wrong = Object.keys(want).filter((k) => caps?.[k] !== want[k]).map((k) => k + " is " + JSON.stringify(caps?.[k]) + ", not " + JSON.stringify(want[k]));
  if (wrong.length > 0) failed.push(EYES + "eyes-answer.ts: " + wrong.join(", "));
  if (failed.length > 0) return broken(failed.join("; "));
  return held(sizes.join("; ") + "; eyes-answer.ts still exports LIST_MAX 20, INLINE_MAX_CHARACTERS 2000, moreLine and whenWords");
});
