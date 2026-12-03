// protects: server/modules/notifications/vapid-keys.service.ts, server/modules/database/repositories/vapid-keys.ts, server/modules/database/index.ts, server/modules/settings/settings.routes.ts
// writes: none
//
// vapid-keys.service.ts ran the vapid_keys SELECT and INSERT itself through getConnection() while the repository
// vapidKeysDb held the same two statements and nothing called it (card b-158-c-1784). The cure sends the service
// through the repository and drops the repository's unused updateVapidKeys and deleteVapidKeys. This case holds it:
// the service's source names no getConnection and no vapid_keys SQL and takes vapidKeysDb from the database barrel;
// the repository exports getVapidKeys and createVapidKeys and no DELETE; no other file under server/, shared/ or
// scripts/ holds vapid_keys SQL; the barrel still re-exports vapidKeysDb; the live server's
// GET /api/settings/push/vapid-public-key answers the live table's newest public_key (read only); over a scratch
// auth.db the service's first getPublicKey adds exactly one row, a second adds none, and vapidKeysDb.getVapidKeys
// reads that same key back; the signed-in app draws its frame at 1440x900 and 390x844. VAPID_SERVICE_FILE and
// VAPID_REPO_FILE read other copies of the two sources (the runtime import is always the live one). Only a scratch
// folder is written, and removed.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";
import { api, withPage } from "../lib/app.mjs";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const SERVICE = path.join(REPO, "server/modules/notifications/vapid-keys.service.ts");
const REPOSITORY = path.join(REPO, "server/modules/database/repositories/vapid-keys.ts");
const BARREL = path.join(REPO, "server/modules/database/index.ts");
const SERVICE_FILE = process.env.VAPID_SERVICE_FILE || SERVICE;
const REPO_FILE = process.env.VAPID_REPO_FILE || REPOSITORY;
const SQL = /\b(FROM|INTO|UPDATE)\s+vapid_keys\b/i;
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const walk = (root: string) => fs.existsSync(root) ? (fs.readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.(ts|tsx|js|mjs|cjs)$/.test(f) && !f.includes("node_modules")).map((f) => path.join(root, f)) : [];

function liveDbPath(): string {
  if (process.env.DATABASE_PATH) return process.env.DATABASE_PATH;
  const env = path.join(REPO, ".env");
  if (fs.existsSync(env)) {
    const m = fs.readFileSync(env, "utf8").match(/^\s*DATABASE_PATH\s*=\s*(.+?)\s*$/m);
    if (m) {
      const v = m[1].replace(/^['"]|['"]$/g, "");
      return v.startsWith("~") ? path.join(os.homedir(), v.slice(1)) : path.resolve(REPO, v);
    }
  }
  return path.join(os.homedir(), ".cloudcli", "auth.db");
}

runCase(async (t: any) => {
  const wrong: string[] = [];
  // 1. the sources
  const svc = fs.existsSync(SERVICE_FILE) ? strip(fs.readFileSync(SERVICE_FILE, "utf8")) : "";
  if (!svc) wrong.push("vapid-keys.service.ts is gone");
  if (/getConnection/.test(svc)) wrong.push("vapid-keys.service.ts still uses getConnection");
  if (SQL.test(svc)) wrong.push("vapid-keys.service.ts still runs vapid_keys SQL of its own");
  if (!/import\s*\{[^}]*\bvapidKeysDb\b[^}]*\}\s*from\s*['"][^'"]*database\/index(\.js|\.ts)?['"]/.test(svc)) wrong.push("vapid-keys.service.ts does not take vapidKeysDb from the database barrel");
  if (!/vapidKeysDb\.getVapidKeys\(/.test(svc) || !/vapidKeysDb\.createVapidKeys\(/.test(svc)) wrong.push("vapid-keys.service.ts does not call vapidKeysDb.getVapidKeys and createVapidKeys");
  const rep = fs.existsSync(REPO_FILE) ? strip(fs.readFileSync(REPO_FILE, "utf8")) : "";
  if (!rep) wrong.push("repositories/vapid-keys.ts is gone");
  for (const gone of ["updateVapidKeys", "deleteVapidKeys"]) if (new RegExp("\\b" + gone + "\\b").test(rep)) wrong.push("the repository still has " + gone);
  if (/DELETE\s+FROM\s+vapid_keys/i.test(rep)) wrong.push("the repository still deletes from vapid_keys");
  for (const keep of ["getVapidKeys", "createVapidKeys"]) if (!new RegExp("\\b" + keep + "\\s*\\(").test(rep)) wrong.push("the repository lost " + keep);
  if (!/export\s*\{\s*vapidKeysDb\s*\}\s*from\s*['"][^'"]*repositories\/vapid-keys(\.js)?['"]/.test(fs.readFileSync(BARREL, "utf8"))) wrong.push("the database barrel no longer re-exports vapidKeysDb");
  for (const f of [...walk(path.join(REPO, "server")), ...walk(path.join(REPO, "shared")), ...walk(path.join(REPO, "scripts"))]) {
    if (f === REPOSITORY) continue;
    if (f === SERVICE) continue; // judged above from SERVICE_FILE
    if (SQL.test(strip(fs.readFileSync(f, "utf8")))) wrong.push(path.relative(REPO, f) + " holds vapid_keys SQL");
  }
  // 2. the live server, against the live table (read only)
  const { status, json } = await api("/api/settings/push/vapid-public-key");
  const liveKey = (json && (json.publicKey ?? json.data?.publicKey)) || null;
  const { default: Database } = await import("better-sqlite3");
  const ro = new Database(liveDbPath(), { readonly: true, fileMustExist: true });
  let newest: string | null = null;
  try { newest = (ro.prepare("SELECT public_key FROM vapid_keys ORDER BY id DESC LIMIT 1").get() as any)?.public_key ?? null; } finally { ro.close(); }
  if (status !== 200 || !liveKey) wrong.push("GET /api/settings/push/vapid-public-key answered " + status + " with no publicKey");
  else if (liveKey !== newest) wrong.push("the live key (" + String(liveKey).slice(0, 12) + "…) is not the table's newest row (" + String(newest).slice(0, 12) + "…)");
  // 3. the page at both sizes
  const page = await withPage(t, { viewport: SIZES[0] });
  for (const viewport of SIZES) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(400);
    const drawn = await page.evaluate(() => (document.querySelector("#root")?.childElementCount || 0) + ":" + document.body.innerText.trim().length);
    const [kids, text] = drawn.split(":").map(Number);
    if (!kids || !text) wrong.push("at " + viewport.width + "x" + viewport.height + " the signed-in app draws no frame (" + drawn + ")");
  }
  // 4. the service over a scratch database (last: DATABASE_PATH is moved for this process from here on)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vapid-case-"));
  try {
    process.env.DATABASE_PATH = path.join(dir, "auth.db");
    fs.writeFileSync(process.env.DATABASE_PATH, "");
    const database = await import(pathToFileURL(BARREL).href);
    await database.initializeDatabase();
    const service = await import(pathToFileURL(SERVICE).href);
    const count = () => (database.getConnection().prepare("SELECT COUNT(*) AS n FROM vapid_keys").get() as any).n;
    const before = count();
    const k1 = service.getPublicKey();
    const after1 = count();
    const k2 = service.getPublicKey();
    const after2 = count();
    const back = database.vapidKeysDb?.getVapidKeys?.();
    if (before !== 0 || after1 !== 1 || after2 !== 1) wrong.push("over a scratch auth.db the rows went " + before + "→" + after1 + "→" + after2 + " (want 0→1→1)");
    if (!k1 || k1 !== k2) wrong.push("the service's two getPublicKey calls disagree");
    if (!back || back.publicKey !== k1) wrong.push("vapidKeysDb.getVapidKeys does not read back the service's key");
  } finally {
    if (dir.startsWith(path.join(os.tmpdir(), "vapid-case-"))) fs.rmSync(dir, { recursive: true, force: true });
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held("vapid-keys.service.ts reaches vapid_keys only through vapidKeysDb; the repository keeps getVapidKeys and createVapidKeys alone; no other file holds vapid_keys SQL; the live key is the table's newest row; a scratch first call adds one row the repository reads back; the app draws at 1440x900 and 390x844");
});
