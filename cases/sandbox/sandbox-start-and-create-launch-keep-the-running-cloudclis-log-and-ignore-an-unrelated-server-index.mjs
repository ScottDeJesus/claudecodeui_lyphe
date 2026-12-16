// protects: server/modules/cli/sandbox.service.ts, package.json
// writes: none
//
// The sandbox service's launches of `cloudcli start --port 3001` (the start and create verbs; every string literal under server/ that holds
// `cloudcli start`) are run as written in a shell, their log path pointed into scratch, with stand-in pgrep and cloudcli on PATH:
//   A. the real cli.js server runs and the log holds two lines: the two lines are still the log's first;
//   B. only an unrelated node .../server/index.js runs: cloudcli is launched.
// Each literal is also read: none redirects the log with a single >, none names server/index.js. A literal with a ${...} is read, not run.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { makeRig, REPO, SEED } from "../lib/sandbox_rig.mjs";

const LOG = "/tmp/cloudcli-ui.log";
const LITERAL = /'((?:[^'\\\n]|\\.)*cloudcli start(?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*cloudcli start(?:[^"\\\n]|\\.)*)"|`([^`\n]*cloudcli start[^`\n]*)`/g;

function sources(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) sources(full, out);
    else if (/\.ts$/.test(entry.name) && !/\.(test|spec)\.ts$/.test(entry.name)) out.push(full);
  }
  return out;
}

function launches() {
  const found = [];
  for (const file of sources(path.join(REPO, "server"))) {
    const text = fs.readFileSync(file, "utf8");
    for (const m of text.matchAll(LITERAL)) {
      const raw = m[1] ?? m[2] ?? m[3];
      found.push({
        place: path.relative(REPO, file) + ":" + (text.slice(0, m.index).split("\n").length),
        cmd: raw.replace(/\\(['"`\\])/g, "$1"),
      });
    }
  }
  return found;
}

runCase(async () => {
  const sites = launches();
  if (sites.length === 0) return broken("server/modules/cli/sandbox.service.ts holds no string literal that launches `cloudcli start`");
  const wrong = [];
  for (const { place, cmd } of sites) {
    if (/(?<!>)>\s*\/tmp\/cloudcli-ui\.log/.test(cmd)) wrong.push(place + " redirects " + LOG + " with a single > and truncates it");
    if (/server\/index\.js/.test(cmd)) wrong.push(place + " names server/index.js, which the real cloudcli process never holds");
  }
  const rig = makeRig();
  try {
    for (const { place, cmd } of sites.filter((s) => !s.cmd.includes("${"))) {
      const local = cmd.split(LOG).join(rig.log);
      rig.reset();
      await rig.serve("real");
      rig.run(local);
      await rig.settle(false);
      if (!rig.readLog().startsWith(SEED)) wrong.push(place + " wipes the running server's log (" + JSON.stringify(rig.readLog().slice(0, 40)) + ")");

      rig.reset();
      await rig.serve("other");
      rig.run(local);
      await rig.settle(true);
      if (rig.startedCount() < 1) wrong.push(place + " does not launch cloudcli when only an unrelated server/index.js runs");
    }
  } finally {
    rig.cleanup();
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held(sites.length + " launch literal(s) (" + sites.map((s) => s.place).join(", ") + ") keep the running server's log and launch past an unrelated server/index.js");
});
