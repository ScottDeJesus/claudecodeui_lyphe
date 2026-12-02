// protects: server/modules/cli-version/index.ts, server/modules/cli-version/cli-version-change.ts
// writes: none
//
// Card "cli-version/index.ts re-exports the InstalledCliVersionChange type, which no importer of the barrel takes"
// (b-158-c-1761): the barrel ended with `export type { InstalledCliVersionChange } from './cli-version-change.js'`,
// and its five importers take only createCliVersionModule, readInstalledCliVersion or observeInstalledCliVersionChanges.
// The card removes that line; the type stays in cli-version-change.ts, which types its Observer with it. This case
// holds that: the barrel names no InstalledCliVersionChange and still exports its three doors; cli-version-change.ts
// still declares the type and its Observer still takes it; no tracked file under server/ outside
// server/modules/cli-version names it; and a signed-in page at 1440x900 and 390x844 that fetches /api/cli-version
// from the dev client gets 200 with a JSON body (the module still mounts). CLI_VERSION_BARREL_FILE reads another copy
// of the barrel's source. A BROKEN line names each thing found wrong. Nothing is written.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const BARREL = "server/modules/cli-version/index.ts";
const CHANGE = "server/modules/cli-version/cli-version-change.ts";
const DOORS = [
  ["createCliVersionModule", "cli-version.module.js"],
  ["readInstalledCliVersion", "cli-version.service.js"],
  ["observeInstalledCliVersionChanges", "cli-version-change.js"],
];
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

function gitGrep(args) {
  try {
    return execFileSync("git", ["grep", "-n", ...args], { cwd: REPO, encoding: "utf8" }).split("\n").filter(Boolean);
  } catch (error) {
    if (error.status === 1) return []; // git grep: no match
    throw error;
  }
}

const text = (rel) => fs.readFileSync(path.join(REPO, rel), "utf8");

runCase(async (t) => {
  const wrong = [];
  const said = [];
  const barrel = fs.readFileSync(process.env.CLI_VERSION_BARREL_FILE || path.join(REPO, BARREL), "utf8");
  const named = barrel.split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => /\bInstalledCliVersionChange\b/.test(l));
  if (named.length) wrong.push(`${BARREL} line ${named.map(([n]) => n).join(", ")} still names InstalledCliVersionChange`);
  for (const [door, file] of DOORS) {
    const re = new RegExp("export\\s*\\{\\s*" + door + "\\s*\\}\\s*from\\s*['\"]\\./" + file.replace(/\./g, "\\.") + "['\"]");
    if (!re.test(barrel)) wrong.push(`${BARREL} no longer exports ${door} from ./${file}`);
  }
  const change = text(CHANGE);
  if (!/export type InstalledCliVersionChange\s*=/.test(change)) wrong.push(`${CHANGE} no longer declares InstalledCliVersionChange`);
  if (!/type Observer\s*=\s*\(change:\s*InstalledCliVersionChange\)/.test(change)) wrong.push(`${CHANGE}'s Observer no longer takes InstalledCliVersionChange`);
  const outside = gitGrep(["-w", "InstalledCliVersionChange", "--", "server", ":!server/modules/cli-version/"]);
  if (outside.length) wrong.push(`InstalledCliVersionChange named outside cli-version at ${outside.join(", ")}`.slice(0, 200));
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async () => {
      const token = window.localStorage.getItem("auth-token");
      const r = await fetch("/api/cli-version", { cache: "no-store", headers: { Authorization: "Bearer " + token } });
      let json = false;
      try { await r.json(); json = true; } catch { json = false; }
      return { status: r.status, json };
    });
    if (got.status !== 200 || !got.json) wrong.push(`at ${size.name} /api/cli-version answered ${got.status}${got.json ? "" : " with no JSON body"}`);
    else said.push(`${size.name}: /api/cli-version 200`);
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`the cli-version barrel names no InstalledCliVersionChange and keeps its three doors, the type stands in cli-version-change.ts, and ${said.join("; ")}`);
});
