// protects: src/modules/proving-views/bulletin-compare/
// writes: none
// Starting from the kit in src/shared/ui -> the Bulletin compare screens are written under
// src/modules/proving-views/bulletin-compare/ -> every import is react, react-i18next, lucide-react, src/shared/ or the
// proving-views module, no stylesheet, no bc- class, no var(-- colour, no raw button/table/input/select/textarea/progress.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const FACE = path.join(ROOT, "src/modules/proving-views");
const FOLDER = path.join(FACE, "bulletin-compare");
const LOCALES = path.join(ROOT, "src/modules/i18n/locales");
const filesUnder = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).map(String) : [])
  .filter((f) => /\.(tsx?|mjs)$/.test(f)).map((f) => path.join(dir, f));
const flat = (node, at, into) => {
  if (typeof node === "string") { into.set(at, node); return into; }
  if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) flat(v, at ? at + "." + k : k, into);
  return into;
};
const bulletinBooks = () => fs.readdirSync(LOCALES).map((l) => [l, path.join(LOCALES, l, "common.json")])
  .filter(([, f]) => fs.existsSync(f)).map(([l, f]) => [l, JSON.parse(fs.readFileSync(f, "utf8"))])
  .filter(([, j]) => j.cerberus && j.cerberus.bulletins);
const provingWords = (j) => flat(j.cerberus && j.cerberus.provingViews, "", new Map());
const codeOf = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const PACKAGES = new Set(["react", "react/jsx-runtime", "react-i18next", "lucide-react"]);
const IMPORTS = /(?:^|\n)\s*(?:import|export)\s[^'";]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|(?:^|\n)\s*import\s*['"]([^'"]+)['"]/g;
const inside = (p, dir) => p === dir || p.startsWith(dir + path.sep);

runCase(async () => {
  const files = filesUnder(FOLDER);
  if (files.length === 0) return broken("no source under src/modules/proving-views/bulletin-compare/");
  if (!fs.existsSync(path.join(FOLDER, "BulletinCompareView.tsx"))) return broken("bulletin-compare/ has no BulletinCompareView.tsx root");
  const wrong = [];
  let imports = 0;
  for (const f of files) {
    const text = fs.readFileSync(f, "utf8");
    const rel = path.relative(ROOT, f);
    for (const m of text.matchAll(IMPORTS)) {
      const spec = m[1] || m[2] || m[3];
      imports += 1;
      if (/\.(css|scss|less)$/.test(spec)) { wrong.push(rel + " imports " + spec); continue; }
      let target = null;
      if (spec.startsWith("@/")) target = path.join(ROOT, "src", spec.slice(2));
      else if (spec.startsWith(".")) target = path.resolve(path.dirname(f), spec);
      if (target === null) { if (!PACKAGES.has(spec)) wrong.push(rel + " imports package " + spec); continue; }
      if (!inside(target, path.join(ROOT, "src/shared")) && !inside(target, FACE)) wrong.push(rel + " imports " + spec);
    }
    const code = codeOf(text);
    if (/["'\s]bc-[a-z]/.test(code)) wrong.push(rel + " carries a bc- class");
    if (/var\(--/.test(code)) wrong.push(rel + " carries a var(-- colour");
    const raw = code.match(/<(button|table|input|select|textarea|progress)[\s>\/]/);
    if (raw) wrong.push(rel + " draws a raw <" + raw[1] + ">");
  }
  if (wrong.length) return broken(wrong.slice(0, 6).join("; "));
  return held(files.length + " file(s), " + imports + " import(s), all kit, shared or the face's own; no stylesheet, bc-, var(-- or raw control");
});
