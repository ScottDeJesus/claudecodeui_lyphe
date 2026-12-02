// protects: server/modules/heal/index.ts, server/modules/heal/heal.service.ts
// writes: none
//
// Card "heal/index.ts re-exports the HealIgnoreAdd and HealSummary types, which no importer of the barrel takes"
// (b-158-c-1764): the barrel's last line was `export type { HealIgnoreAdd, HealService, HealSummary } from './heal.service.js'`,
// and its four importers take only createHealModule, createHealService or type HealService. The card narrows that
// line to HealService and trims the comment above it. The two types stay in heal.service.ts, whose HealService
// types summary() and addIgnore() with them. This case holds that: the barrel names neither type (nor the comment's
// "the whole `--status` payload" / "the pair an ignore add reports") and still exports its three names;
// heal.service.ts still declares both types and uses them in summary() and addIgnore(); no tracked file under server/
// or .verify/ outside server/modules/heal names either; and a signed-in page at 1440x900 and 390x844 that fetches
// /api/heal/ignore gets 200 with a JSON body (the lane still mounts). HEAL_BARREL_FILE reads another copy of the
// barrel's source. A BROKEN line names each thing found wrong. Nothing is written.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const BARREL = "server/modules/heal/index.ts";
const SERVICE = "server/modules/heal/heal.service.ts";
const TYPES = ["HealIgnoreAdd", "HealSummary"];
const STALE_WORDS = ["the whole `--status` payload", "the pair an ignore add reports"];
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

runCase(async (t) => {
  const wrong = [];
  const said = [];
  const barrel = fs.readFileSync(process.env.HEAL_BARREL_FILE || path.join(REPO, BARREL), "utf8");
  for (const type of TYPES) {
    const lines = barrel.split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => new RegExp("\\b" + type + "\\b").test(l));
    if (lines.length) wrong.push(`${BARREL} line ${lines.map(([n]) => n).join(", ")} still names ${type}`);
  }
  for (const words of STALE_WORDS) if (barrel.includes(words)) wrong.push(`${BARREL}'s comment still says "${words}"`);
  if (!/export\s*\{\s*createHealModule\s*\}\s*from\s*['"]\.\/heal\.module\.js['"]/.test(barrel)) wrong.push(`${BARREL} no longer exports createHealModule`);
  if (!/export\s*\{\s*createHealService\s*\}\s*from\s*['"]\.\/heal\.service\.js['"]/.test(barrel)) wrong.push(`${BARREL} no longer exports createHealService`);
  if (!/export\s+type\s*\{[^}]*\bHealService\b[^}]*\}\s*from\s*['"]\.\/heal\.service\.js['"]/.test(barrel)) wrong.push(`${BARREL} no longer exports type HealService`);
  const service = fs.readFileSync(path.join(REPO, SERVICE), "utf8");
  for (const type of TYPES) if (!new RegExp("export type " + type + "\\s*=").test(service)) wrong.push(`${SERVICE} no longer declares ${type}`);
  if (!/summary\(\):\s*Promise<HealResult<HealSummary>>/.test(service)) wrong.push(`${SERVICE}'s summary() no longer answers HealSummary`);
  if (!/addIgnore\([^)]*\):\s*Promise<HealResult<HealIgnoreAdd>>/.test(service)) wrong.push(`${SERVICE}'s addIgnore() no longer answers HealIgnoreAdd`);
  const outside = gitGrep(["-w", "-e", "HealIgnoreAdd", "-e", "HealSummary", "--", "server", ".verify", ":!server/modules/heal/"]);
  if (outside.length) wrong.push(`the heal types are named outside the heal module at ${outside.join(", ")}`.slice(0, 200));
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async () => {
      const token = window.localStorage.getItem("auth-token");
      const r = await fetch("/api/heal/ignore", { cache: "no-store", headers: { Authorization: "Bearer " + token } });
      let json = false;
      try { await r.json(); json = true; } catch { json = false; }
      return { status: r.status, json };
    });
    if (got.status !== 200 || !got.json) wrong.push(`at ${size.name} /api/heal/ignore answered ${got.status}${got.json ? "" : " with no JSON body"}`);
    else said.push(`${size.name}: /api/heal/ignore 200`);
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`the heal barrel names neither HealIgnoreAdd nor HealSummary and keeps its three names, both types stand in heal.service.ts, and ${said.join("; ")}`);
});
