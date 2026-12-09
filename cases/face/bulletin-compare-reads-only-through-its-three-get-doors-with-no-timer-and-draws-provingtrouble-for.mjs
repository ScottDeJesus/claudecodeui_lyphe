// protects: src/modules/proving-views/bulletin-compare, src/modules/proving-views/hooks/useBulletinPdf.ts, src/modules/proving-views/utils/bulletinCompareModel.ts
// writes: none
// The Bulletin compare view's files (its folder, useBulletinPdf, bulletinCompareModel) -> read from disk -> no timer, poll or stream (no setInterval, setTimeout, animation frame, EventSource, WebSocket or server frame); its only api calls are provingViews.bulletinCompare carriers, rules and pdf and it sends no request of its own, the carriers and rules read through useLaneRead with the rules keyed by the picked bulletin; and a carriers, rules or PDF read that brought no answer draws ProvingTrouble with that read's own trouble.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const raw = (p) => { try { return fs.readFileSync(path.join(ROOT, p), "utf8"); } catch { return null; } };
const codeOf = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const DIR = "src/modules/proving-views/bulletin-compare";
const EXTRA = ["src/modules/proving-views/hooks/useBulletinPdf.ts", "src/modules/proving-views/utils/bulletinCompareModel.ts"];

runCase(async () => {
  let files;
  try { files = fs.readdirSync(path.join(ROOT, DIR)).filter((f) => /\.tsx?$/.test(f)).map((f) => DIR + "/" + f); } catch { return broken(DIR + " is not on disk"); }
  files = files.concat(EXTRA);
  const code = {};
  for (const f of files) { const r = raw(f); if (r === null) return broken(f + " is not on disk"); code[f] = codeOf(r); }
  const wrong = [];
  for (const [f, c] of Object.entries(code)) {
    const timer = c.match(/\b(setInterval|setTimeout|requestAnimationFrame|EventSource|WebSocket|useServerFrame|useWebSocket)\b|\.subscribe\(/);
    if (timer) wrong.push(path.basename(f) + " holds " + timer[0]);
    for (const m of c.matchAll(/\bapi\.([\w.]+)\(/g)) if (!/^provingViews\.bulletinCompare\.(carriers|rules|pdf)$/.test(m[1])) wrong.push(path.basename(f) + " calls api." + m[1]);
    if (/\bfetch\(|method:\s*['"](POST|PUT|PATCH|DELETE)/i.test(c)) wrong.push(path.basename(f) + " sends a request of its own");
  }
  const view = code[DIR + "/BulletinCompareView.tsx"] ?? "";
  if (!/useLaneRead\b/.test(view) || !/bulletinCompare\.carriers\(/.test(view) || !/bulletinCompare\.rules\(/.test(view)) wrong.push("the root does not read the carriers and the rules through useLaneRead");
  if (!/useLaneRead\b(<[^>]*>)?\(\s*bulletinId\b/.test(view)) wrong.push("the rules read is not keyed by the picked bulletin");
  const all = Object.values(code).join("\n");
  const drawn = {};
  for (const m of all.matchAll(/<ProvingTrouble\b/g)) {
    const tag = all.slice(m.index, m.index + 320);
    const trouble = (tag.match(/trouble=\{([^}]+)\}/) || [])[1];
    const subject = (tag.match(/subject="([^"]+)"/) || [])[1];
    if (subject) drawn[subject] = (trouble || "").trim();
  }
  const want = { carriers: /carriersTrouble|carriers\.trouble/, rules: /rulesTrouble|rules\.trouble/, pdf: /pdf\.trouble/ };
  for (const [subject, re] of Object.entries(want)) if (!drawn[subject] || !re.test(drawn[subject])) wrong.push("no ProvingTrouble for a failed " + subject + " read (" + JSON.stringify(drawn[subject] ?? null) + ")");
  if (wrong.length) return broken(wrong.slice(0, 4).join("; "));
  return held(files.length + " files: no timer or stream; api calls only carriers, rules, pdf; ProvingTrouble drawn for " + Object.keys(drawn).join(", "));
});
