// protects: src/modules/chat/tools/index.ts, src/modules/chat/tools/toolOutcome.ts, src/modules/chat/hooks/useToolPermissionState.ts, src/modules/chat/tools/ContentRenderers/QuestionAnswerContent.tsx
// writes: none
//
// Card "chat/tools/index.ts re-exports permissionKey, which every caller imports from toolOutcome directly" (b-158
// c-1770): the intra-module barrel re-exported deriveToolOutcome and permissionKey from toolOutcome, but no importer of
// '@/modules/chat/tools' takes permissionKey; its callers import it from toolOutcome, its home. The card cuts the
// re-export to deriveToolOutcome. This case holds that: the barrel's toolOutcome re-export statement names exactly
// deriveToolOutcome and no barrel line names permissionKey; no file under src/ imports permissionKey through the barrel
// and both callers still import it from toolOutcome; a signed-in page at 1440x900 and 390x844 imports the barrel and
// toolOutcome.ts from the dev client — the barrel loads with its seven doors and no permissionKey, and toolOutcome
// still exports permissionKey and deriveToolOutcome. CHAT_TOOLS_BARREL_FILE reads another copy of the barrel's source
// (the runtime import is always the live one). A BROKEN line names each thing found wrong. Nothing is written.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const FILE = process.env.CHAT_TOOLS_BARREL_FILE || path.join(REPO, "src/modules/chat/tools/index.ts");
const BARREL = "/src/modules/chat/tools/index.ts";
const HOME = "/src/modules/chat/tools/toolOutcome.ts";
const DOORS = ["ToolRenderer", "SubagentPanel", "ToolErrorDisplay", "getToolConfig", "shouldHideToolResult", "ToolOutcomeBadge", "deriveToolOutcome"];
const CALLERS = ["src/modules/chat/hooks/useToolPermissionState.ts", "src/modules/chat/tools/ContentRenderers/QuestionAnswerContent.tsx"];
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
  const stmts = [...src.matchAll(/export\s*\{([^}]*)\}\s*from\s*['"]@\/modules\/chat\/tools\/toolOutcome['"]/g)];
  if (stmts.length !== 1) wrong.push(`the barrel holds ${stmts.length} toolOutcome re-exports, not one`);
  const names = stmts.flatMap((m) => m[1].split(",").map((s) => s.trim()).filter(Boolean)).sort();
  if (names.join(",") !== "deriveToolOutcome") wrong.push(`the barrel's toolOutcome re-export names ${names.join(", ") || "nothing"}`);
  const named = src.split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => /\bpermissionKey\b/.test(l));
  if (named.length) wrong.push(`barrel line ${named.map(([n]) => n).join(", ")} still names permissionKey`);
  const through = walk(path.join(REPO, "src")).filter((f) => {
    const s = fs.readFileSync(f, "utf8");
    return [...s.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*['"]@\/modules\/chat\/tools['"]/g)].some((m) => /\bpermissionKey\b/.test(m[1]));
  });
  if (through.length) wrong.push(`permissionKey taken through the barrel by ${through.map((f) => path.relative(REPO, f)).join(", ")}`);
  for (const c of CALLERS) {
    let s = "";
    try { s = fs.readFileSync(path.join(REPO, c), "utf8"); } catch { wrong.push(`${c} is gone`); continue; }
    const ok = [...s.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]@\/modules\/chat\/tools\/toolOutcome['"]/g)].some((m) => /\bpermissionKey\b/.test(m[1]));
    if (!ok) wrong.push(`${c} no longer imports permissionKey from toolOutcome`);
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
      if (got.barrel.names.includes("permissionKey")) wrong.push(`at ${size.name} the barrel still exports permissionKey`);
      const lost = DOORS.filter((k) => !got.barrel.names.includes(k));
      if (lost.length) wrong.push(`at ${size.name} the barrel lost ${lost.join(", ")}`);
    }
    if (got.home.error) wrong.push(`at ${size.name} toolOutcome would not load: ${got.home.error}`);
    else {
      const lost = ["permissionKey", "deriveToolOutcome"].filter((k) => !got.home.names.includes(k));
      if (lost.length) wrong.push(`at ${size.name} toolOutcome lost ${lost.join(", ")}`);
    }
    if (!got.barrel.error && !got.home.error) said.push(`${size.name}: barrel ${got.barrel.names.length} exports, toolOutcome ${got.home.names.length}`);
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`the chat tools barrel re-exports deriveToolOutcome alone from toolOutcome, exports no permissionKey, keeps its seven doors, and both callers take permissionKey from toolOutcome; ${said.join("; ")}`);
});
