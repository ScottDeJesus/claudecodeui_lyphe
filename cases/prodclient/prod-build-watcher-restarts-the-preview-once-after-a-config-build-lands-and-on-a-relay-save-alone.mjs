// protects: deploy/prod-client-watch/watch-build.mjs, scripts/prod-client-build.sh
// writes: none
//
// cloudcli-client-prod is a `vite preview` that reads vite.config.js, vite-plugins/, shared/networkHosts.js and the Gemini
// budget relay (server/shared/gemini-budget-relay.ts) only at its start (INV-11833), so the build watcher restarts it:
// once, after a build whose burst touched one of the first three has landed, and once on a relay save alone, which starts
// no build. A save to src/ alone builds and restarts nothing. Over a scratch repo (lib/prod_build_rig.mjs) whose
// scripts/prod-client-build.sh answers every listing flag with this checkout's real script and stands in for the build
// itself; sudo and systemctl are stand-ins on PATH that log their calls, and the box's sudo journal is read
// for a restart called from the scratch repo, which would mean the watcher went around them (a restart of the live
// unit by anyone else is not this case's to judge). Every failing place is named at the head of its reason.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { buildRig, WATCHER } from "../lib/prod_build_rig.mjs";

const REPO = path.resolve(new URL("../..", import.meta.url).pathname);
const BUILD = "scripts/prod-client-build.sh";
const REAL_COPY = "scripts/prod-client-build.real.sh";
const RELAY = "server/shared/gemini-budget-relay.ts";
const UNIT = "cloudcli-client-prod";
const UNIT_WORD = /(^|\s)cloudcli-client-prod(\.service)?(\s|$)/;
const QUIET_MS = 20000;
const WINDOW_MS = QUIET_MS + 12000;
const AFTER_MS = 4000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Listing flags go to the real script (it answers them before its lock); a build is a logged one-second sleep.
const STAND_IN = [
  "#!/usr/bin/env bash",
  "cd \"$(dirname \"$0\")/..\" || exit 1",
  "build=0; [ $# -eq 0 ] && build=1",
  "for a in \"$@\"; do case \"$a\" in --wait-lock|--force) build=1 ;; esac; done",
  "[ \"$build\" = 1 ] || exec bash " + REAL_COPY + " \"$@\"",
  "mkdir -p .prod-client",
  "echo \"start $(date +%s%3N)\" >> .prod-client/builds.log",
  "sleep \"$(cat build-seconds)\"",
  "n=$(grep -c '^start' .prod-client/builds.log)",
  "echo \"end $(date +%s%3N)\" >> .prod-client/builds.log",
  "echo \"prod client built: stand-in-$n\"",
  "",
].join("\n");

const FILES = {
  "public/robots.txt": "User-agent: *\n",
  "shared/networkHosts.js": "export const HOSTS = [];\n",
  "vite.config.js": "export default {};\n",
  "vite-plugins/stylechain.js": "export const stylechain = () => [];\n",
  "tsconfig.json": "{}\n",
  ".env": "VITE_X=1\n",
  "package-lock.json": "{}\n",
  [RELAY]: "export {};\n",
};

/** The box's sudo journal lines since a moment that restart the preview from the scratch repo: a call around the stand-ins. */
function sudoCallsFrom(root, sinceSec) {
  const journalctl = ["/usr/bin/journalctl", "/bin/journalctl"].find((p) => fs.existsSync(p));
  if (!journalctl) return [];
  let text = "";
  try {
    text = execFileSync(journalctl, ["-t", "sudo", "--since", "@" + sinceSec, "-o", "cat", "--no-pager"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return [];
  }
  return text.split("\n").filter((line) => line.includes("PWD=" + root + " ") && UNIT_WORD.test(" " + line.replace(/^.*COMMAND=/, "")));
}

function stubTools(root) {
  const bin = path.join(root, ".stub-bin");
  const log = path.join(root, ".stub-calls.log");
  fs.mkdirSync(bin);
  for (const name of ["sudo", "systemctl"]) {
    fs.writeFileSync(path.join(bin, name), "#!/usr/bin/env bash\necho \"$(date +%s%3N) " + name + " $*\" >> '" + log + "'\nexit 0\n", { mode: 0o755 });
  }
  return { bin, log };
}

/** The stood-in calls since a moment that restart the preview unit (not its build watcher). */
function restarts(log, since) {
  let text = "";
  try {
    text = fs.readFileSync(log, "utf8");
  } catch {
    return [];
  }
  return text.split("\n").filter(Boolean).map((line) => {
    const space = line.indexOf(" ");
    return { at: Number(line.slice(0, space)), call: line.slice(space + 1) };
  }).filter((c) => c.at >= since && /restart/.test(c.call) && UNIT_WORD.test(c.call));
}

runCase(async (t) => {
  const rig = await buildRig(t, { buildSeconds: 1 });
  if (!rig) return broken(WATCHER + " is not in this checkout");
  const root = rig.root;
  fs.copyFileSync(path.join(REPO, BUILD), path.join(root, REAL_COPY));
  fs.writeFileSync(path.join(root, BUILD), STAND_IN, { mode: 0o755 });
  for (const [file, body] of Object.entries(FILES)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), body);
  }
  const failures = [];
  const inputs = execFileSync("bash", [path.join(root, REAL_COPY), "--inputs"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  for (const need of ["src", "shared", "vite.config.js", "vite-plugins"]) {
    if (!inputs.includes(need)) failures.push(BUILD + ": --inputs no longer lists " + need + ", so a save to it starts no build");
  }
  const relayInput = inputs.find((n) => n === RELAY || RELAY.startsWith(n.replace(/\/$/, "") + "/"));
  if (relayInput) failures.push(BUILD + ": --inputs lists " + relayInput + ", so a relay save starts a bundle build it does not need");

  const { bin, log } = stubTools(root);
  process.env.PATH = bin + path.delimiter + process.env.PATH;
  const caseStartSec = Math.floor(Date.now() / 1000) - 1;
  rig.start();
  const seen = [];
  try {
    await rig.waitFor(() => rig.builds().some((b) => b.end) || rig.exit(), 15000);
    if (rig.exit()) return broken(WATCHER + ": the watcher exited " + JSON.stringify(rig.exit()) + " at its start; it printed " + JSON.stringify(rig.lines().slice(-3)));
    if (!rig.builds().some((b) => b.end)) return broken(WATCHER + ": no build ran within 15 s of the watcher's start; it printed " + JSON.stringify(rig.lines().slice(-3)));
    await sleep(1500);
    const steps = [
      { file: "src/deep/a.ts", build: true, restart: false },
      { file: "vite.config.js", build: true, restart: true },
      { file: RELAY, build: false, restart: true },
      { file: "vite-plugins/stylechain.js", build: true, restart: true },
      { file: "shared/networkHosts.js", build: true, restart: true },
    ];
    for (const step of steps) {
      const before = rig.builds().length;
      const savedAt = rig.save(step.file);
      const landed = () => rig.builds().length > before && rig.builds()[before].end;
      await rig.waitFor(() => rig.exit() || ((!step.build || landed()) && (!step.restart || restarts(log, savedAt).length > 0)), WINDOW_MS);
      await sleep(AFTER_MS);
      if (rig.exit()) {
        failures.push(WATCHER + ": the watcher exited " + JSON.stringify(rig.exit()) + " after a save to " + step.file + "; it printed " + JSON.stringify(rig.lines().slice(-3)));
        break;
      }
      const builds = rig.builds().slice(before);
      const calls = restarts(log, savedAt);
      const where = WATCHER + ": a save to " + step.file;
      if (step.build && !builds.some((b) => b.end)) failures.push(where + " started no build that landed within " + WINDOW_MS / 1000 + " s");
      if (!step.build && builds.length) failures.push(where + " started " + builds.length + " build(s), though it is no bundle input");
      if (!step.restart && calls.length) failures.push(where + " alone restarted " + UNIT + " (" + calls[0].call + ")");
      if (step.restart && calls.length === 0) failures.push(where + " left " + UNIT + " unrestarted " + (WINDOW_MS + AFTER_MS) / 1000 + " s later" + (builds.some((b) => b.end) ? ", after its build landed" : ""));
      if (step.restart && calls.length > 1) failures.push(where + " restarted " + UNIT + " " + calls.length + " times, not once");
      if (step.restart && step.build && calls.length && builds[0]?.end && calls[0].at < builds[0].end) failures.push(where + " restarted " + UNIT + " " + (builds[0].end - calls[0].at) + " ms before its build landed");
      seen.push(step.file + ": " + builds.length + " build, " + calls.length + " restart" + (calls.length && builds[0]?.end ? " " + (calls[0].at - builds[0].end) + " ms after it landed" : ""));
    }
    const bypass = sudoCallsFrom(root, caseStartSec);
    if (bypass.length) failures.push(WATCHER + ": the watcher restarted the real " + UNIT + " through sudo from the scratch repo, around the PATH stand-ins (" + bypass[0].trim() + ")");
    if (failures.length) return broken(failures.join("; "));
    return held(seen.join("; "));
  } finally {
    rig.kill();
  }
});
