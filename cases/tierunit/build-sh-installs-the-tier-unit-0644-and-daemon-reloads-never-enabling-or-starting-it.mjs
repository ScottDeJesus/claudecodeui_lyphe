// protects: deploy/llama-tier/build.sh, deploy/llama-tier/llama-chat-tier.service
// writes: none
// deploy/llama-tier/build.sh's install_unit run from a scratch copy with sudo, install, systemctl and systemd-analyze stood in for on PATH -> record every command it runs -> it runs sudo install -m 0644 of the repo's llama-chat-tier.service into /etc/systemd/system, then sudo systemctl daemon-reload, and neither it nor any line of build.sh enables, starts or restarts any unit.
// build.sh is copied into a scratch tree whose last line calls install_unit instead of main; sudo, install,
// systemctl and systemd-analyze are stand-ins on PATH that only record their words. Nothing is installed or started.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BUILD_SH = process.env.CASE_BUILD_SH || path.join(REPO, "deploy/llama-tier/build.sh");
const UNIT = path.join(REPO, "deploy/llama-tier/llama-chat-tier.service");
const FORBIDDEN = /\b(enable|start|restart|reenable|try-restart|reload-or-restart|link)\b/;

runCase(async () => {
  const src = fs.readFileSync(BUILD_SH, "utf8");
  if (!/^main "\$@"\s*$/m.test(src)) return broken("build.sh no longer ends with main \"$@\"");
  const code = src.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
  const bad = code.split("\n").find((l) => /systemctl/.test(l) && FORBIDDEN.test(l.replace(/.*systemctl/, "")));
  if (bad) return broken("build.sh says: " + bad.trim());
  if (!fs.existsSync(UNIT)) return broken("no unit at " + UNIT + " for build.sh to install");
  const W = fs.mkdtempSync(path.join(os.tmpdir(), "case-tier-unit-"));
  try {
    const D = path.join(W, "deploy/llama-tier");
    fs.mkdirSync(D, { recursive: true });
    fs.mkdirSync(path.join(W, "bin"));
    fs.writeFileSync(path.join(D, "build.sh"), src.replace(/^main "\$@"\s*$/m, "install_unit"));
    fs.symlinkSync(UNIT, path.join(D, "llama-chat-tier.service"));
    const calls = path.join(W, "calls");
    for (const n of ["sudo", "install", "systemctl", "systemd-analyze"]) {
      fs.writeFileSync(path.join(W, "bin", n), "#!/bin/sh\nprintf '%s' '" + n + "' >> \"$CASE_CALLS\"\nfor a in \"$@\"; do printf '\\t%s' \"$a\" >> \"$CASE_CALLS\"; done\necho >> \"$CASE_CALLS\"\nexit 0\n", { mode: 0o755 });
    }
    const r = spawnSync("bash", [path.join(D, "build.sh")], { encoding: "utf8", timeout: 60000,
      env: { ...process.env, PATH: path.join(W, "bin") + ":" + process.env.PATH, CASE_CALLS: calls, HOME: W } });
    if (r.status !== 0) return broken("install_unit exited " + r.status + ": " + String(r.stderr || "").trim().split("\n").pop());
    const lines = fs.existsSync(calls) ? fs.readFileSync(calls, "utf8").split("\n").filter(Boolean).map((l) => l.split("\t")) : [];
    const sudo = lines.filter((w) => w[0] === "sudo").map((w) => { const a = w.slice(1); while (a[0] && a[0].startsWith("-")) a.shift(); return a; });
    const started = lines.find((w) => w.includes("systemctl") || w[0] === "systemctl" ? FORBIDDEN.test(w.slice(w.indexOf("systemctl") + 1).join(" ")) : false);
    if (started) return broken("install_unit ran: " + started.join(" "));
    const inst = sudo.findIndex((a) => a[0] === "install" && (a.join(" ").match(/(^| )(-m ?0?644|--mode=0?644)( |$)/))
      && a.slice(1, -1).some((x) => { try { return fs.realpathSync(path.resolve(D, x)) === fs.realpathSync(UNIT); } catch { return false; } })
      && /^\/etc\/systemd\/system(\/llama-chat-tier\.service)?\/?$/.test(a[a.length - 1]));
    if (inst < 0) return broken("no sudo install -m 0644 of the repo's unit into /etc/systemd/system; recorded: " + (lines.map((w) => w.join(" ")).join(" | ") || "nothing"));
    const reload = sudo.findIndex((a) => a[0] === "systemctl" && a.includes("daemon-reload"));
    if (reload < inst) return broken("no sudo systemctl daemon-reload after the install");
    return held("install_unit: sudo install -m 0644 into /etc/systemd/system, then daemon-reload; nothing enabled or started");
  } finally {
    fs.rmSync(W, { recursive: true, force: true });
  }
});