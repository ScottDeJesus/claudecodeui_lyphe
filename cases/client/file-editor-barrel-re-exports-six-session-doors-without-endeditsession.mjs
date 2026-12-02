// protects: src/modules/file-editor/index.ts, src/modules/file-editor/utils/editSessionStore.ts, src/modules/file-editor/FileEditor.tsx, src/modules/file-manager/hooks/useEditGuard.ts
// writes: none
//
// Card "file-editor/index.ts re-exports endEditSession, which no importer of the barrel takes" (b-158 c-1777): the
// file-editor barrel re-exported endEditSession beside six other session doors, but its one caller, FileEditor.tsx,
// imports it from utils/editSessionStore directly. The card drops it from the barrel and trims the comment's
// "save/discard/end acts" to "save/discard acts". This case holds that: the barrel's editSessionStore re-export names
// exactly the six doors, no barrel line names endEditSession and the comment says "save/discard acts"; no file under
// src/ takes endEditSession through '@/modules/file-editor'; FileEditor.tsx still imports it from the store; a
// signed-in page at 1440x900 and 390x844 imports the barrel and the store from the dev client — the barrel loads with
// FileEditor and the six doors and no endEditSession, and the store still exports endEditSession. FILE_EDITOR_BARREL_FILE
// reads another copy of the barrel's source (the runtime import is always the live one). A BROKEN line names each thing
// found wrong. Nothing is written.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const FILE = process.env.FILE_EDITOR_BARREL_FILE || path.join(REPO, "src/modules/file-editor/index.ts");
const BARREL = "/src/modules/file-editor/index.ts";
const HOME = "/src/modules/file-editor/utils/editSessionStore.ts";
const SIX = ["canSaveOpenEditSession", "discardEditSession", "getEditSessionStatus", "saveOpenEditSession", "startEditSession", "useEditSessionStatus"];
const DOORS = ["FileEditor", ...SIX];
const CALLER = "src/modules/file-editor/FileEditor.tsx";
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(e.name)) out.push(p);
  }
  return out;
}

runCase(async (t) => {
  const wrong = [];
  const said = [];
  const src = fs.readFileSync(FILE, "utf8");
  const stmts = [...src.matchAll(/export\s*\{([^}]*)\}\s*from\s*['"]@\/modules\/file-editor\/utils\/editSessionStore['"]/g)];
  if (stmts.length !== 1) wrong.push(`the barrel holds ${stmts.length} editSessionStore re-exports, not one`);
  const names = stmts.flatMap((m) => m[1].split(",").map((s) => s.trim()).filter(Boolean)).sort();
  if (names.join(",") !== SIX.join(",")) wrong.push(`the barrel's store re-export names ${names.join(", ") || "nothing"}`);
  const named = src.split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => /\bendEditSession\b/.test(l));
  if (named.length) wrong.push(`barrel line ${named.map(([n]) => n).join(", ")} still names endEditSession`);
  if (/save\/discard\/end acts/.test(src)) wrong.push("the barrel's comment still says save/discard/end acts");
  else if (!/save\/discard acts/.test(src)) wrong.push("the barrel's comment no longer says save/discard acts");
  const through = walk(path.join(REPO, "src")).filter((f) => {
    const s = fs.readFileSync(f, "utf8");
    return [...s.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*['"]@\/modules\/file-editor['"]/g)].some((m) => /\bendEditSession\b/.test(m[1]));
  });
  if (through.length) wrong.push(`endEditSession taken through the barrel by ${through.map((f) => path.relative(REPO, f)).join(", ")}`);
  let cs = "";
  try { cs = fs.readFileSync(path.join(REPO, CALLER), "utf8"); } catch { wrong.push(`${CALLER} is gone`); }
  if (cs && ![...cs.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]@\/modules\/file-editor\/utils\/editSessionStore['"]/g)].some((m) => /\bendEditSession\b/.test(m[1]))) {
    wrong.push(`${CALLER} no longer imports endEditSession from the store`);
  }
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async ({ barrel, home }) => {
      const keys = async (p) => {
        try { return { names: Object.keys(await import(p)) }; } catch (e) { return { error: String((e && e.message) || e).slice(0, 160) }; }
      };
      return { w: window.innerWidth, barrel: await keys(barrel), home: await keys(home) };
    }, { barrel: BARREL, home: HOME });
    if (got.w !== size.viewport.width) wrong.push(`the page opened ${got.w} wide, not ${size.name}`);
    if (got.barrel.error) wrong.push(`at ${size.name} the barrel would not load: ${got.barrel.error}`);
    else {
      if (got.barrel.names.includes("endEditSession")) wrong.push(`at ${size.name} the barrel still exports endEditSession`);
      const lost = DOORS.filter((k) => !got.barrel.names.includes(k));
      if (lost.length) wrong.push(`at ${size.name} the barrel lost ${lost.join(", ")}`);
    }
    if (got.home.error) wrong.push(`at ${size.name} the store would not load: ${got.home.error}`);
    else if (!got.home.names.includes("endEditSession")) wrong.push(`at ${size.name} the store no longer exports endEditSession`);
    if (!got.barrel.error && !got.home.error) said.push(`${size.name}: barrel ${got.barrel.names.length} exports, store ${got.home.names.length}`);
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`the file-editor barrel re-exports the six session doors without endEditSession, its comment says save/discard acts, and FileEditor.tsx takes endEditSession from the store; ${said.join("; ")}`);
});
