// protects: deploy/systemd/cloudcli-client-dev.service, deploy/systemd/cloudcli-client-prod.service, deploy/systemd/install.sh
// writes: none
//
// The two client unit templates deploy/systemd/cloudcli-client-dev.service and cloudcli-client-prod.service and the
// box's /etc/systemd/system copies → each template is read and rendered as deploy/systemd/install.sh renders it
// (__REPO__, __HOME__, __USER__) → each holds one ExecStart, __REPO__/node_modules/.bin/vite with --host 0.0.0.0
// --port 5183 --strictPort (dev) or preview --host 0.0.0.0 --port 5184 --strictPort --outDir .prod-client/current
// (prod), no /bin/bash -c, sleep infinity or stdin-EOF comment, and the installed file is byte for byte that render

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const UNITS = [
  ["cloudcli-client-dev.service", "--host 0.0.0.0 --port 5183 --strictPort"],
  ["cloudcli-client-prod.service", "preview --host 0.0.0.0 --port 5184 --strictPort --outDir .prod-client/current"],
];

const firstDifference = (rendered, installed) => {
  const a = rendered.split("\n");
  const b = installed.split("\n");
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) return "line " + (i + 1) + ": installed " + JSON.stringify((b[i] ?? "<none>").slice(0, 90)) + ", render " + JSON.stringify((a[i] ?? "<none>").slice(0, 90));
  }
  return "no line differs";
};

runCase(async () => {
  for (const [unit, args] of UNITS) {
    const file = path.join(REPO, "deploy/systemd", unit);
    if (!fs.existsSync(file)) return broken("deploy/systemd/" + unit + " is missing: the unit has no template install.sh can render");
    const template = fs.readFileSync(file, "utf8");
    const starts = template.split("\n").filter((line) => /^ExecStart=/.test(line));
    const want = "ExecStart=__REPO__/node_modules/.bin/vite " + args;
    if (starts.length !== 1 || starts[0] !== want) return broken(unit + "'s template starts " + JSON.stringify(starts).slice(0, 220) + ", not " + want);
    const wrapper = /sleep infinity|\/bin\/bash -c|stdin EOF/.exec(template);
    if (wrapper) return broken(unit + "'s template still holds " + JSON.stringify(wrapper[0]));
    const rendered = template.replaceAll("__REPO__", REPO).replaceAll("__HOME__", os.homedir()).replaceAll("__USER__", os.userInfo().username);
    let installed;
    try { installed = fs.readFileSync(path.join("/etc/systemd/system", unit), "utf8"); } catch { return broken("/etc/systemd/system/" + unit + " is not installed"); }
    if (installed !== rendered) return broken("/etc/systemd/system/" + unit + " is not install.sh's render of its template (" + firstDifference(rendered, installed) + ")");
  }
  return held("both templates start node_modules/.bin/vite plainly, and /etc/systemd/system holds their renders byte for byte");
});
