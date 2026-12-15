// protects: rust/kv-tier/Cargo.toml, rust/kv-tier/Cargo.lock, rust/kv-tier/src/bin/kvt-window/, cases/lib/kv_tier_window.mjs
// writes: none
// kvt-window is a bin of the kv_tier package (ssd-context-store phase 5, design section F): cargo metadata --locked --offline over
// rust/kv-tier resolves a bin target kvt-window at src/bin/kvt-window/main.rs, with the modules depth, run, server and report beside
// it (<name>.rs or <name>/mod.rs); kv_tier requires ureq pinned with =, its default features off and no TLS feature asked, and
// serde_json pinned with =; and cargo tree --locked --offline --all-features over the package resolves no TLS crate (rustls,
// native-tls, openssl, ring, webpki). Nothing is built and nothing is written.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { PKG, findCargo, lastLine, metadata } from "../lib/kv_tier_window.mjs";

const MODULES = ["depth", "run", "server", "report"];
const TLS = /^(rustls|rustls-webpki|native-tls|openssl|openssl-sys|ring|webpki|webpki-roots|schannel|security-framework)$/;

runCase(async () => {
  const cargo = findCargo();
  if (!cargo) return cannotRun("no cargo on PATH, in $CARGO_HOME/bin or in $HOME/.cargo/bin");
  let pkg;
  try { pkg = metadata(cargo); } catch (e) { return broken(e.message); }
  if (!pkg) return broken("cargo metadata over rust/kv-tier names no kv_tier package");
  const wrong = [];
  const bin = pkg.targets.find((t) => t.kind.includes("bin") && t.name === "kvt-window");
  if (!bin) wrong.push("kv_tier has no bin target kvt-window");
  else if (!bin.src_path.endsWith("src/bin/kvt-window/main.rs")) wrong.push("kvt-window's source is " + bin.src_path);
  const dir = path.join(PKG, "src/bin/kvt-window");
  for (const m of MODULES) {
    if (!fs.existsSync(path.join(dir, m + ".rs")) && !fs.existsSync(path.join(dir, m, "mod.rs"))) wrong.push("no module " + m + " under src/bin/kvt-window");
  }
  const dep = (name) => pkg.dependencies.find((d) => d.name === name && !d.kind);
  const ureq = dep("ureq");
  if (!ureq) wrong.push("kv_tier does not require ureq");
  else {
    if (!String(ureq.req).startsWith("=")) wrong.push("ureq is required as " + JSON.stringify(ureq.req) + ", not pinned with =");
    if (ureq.uses_default_features) wrong.push("ureq keeps its default features");
    const tls = (ureq.features || []).filter((f) => /tls|rustls|native|ssl/i.test(f));
    if (tls.length) wrong.push("ureq is asked for " + tls.join(", "));
  }
  const sj = dep("serde_json");
  if (!sj) wrong.push("kv_tier does not require serde_json");
  else if (!String(sj.req).startsWith("=")) wrong.push("serde_json is required as " + JSON.stringify(sj.req) + ", not pinned with =");
  let count = 0;
  const tree = spawnSync(cargo, ["tree", "--locked", "--offline", "--all-features", "-e", "normal", "--prefix", "none", "--manifest-path", path.join(PKG, "Cargo.toml")],
    { cwd: PKG, encoding: "utf8", timeout: 90000, maxBuffer: 64 * 1024 * 1024 });
  if (tree.error || tree.status !== 0) wrong.push("cargo tree --locked --offline exited " + (tree.error?.code || tree.status) + ": " + lastLine(tree.stderr));
  else {
    const names = new Set(tree.stdout.split("\n").map((l) => l.trim().split(/\s+/)[0]).filter(Boolean));
    count = names.size;
    const tls = [...names].filter((n) => TLS.test(n));
    if (tls.length) wrong.push("TLS crates resolved: " + tls.join(", "));
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("bin kvt-window at src/bin/kvt-window/main.rs with depth, run, server, report; ureq " + ureq.req + " without default features, serde_json " + sj.req + "; no TLS crate among " + count + " resolved");
});