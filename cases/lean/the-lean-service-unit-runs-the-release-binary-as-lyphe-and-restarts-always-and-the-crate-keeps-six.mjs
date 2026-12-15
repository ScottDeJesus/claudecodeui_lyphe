// protects: deploy/systemd/cloudcli-lean.service, rust/lean-context/src, rust/Cargo.toml
// writes: none
// The repo's unit template and crate -> read them -> the unit runs the release lean-context serve on 127.0.0.1:8099 with the store dir as User=lyphe with Restart=always and WantedBy, the crate is a workspace member, and no module file passes 300 lines.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rd = (p) => { try { return fs.readFileSync(p.startsWith("/") ? p : path.join(ROOT, p), "utf8"); } catch { return ""; } };
runCase(async () => {
  const u = rd("deploy/systemd/cloudcli-lean.service");
  if (!u) return broken("unit template missing");
  for (const [re, w] of [[/^User=(lyphe|__USER__)$/m, "User=lyphe"], [/^Restart=always$/m, "Restart=always"], [/^WantedBy=/m, "WantedBy"], [/^ExecStart=(\/home\/lyphe\/\.claude\/claudecodeui_lyphe|__REPO__)\/rust\/target\/release\/lean-context serve --listen 127\.0\.0\.1:8099 --store-dir (\/home\/lyphe|__HOME__)\/\.cloudcli\/lean\s*$/m, "ExecStart"]]) if (!re.test(u)) return broken("unit lacks " + w);
  if (!/lean-context/.test(rd("rust/Cargo.toml"))) return broken("not a workspace member");
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  const big = walk(path.join(ROOT, "rust/lean-context/src")).filter((f) => f.endsWith(".rs") && fs.readFileSync(f, "utf8").split("\n").length > 300);
  if (big.length) return broken("over 300 lines: " + big.map((b) => path.basename(b)).join(", "));
  return held("unit and crate as designed");
});
