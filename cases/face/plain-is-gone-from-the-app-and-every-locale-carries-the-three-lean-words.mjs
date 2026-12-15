// protects: src/shared/userSettings.ts, src/modules/chat/ChatInterface.tsx, src/modules/i18n/locales
// writes: none
// The app's source after Plain left -> grep plainMode in src and server and list the locales -> no plainMode anywhere, usePlainModePreference.ts is absent, and each locale's chat.json holds input.leanContext, leanContextShort and leanContextTooltip and no plainMode keys.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const rd = (p) => { try { return fs.readFileSync(p.startsWith("/") ? p : path.join(ROOT, p), "utf8"); } catch { return ""; } };
const walk = (d, out = []) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name === "node_modules") continue; const p = path.join(d, e.name); e.isDirectory() ? walk(p, out) : out.push(p); } return out; };
runCase(async () => {
  const hits = [...walk(path.join(ROOT, "src")), ...walk(path.join(ROOT, "server"))].filter((f) => !f.endsWith("database/migrations.ts") && /\.(ts|tsx|js|jsx|json)$/.test(f) && /plainMode/.test(fs.readFileSync(f, "utf8")));
  if (hits.length) return broken("plainMode still in " + hits.slice(0, 3).map((h) => path.relative(ROOT, h)).join(", "));
  if (fs.existsSync(path.join(ROOT, "src/shared/hooks/usePlainModePreference.ts"))) return broken("usePlainModePreference.ts exists");
  const dir = path.join(ROOT, "src/modules/i18n/locales");
  const locs = fs.readdirSync(dir).filter((l) => fs.existsSync(path.join(dir, l, "chat.json")));
  if (locs.length < 11) return broken("only " + locs.length + " locales");
  for (const l of locs) {
    const i = JSON.parse(fs.readFileSync(path.join(dir, l, "chat.json"), "utf8")).input || {};
    for (const k of ["leanContext", "leanContextShort", "leanContextTooltip"]) if (typeof i[k] !== "string" || !i[k]) return broken(l + " lacks input." + k);
  }
  return held(locs.length + " locales carry the Lean words; no plainMode");
});
