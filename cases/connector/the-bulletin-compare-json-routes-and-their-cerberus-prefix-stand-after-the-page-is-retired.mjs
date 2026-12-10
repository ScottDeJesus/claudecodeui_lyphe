// protects: /opt/shadow-connector/main.py, /opt/shadow-connector/api/bulletin_compare.py, /opt/shadow-connector/api/_bulletin_compare_queries.py
// writes: none
//
// shadow-connector after the Bulletin compare page's retirement -> main.py and the three routes the Proving view stands on are read over loopback -> CERBERUS_PREFIXES still lists /api/bulletin-compare/, main.py still mounts api/bulletin_compare.py, /carriers answers 200 with carriers, /rules for the smallest carrier's bulletin_id answers 200 with rules, and /pdf/<that id> answers 200 bytes starting %PDF-.

import fs from "node:fs";
import { broken, cannotRun, CannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = process.env.SC_ROOT || "/opt/shadow-connector";
const ENGINE = process.env.SC_URL || "http://127.0.0.1:8001";
const PREFIX = "/api/bulletin-compare";

async function get(p) {
  const r = await fetch(ENGINE + p, { signal: AbortSignal.timeout(120000) });
  const buf = Buffer.from(await r.arrayBuffer());
  let json = null;
  try { json = JSON.parse(buf.toString("utf8")); } catch { json = null; }
  return { status: r.status, json, buf, text: buf.toString("utf8", 0, 160) };
}

runCase(async () => {
  let main;
  try { main = fs.readFileSync(ROOT + "/main.py", "utf8"); } catch (e) { return cannotRun("main.py could not be read: " + e.message); }
  const wrong = [];
  const line = main.split("\n").find((l) => /^CERBERUS_PREFIXES\s*=/.test(l)) || "";
  if (!line.includes('"' + PREFIX + '/"')) wrong.push("CERBERUS_PREFIXES lacks " + PREFIX + "/");
  if (!fs.existsSync(ROOT + "/api/bulletin_compare.py")) wrong.push("api/bulletin_compare.py is gone");
  if (!/bulletin_compare/.test(main.split("\n").filter((l) => /import|include_router/.test(l)).join("\n"))) wrong.push("main.py no longer imports or mounts the bulletin_compare router");
  let c;
  try { c = await get(PREFIX + "/carriers"); } catch (e) { return cannotRun(ENGINE + " did not answer: " + e.message); }
  if (c.status >= 500 && !Array.isArray(c.json)) return cannotRun("carriers answered " + c.status + ": " + c.text);
  let said = "";
  if (c.status !== 200 || !Array.isArray(c.json) || c.json.length === 0) wrong.push("carriers answered " + c.status + " " + c.text);
  else {
    const small = c.json.filter((x) => x.bulletin_id && x.rule_count > 0).sort((a, b) => a.rule_count - b.rule_count)[0];
    if (!small) wrong.push("no carrier carries a bulletin_id with rules");
    else {
      const id = encodeURIComponent(small.bulletin_id);
      const r = await get(PREFIX + "/rules?bulletin_id=" + id);
      if (r.status !== 200 || !Array.isArray(r.json) || r.json.length === 0) wrong.push("rules answered " + r.status + " " + r.text);
      const p = await get(PREFIX + "/pdf/" + id);
      if (p.status !== 200 || p.buf.toString("latin1", 0, 5) !== "%PDF-") wrong.push("pdf answered " + p.status + " starting " + JSON.stringify(p.buf.toString("latin1", 0, 8)));
      said = c.json.length + " carriers; " + small.carrier_name + " " + (Array.isArray(r.json) ? r.json.length : "?") + " rules; pdf " + p.buf.length + " bytes";
    }
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("CERBERUS_PREFIXES lists " + PREFIX + "/, the router is mounted, and the three reads answer: " + said);
});
