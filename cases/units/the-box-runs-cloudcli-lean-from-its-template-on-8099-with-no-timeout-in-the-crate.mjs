// protects: deploy/systemd/cloudcli-lean.service, deploy/systemd/install.sh, rust/lean-context/src/main.rs, rust/lean-context/src/proxy.rs
// writes: none
//
// The box as built → deploy/systemd/cloudcli-lean.service is read and rendered as deploy/systemd/install.sh renders it
// (__REPO__, __HOME__, __USER__) → it holds one ExecStart, <repo>/rust/target/release/lean-context serve --listen
// 127.0.0.1:8099 --store-dir <home>/.cloudcli/lean, User=<the app's user>, Restart=always and WantedBy=multi-user.target;
// /etc/systemd/system holds that render byte for byte; systemctl says enabled and active; 127.0.0.1:8099/health answers
// 200 {"ok":true,"version":"<rust/lean-context/Cargo.toml's version>"}; and no file of rust/lean-context/src, comments
// left out, sets a timeout (.timeout(, connect_timeout(, read_timeout(, TimeoutLayer) or a timer (tokio::time::timeout,
// sleep or interval): the operator ruled no time limits on Qwen, and nothing here polls.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const UNIT = "cloudcli-lean.service";
const HEALTH_MS = 5000;
const TIMED = /\.timeout\s*\(|\bconnect_timeout\s*\(|\bread_timeout\s*\(|\bTimeoutLayer\b|tokio::time::(?:timeout|sleep|interval)\b|\btime::(?:timeout|sleep|interval)\s*\(/;

const systemctl = (...args) => spawnSync("systemctl", args, { encoding: "utf8" }).stdout.trim();
const version = () => /^version\s*=\s*"([^"]+)"/m.exec(fs.readFileSync(path.join(REPO, "rust/lean-context/Cargo.toml"), "utf8"))?.[1];

runCase(async () => {
  const template = path.join(REPO, "deploy/systemd", UNIT);
  if (!fs.existsSync(template)) return broken("deploy/systemd/" + UNIT + " is missing: the service has no template install.sh can render");
  const home = os.homedir();
  const user = os.userInfo().username;
  const rendered = fs.readFileSync(template, "utf8").replaceAll("__REPO__", REPO).replaceAll("__HOME__", home).replaceAll("__USER__", user);
  const lines = rendered.split("\n");
  const wrong = [];
  const want = [
    "ExecStart=" + REPO + "/rust/target/release/lean-context serve --listen 127.0.0.1:8099 --store-dir " + home + "/.cloudcli/lean",
    "User=" + user, "Restart=always", "WantedBy=multi-user.target",
  ];
  for (const line of want) if (!lines.includes(line)) wrong.push("the rendered template has no line " + line);
  if (lines.filter((line) => line.startsWith("ExecStart=")).length !== 1) wrong.push("the template holds " + lines.filter((line) => line.startsWith("ExecStart=")).length + " ExecStart lines, not one");
  let installed = null;
  try { installed = fs.readFileSync(path.join("/etc/systemd/system", UNIT), "utf8"); } catch { wrong.push("/etc/systemd/system/" + UNIT + " is not installed"); }
  if (installed !== null && installed !== rendered) wrong.push("/etc/systemd/system/" + UNIT + " is not install.sh's render of its template");
  const enabled = systemctl("is-enabled", UNIT);
  const active = systemctl("is-active", UNIT);
  if (enabled !== "enabled" || active !== "active") wrong.push(UNIT + " is " + (enabled || "unknown") + " and " + (active || "unknown") + ", not enabled and active");
  const health = await fetch("http://127.0.0.1:8099/health", { signal: AbortSignal.timeout(HEALTH_MS) })
    .then(async (reply) => ({ status: reply.status, text: (await reply.text()).trim() }))
    .catch((error) => ({ status: 0, text: String(error?.cause?.code || error?.name || error) }));
  const wantHealth = JSON.stringify({ ok: true, version: version() });
  if (health.status !== 200 || health.text !== wantHealth) wrong.push("127.0.0.1:8099/health answered " + health.status + " " + JSON.stringify(health.text.slice(0, 120)) + ", not 200 " + wantHealth);
  const src = path.join(REPO, "rust/lean-context/src");
  const files = fs.existsSync(src) ? fs.readdirSync(src).filter((name) => name.endsWith(".rs")) : [];
  if (!files.length) wrong.push("rust/lean-context/src holds no .rs file");
  for (const name of files) {
    fs.readFileSync(path.join(src, name), "utf8").split("\n").forEach((line, i) => {
      const code = line.replace(/(^|[^:"])\/\/.*$/, "$1");
      const hit = TIMED.exec(code);
      if (hit) wrong.push("rust/lean-context/src/" + name + ":" + (i + 1) + " sets " + JSON.stringify(hit[0]) + ": " + line.trim().slice(0, 120));
    });
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held(UNIT + " renders to the install byte for byte, runs lean-context serve on 127.0.0.1:8099 as " + user + " with Restart=always, is enabled and active, answers " +
    health.text + ", and " + files.length + " source files set no timeout or timer");
});
