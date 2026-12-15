// protects: docker/shared/start-cloudcli.sh, package.json
// writes: none
//
// The shell hook the sandbox images source from ~/.bashrc starts CloudCLI only when the real server is not running. A copy of the
// script (its log path pointed into scratch) is sourced in a shell with stand-in pgrep and cloudcli on PATH, over real node processes:
//   A. the package bin's command line (dist-server/server/modules/cli/cli.js start --port 3001) runs, the log holds two lines:
//      cloudcli is not started, no "is starting" banner is printed, the log is byte for byte what it was;
//   B. only an unrelated node .../server/index.js runs: cloudcli is started;
//   C. nothing runs, the log holds two lines: cloudcli is started and the two lines are still the log's first.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { makeRig, REPO, SEED } from "../lib/sandbox_rig.mjs";

const LOG = "/tmp/cloudcli-ui.log";
const WHERE = "docker/shared/start-cloudcli.sh";

runCase(async () => {
  const hook = path.join(REPO, WHERE);
  const text = fs.readFileSync(hook, "utf8");
  if (!text.includes(LOG)) return broken(WHERE + " no longer names " + LOG + ", the file the sandbox logs verb reads");
  const rig = makeRig();
  try {
    const copy = path.join(rig.dir, "start-cloudcli.sh");
    fs.writeFileSync(copy, text.split(LOG).join(rig.log));
    const wrong = [];

    rig.reset();
    await rig.serve("real");
    let ran = rig.run("source " + copy);
    await rig.settle(false);
    if (rig.startedCount() > 0) wrong.push(WHERE + " starts a second cloudcli while the real cli.js server runs");
    if (/is starting/i.test(ran.out)) wrong.push(WHERE + " prints the starting banner while the real cli.js server runs");
    if (rig.readLog() !== SEED) wrong.push(WHERE + " changes the running server's log (" + JSON.stringify(rig.readLog().slice(0, 40)) + ")");

    rig.reset();
    await rig.serve("other");
    ran = rig.run("source " + copy);
    await rig.settle(true);
    if (rig.startedCount() !== 1) wrong.push(WHERE + " does not start cloudcli when only an unrelated server/index.js runs (started " + rig.startedCount() + " times)");

    rig.reset();
    ran = rig.run("source " + copy);
    await rig.settle(true);
    if (rig.startedCount() !== 1) wrong.push(WHERE + " does not start cloudcli when nothing runs (started " + rig.startedCount() + " times)");
    if (!rig.readLog().startsWith(SEED)) wrong.push(WHERE + " truncates the log on a start instead of appending");

    if (wrong.length > 0) return broken(wrong.join("; "));
    return held("the hook starts no second cloudcli and keeps the log while the real server runs, starts it past an unrelated server/index.js, and appends to the log");
  } finally {
    rig.cleanup();
  }
});
