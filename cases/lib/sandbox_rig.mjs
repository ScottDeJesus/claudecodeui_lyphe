// sandbox_rig.mjs — a scratch folder for the sandbox-launch cases: stand-in pgrep and cloudcli on PATH, a seeded log,
// and real node processes whose command lines are the shapes a sandbox holds (the package bin; an unrelated server/index.js).
// The stand-in pgrep is the real one, narrowed to processes whose command line holds the scratch folder, so nothing the box
// itself runs is ever seen. Nothing outside the scratch folder is written.

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const REPO = "/home/lyphe/.claude/claudecodeui_lyphe";
export const SEED = "seed line one\nseed line two\n";
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const realBin = () => JSON.parse(fs.readFileSync(path.join(REPO, "package.json"), "utf8")).bin.cloudcli;

const PGREP = `#!/bin/bash
for pid in $(/usr/bin/pgrep "$@"); do
  [ "$pid" = "$$" ] && continue
  [ "$(cat /proc/$pid/comm 2>/dev/null)" = bash ] && continue
  if tr '\\0' ' ' < /proc/$pid/cmdline 2>/dev/null | grep -qF "$RIG_DIR"; then exit 0; fi
done
exit 1
`;
const CLOUDCLI = `#!/bin/bash
echo "$*" >> "$RIG_DIR/started"
echo "fake cloudcli output"
`;

export function makeRig() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sbx-rig-"));
  const bin = path.join(dir, "bin");
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "pgrep"), PGREP, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, "cloudcli"), CLOUDCLI, { mode: 0o755 });
  const kids = [];
  const rig = {
    dir,
    log: path.join(dir, "ui.log"),
    started: path.join(dir, "started"),
    reset() {
      rig.stop();
      fs.rmSync(rig.started, { force: true });
      fs.writeFileSync(rig.log, SEED);
    },
    // The server as an npm global install runs it: a bin symlink to the package bin, so its command line holds the symlink's path.
    async serveLinked() {
      const pkg = path.join(dir, "linked/lib/node_modules/@cloudcli-ai/cloudcli", realBin());
      const link = path.join(dir, "linked/bin/cloudcli");
      fs.mkdirSync(path.dirname(pkg), { recursive: true });
      fs.mkdirSync(path.dirname(link), { recursive: true });
      fs.writeFileSync(pkg, "#!/usr/bin/env node\nsetTimeout(() => {}, 120000);\n", { mode: 0o755 });
      fs.rmSync(link, { force: true });
      fs.symlinkSync(path.relative(path.dirname(link), pkg), link);
      const env = { ...process.env, PATH: path.dirname(process.execPath) + ":" + process.env.PATH };
      const kid = spawn(link, ["start", "--port", "3001"], { stdio: "ignore", env });
      await new Promise((resolve, reject) => { kid.once("spawn", resolve); kid.once("error", reject); });
      kids.push(kid);
      await sleep(250);
      return fs.readFileSync("/proc/" + kid.pid + "/cmdline", "utf8").split("\0").join(" ").trim();
    },
    async serve(kind) {
      const real = kind === "real";
      const file = real
        ? path.join(dir, "real/usr/lib/node_modules/@cloudcli-ai/cloudcli", realBin())
        : path.join(dir, "other/srv/app/server/index.js");
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, "setTimeout(() => {}, 120000);\n");
      const kid = spawn(process.execPath, [file, ...(real ? ["start", "--port", "3001"] : [])], { stdio: "ignore" });
      await new Promise((resolve, reject) => { kid.once("spawn", resolve); kid.once("error", reject); });
      kids.push(kid);
      await sleep(150);
    },
    run(cmd) {
      const done = spawnSync("bash", ["-c", cmd], {
        env: { PATH: bin + ":" + process.env.PATH, HOME: dir, RIG_DIR: dir },
        encoding: "utf8",
        timeout: 15000,
      });
      return { out: done.stdout ?? "", err: done.stderr ?? "", code: done.status };
    },
    startedCount() {
      return fs.existsSync(rig.started) ? fs.readFileSync(rig.started, "utf8").split("\n").filter(Boolean).length : 0;
    },
    // Wait for a start that is expected; a start that must not happen gets a fixed quiet look instead.
    async settle(expectStart) {
      if (!expectStart) { await sleep(500); return; }
      for (let i = 0; i < 60 && rig.startedCount() === 0; i++) await sleep(50);
      await sleep(100);
    },
    readLog() { return fs.existsSync(rig.log) ? fs.readFileSync(rig.log, "utf8") : ""; },
    stop() {
      for (const kid of kids.splice(0)) if (Number.isInteger(kid.pid) && kid.pid > 1) kid.kill();
    },
    cleanup() {
      rig.stop();
      if (dir.startsWith(path.join(os.tmpdir(), "sbx-rig-"))) fs.rmSync(dir, { recursive: true, force: true });
    },
  };
  return rig;
}
