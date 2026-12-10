// protects: src/modules/proving-views/hooks/useBulletinPdf.ts, src/modules/proving-views/bulletin-compare/BulletinPdf.tsx, src/modules/proving-views/bulletin-compare/BulletinCompareView.tsx
// writes: none
// The Bulletin compare source as it stands -> its PDF hook, frame and root are read -> the PDF is asked of api.provingViews.bulletinCompare.pdf in one place, read as a blob into an object URL that is revoked when the pick changes, its effect keyed on the picked bulletin and Try again's count only (never Refresh, never a rule); the iframe is keyed on the opened rule with #page=N and drawn only where the browser has a PDF viewer, and the open-in-new-tab link stands in every browser.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const raw = (p) => { try { return fs.readFileSync(path.join(ROOT, p), "utf8"); } catch { return null; } };
const codeOf = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const HOOK = "src/modules/proving-views/hooks/useBulletinPdf.ts";
const PDF = "src/modules/proving-views/bulletin-compare/BulletinPdf.tsx";
const VIEW = "src/modules/proving-views/bulletin-compare/BulletinCompareView.tsx";
const DIR = "src/modules/proving-views/bulletin-compare";

runCase(async () => {
  const texts = [HOOK, PDF, VIEW].map(raw);
  const gone = [HOOK, PDF, VIEW].filter((p, i) => texts[i] === null);
  if (gone.length) return broken("not on disk: " + gone.join(", "));
  const [hook, pdf, view] = texts.map(codeOf);
  const wrong = [];
  const others = fs.readdirSync(path.join(ROOT, DIR)).filter((f) => /\.tsx?$/.test(f)).map((f) => DIR + "/" + f).concat(["src/modules/proving-views/ProvingViews.tsx"]);
  const callers = [HOOK, ...others].filter((p) => /bulletinCompare\.pdf\(/.test(codeOf(raw(p) ?? "")));
  if (callers.join() !== HOOK) wrong.push("the PDF is asked in " + JSON.stringify(callers));
  if ((hook.match(/bulletinCompare\.pdf\(/g) || []).length !== 1) wrong.push("the hook asks for the PDF in more than one place");
  if (!/\.blob\(\)/.test(hook)) wrong.push("the hook does not read the answer as a blob");
  if (!/URL\.createObjectURL\(/.test(hook) || !/URL\.revokeObjectURL\(/.test(hook)) wrong.push("the hook does not make and revoke an object URL");
  const effects = [...hook.matchAll(/\}\s*,\s*\[([^\]]*)\]\s*\)\s*;/g)].map((m) => m[1].split(",").map((s) => s.trim()).filter(Boolean).sort().join(","));
  if (effects.length !== 1 || !/^bulletinId,\w+$/.test(effects[0]) || /rule|page|refresh/i.test(effects[0])) wrong.push("the read's effect is keyed on [" + effects.join("] [") + "], not the bulletin and Try again's count alone");
  if (/\bsetInterval\b|\bsetTimeout\b/.test(hook)) wrong.push("the hook holds a timer");
  if (!/(['"]#page=['"]\s*\+\s*page\b|#page=\$\{page\})/.test(pdf)) wrong.push("the PDF's URL carries no #page=N");
  const frame = pdf.match(/<iframe\b[^>]*>/);
  if (!frame) wrong.push("no iframe");
  else {
    if (!/\bkey=\{ruleId\}/.test(frame[0])) wrong.push("the iframe is not made anew per opened rule (no key={ruleId})");
    const before = pdf.slice(Math.max(0, pdf.indexOf(frame[0]) - 160), pdf.indexOf(frame[0]));
    if (!/inPage/.test(before)) wrong.push("the iframe is not held to a browser with a PDF viewer");
  }
  const link = pdf.match(/<a\b[^>]*target=["']_blank["'][^>]*>/);
  if (!link) wrong.push("no open-in-new-tab link");
  else {
    const before = pdf.slice(Math.max(0, pdf.indexOf(link[0]) - 160), pdf.indexOf(link[0]));
    if (/inPage\s*&&/.test(before)) wrong.push("the new-tab link stands only where the PDF draws in the page");
  }
  if (!/useBulletinPdf\(\s*bulletinId\s*\)/.test(view)) wrong.push("the root does not key the PDF on the picked bulletin");
  const refresh = view.match(/function refresh\s*\([^)]*\)\s*\{([\s\S]*?)\n  \}/);
  if (refresh && /retryPdf|\.pdf\(/.test(refresh[1])) wrong.push("Refresh reads the PDF again");
  if (wrong.length) return broken(wrong.slice(0, 4).join("; "));
  return held("one PDF read keyed on [" + effects[0] + "], a blob URL made and revoked, an iframe keyed per rule at #page=N where a viewer stands, the new-tab link in every browser");
});
