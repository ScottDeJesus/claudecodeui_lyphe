// protects: src/modules/proving-views/index.ts, src/modules/proving-views/ProvingViews.tsx, src/modules/proving-views/ProvingTrouble.tsx, src/modules/proving-views/bulletin-compare/
// writes: none
// Starting from src/modules/proving-views/ -> the face root, ProvingTrouble and Bulletin compare are written -> the barrel
// exports the lazy ProvingViews alone; the switch draws past one row; views stay hidden in ViewBoundary; ProvingTrouble is a
// warn Banner over trouble/subject/onRetry; Bulletin compare draws it.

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

runCase(async () => {
  const wrong = [];
  const read = (p) => (fs.existsSync(path.join(FACE, p)) ? codeOf(fs.readFileSync(path.join(FACE, p), "utf8")) : null);
  const index = read("index.ts");
  if (index === null) return broken("src/modules/proving-views/index.ts is missing");
  const exported = [...index.matchAll(/export\s+(?:const|function|class|let|type|interface|default)\s*([A-Za-z0-9_]*)|export\s*\{([^}]*)\}|export\s*\*/g)].map((m) => (m[2] !== undefined ? m[2].trim() : (m[1] || "*")));
  if (exported.length !== 1 || exported[0] !== "ProvingViews") wrong.push("index.ts exports " + JSON.stringify(exported));
  if (!/ProvingViews\s*=\s*lazy\(/.test(index)) wrong.push("index.ts's ProvingViews is not lazy");
  const face = read("ProvingViews.tsx");
  if (face === null) wrong.push("ProvingViews.tsx is missing");
  else {
    if (!/PROVING_VIEWS/.test(face)) wrong.push("ProvingViews.tsx has no PROVING_VIEWS");
    for (const id of ["bulletin-compare", "codex-review", "shadow-scoreboard"]) if (!face.includes("'" + id + "'")) wrong.push("ProvingViews.tsx's row type lacks " + id);
    if (!/PROVING_VIEWS\.length\s*(>\s*1|>=\s*2)[\s\S]{0,200}SegmentedControl/.test(face)) wrong.push("the SegmentedControl is not drawn only past one row");
    if (!/hidden=\{/.test(face) || !/<ViewBoundary/.test(face)) wrong.push("views are not kept hidden inside ViewBoundary");
  }
  const trouble = read("ProvingTrouble.tsx");
  if (trouble === null) wrong.push("ProvingTrouble.tsx is missing");
  else {
    if (!/trouble\s*:\s*AffectedAreasTrouble/.test(trouble)) wrong.push("ProvingTrouble's trouble is not AffectedAreasTrouble");
    if (!/subject\s*:/.test(trouble) || !/onRetry\s*:/.test(trouble)) wrong.push("ProvingTrouble lacks subject or onRetry");
    if (!/tone=["']warn["']/.test(trouble)) wrong.push("ProvingTrouble's Banner is not warn");
  }
  const bc = filesUnder(FOLDER);
  if (bc.length === 0) wrong.push("no source under bulletin-compare/");
  else if (!bc.some((f) => /<ProvingTrouble[\s>\/]/.test(codeOf(fs.readFileSync(f, "utf8"))))) wrong.push("no Bulletin compare screen draws ProvingTrouble");
  if (wrong.length) return broken(wrong.slice(0, 6).join("; "));
  return held("index.ts exports the lazy ProvingViews alone; the face, its trouble banner and Bulletin compare's use of it stand");
});
