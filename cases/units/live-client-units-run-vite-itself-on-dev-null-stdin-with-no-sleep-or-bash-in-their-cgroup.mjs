// protects: deploy/systemd/cloudcli-client-dev.service, deploy/systemd/cloudcli-client-prod.service
// writes: none
//
// The live cloudcli-client-dev.service and cloudcli-client-prod.service → systemctl show is read for each and its
// cgroup and main process are read from /proc, once the main process is at least 15 s old → each is active, its
// ExecStart is node_modules/.bin/vite itself with no sleep infinity or shell, its main process runs
// node_modules/vite's bin with stdin on /dev/null, and no sleep, bash or sh process stands in its cgroup

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const UNITS = ["cloudcli-client-dev.service", "cloudcli-client-prod.service"];
const VITE_BINS = [path.join(REPO, "node_modules/.bin/vite"), path.join(REPO, "node_modules/vite/bin/vite.js")];
const STRAYS = new Set(["sleep", "bash", "sh"]);
const OLDEST_START_S = 15;

const show = (unit) => {
  const r = spawnSync("systemctl", ["show", unit, "-p", "ActiveState", "-p", "ExecStart", "-p", "MainPID", "-p", "ControlGroup"], { encoding: "utf8", timeout: 15000 });
  if (r.status !== 0) return null;
  const props = {};
  for (const line of r.stdout.split("\n")) {
    const at = line.indexOf("=");
    if (at > 0) props[line.slice(0, at)] = line.slice(at + 1);
  }
  return props;
};

// Seconds since the process started: /proc/<pid>/stat's starttime (clock ticks of 1/100 s) against /proc/uptime.
const ageSeconds = (pid) => {
  const stat = fs.readFileSync("/proc/" + pid + "/stat", "utf8");
  const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
  return Number(fs.readFileSync("/proc/uptime", "utf8").split(" ")[0]) - Number(fields[19]) / 100;
};

const comm = (pid) => { try { return fs.readFileSync("/proc/" + pid + "/comm", "utf8").trim(); } catch { return ""; } };

runCase(async () => {
  const seen = [];
  for (const unit of UNITS) {
    const p = show(unit);
    if (!p || p.ExecStart === undefined) return cannotRun("systemctl show " + unit + " did not answer");
    if (/sleep infinity|\/bin\/bash|\/bin\/sh /.test(p.ExecStart)) return broken(unit + " starts " + p.ExecStart.slice(0, 200));
    if (!p.ExecStart.includes("path=" + VITE_BINS[0] + " ;")) return broken(unit + "'s ExecStart is " + p.ExecStart.slice(0, 200) + ", not node_modules/.bin/vite");
    if (p.ActiveState !== "active") return broken(unit + " is " + p.ActiveState);
    const pid = Number(p.MainPID);
    if (!(pid > 1)) return broken(unit + " has no main process (MainPID=" + p.MainPID + ")");
    const age = ageSeconds(pid);
    if (age < OLDEST_START_S) {
      await new Promise((done) => setTimeout(done, (OLDEST_START_S - age) * 1000 + 500));
      const again = show(unit);
      if (!again || Number(again.MainPID) !== pid) return broken(unit + "'s main process " + pid + " did not live " + OLDEST_START_S + " s (now MainPID=" + again?.MainPID + ", " + again?.ActiveState + ")");
    }
    const argv = fs.readFileSync("/proc/" + pid + "/cmdline", "utf8").split("\0").filter(Boolean);
    if (!argv.some((arg) => VITE_BINS.includes(arg))) return broken(unit + "'s main process runs " + argv.join(" ").slice(0, 160));
    const stdin = fs.readlinkSync("/proc/" + pid + "/fd/0");
    if (stdin !== "/dev/null") return broken(unit + "'s Vite reads stdin from " + stdin + ", not /dev/null");
    const procs = fs.readFileSync("/sys/fs/cgroup" + p.ControlGroup + "/cgroup.procs", "utf8").split("\n").filter(Boolean);
    const strays = procs.filter((other) => STRAYS.has(comm(other)));
    if (strays.length) return broken(unit + "'s cgroup holds " + strays.map((other) => other + " " + comm(other)).join(", "));
    seen.push(unit + " pid " + pid + " up " + Math.round(ageSeconds(pid)) + " s, " + procs.length + " process(es)");
  }
  return held("both units run Vite itself on /dev/null stdin with nothing beside it: " + seen.join("; "));
});
