// protects: docker/shared/start-cloudcli.sh, server/modules/cli/sandbox.service.ts, docker/README.md, docker/shared/install-cloudcli.sh
// writes: none
//
// cloudcli is installed with npm install -g, so the sandbox runs it through the bin symlink and the running server's command line is
// `node <bin dir>/cloudcli start --port 3001`, read here from /proc of a real process started that way. Against that server:
//   the hook (a scratch copy of start-cloudcli.sh) starts no cloudcli, prints no banner and leaves the seeded log;
//   every launch literal under server/ holding `cloudcli start` (the start and create verbs) starts none and leaves the seeded log;
//   every pkill/pgrep pattern in docker/README.md matches that command line.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { makeRig, REPO, SEED } from "../lib/sandbox_rig.mjs";

const LOG = "/tmp/cloudcli-ui.log";
const HOOK = "docker/shared/start-cloudcli.sh";
const README = "docker/README.md";
const LITERAL = /'((?:[^'\\\n]|\\.)*cloudcli start(?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*cloudcli start(?:[^"\\\n]|\\.)*)"/g;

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
      found.push({
        place: path.relative(REPO, file) + ":" + text.slice(0, m.index).split("\n").length,
        cmd: (m[1] ?? m[2]).replace(/\\(['"\\])/g, "$1"),
      });
    }
  }
  return found;
}

function patternOf(line) {
  const at = line.search(/\b(?:pkill|pgrep)\b/);
  if (at < 0) return null;
  const rest = line.slice(at).replace(/^(?:pkill|pgrep)\s+/, "").replace(/\\(["'])/g, "$1");
  const word = (rest.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).find((t) => !t.startsWith("-"));
  return word ? word.replace(/^["']|["']$/g, "") : null;
}

runCase(async () => {
  const rig = makeRig();
  const wrong = [];
  try {
    const hookText = fs.readFileSync(path.join(REPO, HOOK), "utf8");
    const copy = path.join(rig.dir, "start-cloudcli.sh");
    fs.writeFileSync(copy, hookText.split(LOG).join(rig.log));

    rig.reset();
    const cmdline = await rig.serveLinked();
    const ran = rig.run("source " + copy);
    await rig.settle(false);
    if (rig.startedCount() > 0) wrong.push(HOOK + " starts a second cloudcli while the server runs as " + JSON.stringify(cmdline));
    if (/is starting/i.test(ran.out)) wrong.push(HOOK + " prints the starting banner while the server runs as " + JSON.stringify(cmdline));
    if (rig.readLog() !== SEED) wrong.push(HOOK + " changes the running server's log");

    for (const { place, cmd } of launches()) {
      rig.reset();
      await rig.serveLinked();
      rig.run(cmd.split(LOG).join(rig.log));
      await rig.settle(false);
      if (rig.startedCount() > 0) wrong.push(place + " launches a second cloudcli while the server runs as " + JSON.stringify(cmdline));
      if (!rig.readLog().startsWith(SEED)) wrong.push(place + " wipes the running server's log");
    }

    fs.readFileSync(path.join(REPO, README), "utf8").split("\n").forEach((line, i) => {
      const pattern = patternOf(line);
      if (pattern === null) return;
      let re;
      try { re = new RegExp(pattern); } catch { return; }
      if (!re.test(cmdline)) wrong.push(README + ":" + (i + 1) + " pattern " + JSON.stringify(pattern) + " does not match the running server's command line " + JSON.stringify(cmdline));
    });
  } finally {
    rig.cleanup();
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the hook, every launch literal and the README's stop pattern see a cloudcli started through the installed bin symlink");
});
