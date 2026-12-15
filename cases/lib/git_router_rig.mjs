// git_router_rig.mjs — a scratch git repository with oversized committed files, and the door that asks the real git router
// about it in a child process (git_router_probe.ts, run by cloudcli-tsx), one request per child so memory is measured clean.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..", "..");
const PROBE = path.join(HERE, "git_router_probe.ts");
const TSX = [path.join(os.homedir(), ".claude/scripts/cloudcli-tsx")].find((p) => fs.existsSync(p)) ?? "cloudcli-tsx";
const PREFIX = "case-git-ceiling-";

export const DIFF_CEILING = 5 * 1024 * 1024; // git.routes.ts's MAXIMUM_DIFF_FILE_BYTES
export const OVER = 8 * 1024 * 1024; // a file over that ceiling
export const HUGE = 64 * 1024 * 1024; // a committed file whose whole read shows in the server's memory

function writeBytes(dir, name, bytes) {
  fs.writeFileSync(path.join(dir, name), Buffer.alloc(bytes, "x".repeat(63) + "\n"));
}

/**
 * A repository: HEAD holds small.txt ("old\n"), shrunk.txt and gone.txt (OVER bytes each) and, with huge, big.txt (HUGE bytes).
 * The working tree then holds small.txt "new\n", shrunk.txt "tiny\n" (5 bytes), gone.txt deleted, added.txt staged and not in
 * HEAD, fresh.txt untracked (OVER bytes), and big.txt emptied.
 */
export function makeRepo({ huge = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX));
  const git = (...args) => execFileSync("git", args, { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const cleanup = () => {
    if (path.basename(dir).startsWith(PREFIX) && path.dirname(dir) === os.tmpdir()) fs.rmSync(dir, { recursive: true, force: true });
  };
  try {
    git("init", "-q");
    git("config", "user.email", "case@example.invalid");
    git("config", "user.name", "case");
    git("config", "commit.gpgsign", "false");
    fs.writeFileSync(path.join(dir, "small.txt"), "old\n");
    writeBytes(dir, "shrunk.txt", OVER);
    writeBytes(dir, "gone.txt", OVER);
    if (huge) writeBytes(dir, "big.txt", HUGE);
    git("add", "-A");
    git("commit", "-q", "-m", "base");
    const base = git("rev-parse", "HEAD").trim();
    fs.writeFileSync(path.join(dir, "small.txt"), "new\n");
    fs.writeFileSync(path.join(dir, "shrunk.txt"), "tiny\n");
    fs.unlinkSync(path.join(dir, "gone.txt"));
    fs.writeFileSync(path.join(dir, "added.txt"), "added\n");
    git("add", "added.txt");
    writeBytes(dir, "fresh.txt", OVER);
    if (huge) fs.writeFileSync(path.join(dir, "big.txt"), "");
    return { dir, base, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}

/** One request to the real router over `dir`: { result, code, stderr }; result is null when the child printed no answer. */
export function probe(dir, spec, timeoutMs = 120000) {
  return new Promise((resolve) => {
    const child = spawn(TSX, [PROBE], {
      cwd: ROOT,
      env: { ...process.env, GIT_PROBE_SPEC: JSON.stringify({ repo: dir, warm: "small.txt", ...spec }) },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("close", (code) => {
      clearTimeout(timer);
      const line = out.split("\n").find((l) => l.startsWith("PROBE-RESULT "));
      let result = null;
      try { result = line ? JSON.parse(line.slice("PROBE-RESULT ".length)) : null; } catch { result = null; }
      resolve({ result, code, stderr: err.slice(-600) });
    });
  });
}

/** Why a probe answer cannot be judged, or "" when it can. */
export function unusable(answer) {
  if (!answer.result) return `the router probe printed no answer (exit ${answer.code}): ${answer.stderr.replace(/\s+/g, " ")}`;
  if (answer.result.warmStatus !== 200 || answer.result.warmError) {
    return `the router refused the scratch repository on a small file: ${answer.result.warmStatus} ${answer.result.warmError ?? ""}`;
  }
  return "";
}