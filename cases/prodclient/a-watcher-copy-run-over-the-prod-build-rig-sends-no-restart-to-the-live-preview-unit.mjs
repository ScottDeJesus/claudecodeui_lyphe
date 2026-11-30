// protects: deploy/prod-client-watch/watch-build.mjs, cases/lib/prod_build_rig.mjs
// writes: none
//
// The build watcher restarts cloudcli-client-prod (sudo -n systemctl restart) after a config build, on a relay save, and at
// its start when systemctl show says the preview started before a file it reads. The suite's prodclient cases run copies of
// that watcher over lib/prod_build_rig.mjs's scratch repo, and those cases write nothing, so a copy run there must never reach
// the live unit: either the rig stands in sudo and systemctl, or the watcher sends a copy's restart nowhere. This case puts
// a canary first on the PATH the rig's watcher inherits: its sudo logs and exits 0, and its systemctl answers `show` from the
// real unit (read only) and logs everything else. A restart, start or stop of the unit reaching the canary would have reached
// the live preview. The canary is what keeps this case itself from restarting anything.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { buildRig, WATCHER } from "../lib/prod_build_rig.mjs";

const RIG = "cases/lib/prod_build_rig.mjs";
const QUIET_MS = 20000;
const UNIT_CALL = /(restart|start|stop)\b.*(^|\s)cloudcli-client-prod(\.service)?(\s|$)/;
const REAL_SYSTEMCTL = ["/usr/bin/systemctl", "/bin/systemctl"].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function canary(root) {
  const bin = path.join(root, ".canary-bin");
  const log = path.join(root, ".canary-calls.log");
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "sudo"), "#!/usr/bin/env bash\necho \"sudo $*\" >> '" + log + "'\nexit 0\n", { mode: 0o755 });
  const showLine = REAL_SYSTEMCTL ? "[ \"$1\" = show ] && exec " + REAL_SYSTEMCTL + " \"$@\"\n" : "";
  fs.writeFileSync(path.join(bin, "systemctl"), "#!/usr/bin/env bash\n" + showLine + "echo \"systemctl $*\" >> '" + log + "'\nexit 0\n", { mode: 0o755 });
  return { bin, log };
}

const unitCalls = (log) => {
  try {
    return fs.readFileSync(log, "utf8").split("\n").filter((line) => UNIT_CALL.test(line));
  } catch {
    return [];
  }
};

runCase(async (t) => {
  const rig = await buildRig(t, { buildSeconds: 1 });
  if (!rig) return broken(WATCHER + " is not in this checkout");
  const { bin, log } = canary(rig.root);
  process.env.PATH = bin + path.delimiter + process.env.PATH;
  rig.start();
  try {
    await rig.waitFor(() => rig.builds().some((b) => b.end) || rig.exit(), 15000);
    if (rig.exit()) return broken(WATCHER + ": the watcher exited " + JSON.stringify(rig.exit()) + " at its start; it printed " + JSON.stringify(rig.lines().slice(-3)));
    if (!rig.builds().some((b) => b.end)) return broken(WATCHER + ": no build ran within 15 s of the watcher's start");
    await sleep(5000);
    const atStart = unitCalls(log);
    rig.save("package.json");
    await rig.waitFor(() => rig.builds().length >= 2 && rig.builds()[1].end, QUIET_MS + 12000);
    await sleep(5000);
    const all = unitCalls(log);
    const later = all.slice(atStart.length);
    const failures = [];
    if (atStart.length) failures.push(WATCHER + " / " + RIG + ": a watcher copy over the rig reached the inherited " + atStart[0] + " at its start, which is the live preview outside this case");
    if (later.length) failures.push(WATCHER + " / " + RIG + ": a watcher copy over the rig reached the inherited " + later[0] + " after a package.json save's build");
    if (failures.length) return broken(failures.join("; "));
    return held("the watcher copy ran " + rig.builds().length + " builds over the rig and no restart, start or stop of cloudcli-client-prod reached the inherited sudo or systemctl");
  } finally {
    rig.kill();
  }
});
