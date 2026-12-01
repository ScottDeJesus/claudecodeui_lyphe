// protects: scripts/apps-probe-env.sh, .verify/account-chat-launch.sh, .verify/whole-account-switch.sh, .verify/chat-busy-ledger.sh
// writes: none
//
// The probe server every .verify shell probe boots through scripts/apps-probe-env.sh is handed DATABASE_PATH naming a
// per-port copy of ~/.cloudcli/auth.db, never the live board database (card c-1432's checklist was rewritten on
// 2026-11-30 by such a server's card-dispatch talking to a throwaway dispatcher). The copy holds the live jwt_secret and
// first user, so mint_token's token still signs in, and stop_probe_server deletes it with its -wal and -shm.
//
// No real server starts: the repo is mirrored into a scratch root by symlinks (scripts/apps-probe-env.sh is the LIVE
// file through its link, so APPS_REPO_ROOT is the scratch root), whose node_modules/.bin/tsx is a stand-in that records
// the DATABASE_PATH it was handed and serves /api/auth/status with python's http.server on the case's own free port.
// The live auth.db is only read. The three .verify probes the diagnosis names are read from disk: each boots through
// boot_probe_server and sets neither DATABASE_PATH nor names the live file itself, so the shared boot's verdict is theirs.

import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

import { broken, held, runCase, CannotRun } from "../lib/case.mjs";

const REPO = "/home/lyphe/.claude/claudecodeui_lyphe";
const ENV_SCRIPT = process.env.PROBEKIT_ENV_SCRIPT || path.join(REPO, "scripts", "apps-probe-env.sh");
const LIVE_DB = path.join(os.homedir(), ".cloudcli", "auth.db");
const PROBES = [".verify/account-chat-launch.sh", ".verify/whole-account-switch.sh", ".verify/chat-busy-ledger.sh"];
const SIDES = ["", "-wal", "-shm"];
const STAND_IN = [
  "#!/bin/bash",
  "{",
  "  printf 'DATABASE_PATH=%s\\n' \"${DATABASE_PATH-<unset>}\"",
  "  if [ -n \"${DATABASE_PATH-}\" ] && [ -f \"${DATABASE_PATH}\" ]; then echo exists=yes; else echo exists=no; fi",
  "} > \"$PROBEKIT_RECORD\"",
  "exec python3 -m http.server \"$SERVER_PORT\" --bind 127.0.0.1 --directory \"$PROBEKIT_STATUS_DIR\"",
].join("\n") + "\n";

const oneLine = (s) => String(s).replace(/\s+/g, " ").trim().slice(-300);

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

/** The repo, by symlinks, under root — with node_modules/.bin/tsx the stand-in and scripts/apps-probe-env.sh the file under test. */
function mirror(root) {
  for (const entry of fs.readdirSync(REPO)) {
    if (entry !== "scripts" && entry !== "node_modules") fs.symlinkSync(path.join(REPO, entry), path.join(root, entry));
  }
  fs.mkdirSync(path.join(root, "scripts"));
  for (const entry of fs.readdirSync(path.join(REPO, "scripts"))) {
    if (entry !== "apps-probe-env.sh") fs.symlinkSync(path.join(REPO, "scripts", entry), path.join(root, "scripts", entry));
  }
  fs.symlinkSync(ENV_SCRIPT, path.join(root, "scripts", "apps-probe-env.sh"));
  const modules = path.join(root, "node_modules");
  fs.mkdirSync(path.join(modules, ".bin"), { recursive: true });
  for (const entry of fs.readdirSync(path.join(REPO, "node_modules"))) {
    if (entry !== ".bin") fs.symlinkSync(path.join(REPO, "node_modules", entry), path.join(modules, entry));
  }
  for (const entry of fs.readdirSync(path.join(REPO, "node_modules", ".bin"))) {
    if (entry !== "tsx") fs.symlinkSync(path.join(REPO, "node_modules", ".bin", entry), path.join(modules, ".bin", entry));
  }
  fs.writeFileSync(path.join(modules, ".bin", "tsx"), STAND_IN, { mode: 0o755 });
}

/** Source the env script from the scratch root and run one of its functions; rc is what that function returned. */
function sh(root, env, call) {
  const ran = spawnSync("bash", ["-c", ". \"$1/scripts/apps-probe-env.sh\" || exit 3\n" + call + "\necho \"rc=$?\"", "probekit", root], {
    env, encoding: "utf8", timeout: 150000, stdio: ["ignore", "pipe", "pipe"],
  });
  return { rc: (String(ran.stdout || "").match(/rc=(\d+)/) || [])[1], out: String(ran.stdout || "") + String(ran.stderr || "") };
}

function sameFile(a, b) {
  try {
    const x = fs.statSync(a);
    const y = fs.statSync(b);
    return x.dev === y.dev && x.ino === y.ino;
  } catch {
    return false;
  }
}

function identity(Database, file) {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const secret = db.prepare("select value from app_config where key = 'jwt_secret'").get()?.value ?? null;
    const user = db.prepare("select id, username from users order by id limit 1").get() ?? null;
    return { secret, user };
  } finally {
    db.close();
  }
}

runCase(async () => {
  if (!fs.existsSync(LIVE_DB)) throw new CannotRun("there is no live auth database at " + LIVE_DB + " to compare a copy against");
  const { default: Database } = await import("better-sqlite3");
  const live = identity(Database, LIVE_DB);
  if (!live.secret || !live.user) throw new CannotRun("the live auth database holds no jwt_secret or no user");

  const wrong = [];
  for (const rel of PROBES) {
    let text;
    try {
      text = fs.readFileSync(path.join(REPO, rel), "utf8");
    } catch (error) {
      wrong.push(rel + " cannot be read (" + error.code + ")");
      continue;
    }
    if (!/scripts\/apps-probe-env\.sh/.test(text)) wrong.push(rel + " no longer sources scripts/apps-probe-env.sh");
    if (!/\bboot_probe_server\b/.test(text)) wrong.push(rel + " boots no server through boot_probe_server");
    if (/\bDATABASE_PATH=/.test(text)) wrong.push(rel + " sets DATABASE_PATH itself, over the shared boot's copy");
    if (/\.cloudcli\/auth\.db/.test(text)) wrong.push(rel + " names the live ~/.cloudcli/auth.db itself");
  }

  const port = await freePort();
  if (port === 7893 || port === 3011) throw new CannotRun("the free port handed out was " + port + ", a fixed caller's");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "probekit-root-"));
  const statusDir = fs.mkdtempSync(path.join(os.tmpdir(), "probekit-status-"));
  const record = path.join(statusDir, "record.txt");
  const env = { ...process.env, PROBE_PORT: String(port), PROBEKIT_RECORD: record, PROBEKIT_STATUS_DIR: statusDir };
  delete env.DATABASE_PATH;
  let copy = null;
  try {
    mirror(root);
    fs.mkdirSync(path.join(statusDir, "api", "auth"), { recursive: true });
    fs.writeFileSync(path.join(statusDir, "api", "auth", "status"), "{\"ok\":true}\n");
    sh(root, env, "stop_probe_server");
    const boot = sh(root, env, "boot_probe_server");
    const seen = fs.existsSync(record) ? fs.readFileSync(record, "utf8") : "";
    if (boot.rc !== "0" || !seen) {
      wrong.push("scripts/apps-probe-env.sh: boot_probe_server did not start the stand-in server on :" + port + " (rc " + boot.rc + ") — " + oneLine(boot.out));
    } else {
      const named = (seen.match(/^DATABASE_PATH=(.*)$/m) || [])[1] ?? "<unset>";
      if (named === "<unset>" || path.resolve(named) === LIVE_DB || sameFile(named, LIVE_DB)) {
        wrong.push("scripts/apps-probe-env.sh: boot_probe_server hands its server DATABASE_PATH=" + named
          + (named === "<unset>" ? " (so the server opens the live ~/.cloudcli/auth.db)" : ", the live board database"));
        for (const rel of PROBES) wrong.push(rel + " boots through that boot_probe_server, so its probe server reads and writes the live boards, cards and checklists");
      } else {
        copy = named;
        if (!/^exists=yes$/m.test(seen)) {
          wrong.push("scripts/apps-probe-env.sh: the copy " + named + " did not exist when the server started");
        } else {
          try {
            const got = identity(Database, named);
            if (got.secret !== live.secret) wrong.push("scripts/apps-probe-env.sh: the copy " + named + " holds another jwt_secret, so mint_token's token is refused");
            if (got.user?.id !== live.user.id || got.user?.username !== live.user.username) {
              wrong.push("scripts/apps-probe-env.sh: the copy " + named + "'s first user is not the live one mint_token signs as");
            }
          } catch (error) {
            wrong.push("scripts/apps-probe-env.sh: the copy " + named + " cannot be read as the auth database — " + oneLine(error.message));
          }
        }
      }
    }
    sh(root, env, "stop_probe_server");
    if (copy) {
      for (const side of SIDES) if (fs.existsSync(copy + side)) wrong.push("scripts/apps-probe-env.sh: stop_probe_server left " + copy + side + " behind");
    }
  } finally {
    sh(root, env, "stop_probe_server");
    if (copy && copy.startsWith("/tmp/") && copy.includes(String(port)) && !sameFile(copy, LIVE_DB)) {
      for (const side of SIDES) fs.rmSync(copy + side, { force: true });
    }
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(statusDir, { recursive: true, force: true });
  }

  if (wrong.length) return broken(wrong.join("; "));
  return held("boot_probe_server on :" + port + " handed its server the copy " + copy + " (the live jwt_secret and first user), stop_probe_server removed it with its -wal and -shm, and "
    + PROBES.join(", ") + " boot through it naming no database of their own");
});
