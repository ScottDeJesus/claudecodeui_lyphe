// protects: src/modules/gemini-spend/types.ts
// writes: none
// The Gemini view's types as they stand -> types.ts is read from disk -> RoutesUsage declares every field of GET /api/routes-usage/usage as the connector serves it (nested month, skus, days, callers, processes included; the window's cost_usd, calls, failures and kept plain numbers) and GeminiUsageView holds routes: DoorRead<RoutesUsage>.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MOD = path.join(ROOT, "src/modules/gemini-spend");
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const source = (file) => { const p = path.join(MOD, file); return fs.existsSync(p) ? strip(fs.readFileSync(p, "utf8")) : null; };
function fields(inner) {
  const out = {}; let depth = 0, cur = "", prev = "";
  const push = () => { const m = /^(?:readonly\s+)?(\w+)\??\s*:\s*([\s\S]+)$/.exec(cur.trim()); if (m) out[m[1]] = m[2].trim(); cur = ""; };
  for (const ch of inner) {
    if ("{[<(".includes(ch)) depth++;
    else if ("}])".includes(ch) || (ch === ">" && prev !== "=")) depth--;
    if (ch === ";" && depth === 0) push(); else cur += ch;
    prev = ch;
  }
  push();
  return out;
}
function typeBlock(code, name) {
  const at = code.search(new RegExp(`export\\s+type\\s+${name}\\s*=\\s*\\{`));
  if (at < 0) return null;
  const open = code.indexOf("{", at); let depth = 0;
  for (let i = open; i < code.length; i++) { if (code[i] === "{") depth++; else if (code[i] === "}" && --depth === 0) return code.slice(open + 1, i); }
  return null;
}
function objectOf(code, type) {
  if (!type) return null;
  let t = type.trim();
  const arr = /^Array<([\s\S]+)>$/.exec(t); if (arr) t = arr[1].trim(); else if (t.endsWith("[]")) t = t.slice(0, -2).trim();
  if (t.startsWith("{")) return fields(t.slice(1, t.lastIndexOf("}")));
  if (/^\w+$/.test(t)) { const inner = typeBlock(code, t); return inner === null ? null : fields(inner); }
  return null;
}
const WANT = {
  month: ["month", "billable_calls", "free_calls", "cost_usd"],
  skus: ["sku", "label", "calls", "failures", "cost_usd"],
  days: ["date", "calls", "kept", "cost_usd"],
  callers: ["caller", "calls", "failures", "kept", "cost_usd", "last_at"],
  processes: ["process", "calls", "kept", "cost_usd"],
};
const TOP = ["account_id", "range", "from", "to", "cost_basis", "cost_usd", "calls", "failures", "kept", "month", "skus", "days", "callers", "processes", "unpriced_skus"];

runCase(async () => {
  const code = source("types.ts");
  if (code === null) return broken("src/modules/gemini-spend/types.ts is not on disk");
  const inner = typeBlock(code, "RoutesUsage");
  if (inner === null) return broken("types.ts declares no exported type RoutesUsage = { ... }");
  const top = fields(inner);
  const missing = TOP.filter((f) => !(f in top));
  for (const [field, want] of Object.entries(WANT)) {
    const obj = objectOf(code, top[field]);
    if (obj === null) { if (field in top) missing.push(`${field} (type ${top[field]} not readable)`); continue; }
    for (const w of want) if (!(w in obj)) missing.push(`${field}.${w}`);
  }
  const notNumber = ["cost_usd", "calls", "failures", "kept"].filter((f) => f in top && top[f] !== "number");
  if (missing.length) return broken("RoutesUsage lacks " + missing.join(", "));
  if (notNumber.length) return broken("RoutesUsage's " + notNumber.map((f) => `${f}: ${top[f]}`).join(", ") + " — served as plain numbers");
  const view = typeBlock(code, "GeminiUsageView");
  if (view === null) return broken("types.ts declares no GeminiUsageView");
  const routes = fields(view).routes;
  if (!routes || !/^DoorRead<\s*RoutesUsage\s*>$/.test(routes)) return broken(`GeminiUsageView.routes is ${routes ?? "absent"}, not DoorRead<RoutesUsage>`);
  return held(`RoutesUsage carries all ${TOP.length} served fields with their nested rows; GeminiUsageView.routes is DoorRead<RoutesUsage>`);
});
