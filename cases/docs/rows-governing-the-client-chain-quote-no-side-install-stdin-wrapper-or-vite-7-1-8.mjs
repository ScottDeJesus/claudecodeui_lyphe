// protects: vite.config.js, package.json, scripts/prod-client-build.sh, vite-plugins/keepPageOnReconnect.js, deploy/systemd/cloudcli-client-prod.service, deploy/systemd/cloudcli-client-dev.service
// writes: none
//
// The docstore rows docstore govern names for vite.config.js, package.json, scripts/prod-client-build.sh,
// vite-plugins/keepPageOnReconnect.js and the two client unit files, with INV-6586, INV-11833 and MAN-9354 → each
// standing row's text is read → INV-6586 still stands and cites no Vite 7.1.8, and no row says .vite8, sleep
// infinity, exits on stdin EOF or that esbuild does not follow a computed specifier (the record's before pair may
// name Vite 7.1.8's figures)

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const DOCSTORE = path.join(os.homedir(), ".claude/scripts/docstore");
const FILES = ["vite.config.js", "package.json", "scripts/prod-client-build.sh", "vite-plugins/keepPageOnReconnect.js", "deploy/systemd/cloudcli-client-prod.service", "deploy/systemd/cloudcli-client-dev.service"];
const NAMED = ["INV-6586", "INV-11833", "MAN-9354"];
// The row that says what runs carries the record's before pair, measured on Vite 7.1.8: only INV-6586 must not cite it.
const OLD_CHAIN = /\.vite8|sleep infinity|exits on stdin EOF|esbuild does not follow/;
const rowText = (token) => { const r = spawnSync(DOCSTORE, ["get", token, "--text"], { encoding: "utf8", timeout: 30000 }); return r.status === 0 ? r.stdout : null; };

runCase(async () => {
  const tokens = new Set(NAMED);
  for (const file of FILES) {
    const r = spawnSync(DOCSTORE, ["govern", path.join(REPO, file), "--touch", "write", "--limit", "30", "--text"], { encoding: "utf8", timeout: 30000 });
    if (r.status !== 0) return cannotRun("docstore govern " + file + " exited " + r.status + ": " + String(r.stderr).trim().slice(0, 120));
    for (const line of r.stdout.split("\n")) {
      const token = /^((?:MAN|INV)-\d+)\b/.exec(line);
      if (token) tokens.add(token[1]);
    }
  }
  if (rowText("INV-6586") === null) return broken("INV-6586 no longer stands: its gotcha (a new src/ file gets no Tailwind classes until src/index.css is touched) holds on Vite 8.4.0 and was to be kept");
  if (/7\.1\.8/.test(rowText("INV-6586"))) return broken("INV-6586 still cites Vite 7.1.8: its gotcha holds on 8.4.0 and the citation was to be rewritten");
  const stale = [];
  for (const token of tokens) {
    const text = rowText(token);
    if (text === null) continue;
    const hit = OLD_CHAIN.exec(text);
    if (hit) stale.push(token + " (" + hit[0] + ")");
  }
  if (stale.length) return broken(stale.length + " row(s) still quote the old chain: " + stale.join(", "));
  return held(tokens.size + " rows read (" + [...tokens].join(" ") + "); INV-6586 cites no Vite 7.1.8 and none quotes the side install, the stdin wrapper or esbuild's specifier");
});
