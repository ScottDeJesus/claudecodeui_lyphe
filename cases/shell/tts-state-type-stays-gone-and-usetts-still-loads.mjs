// protects: src/modules/chat/hooks/useTts.ts, src/shared/types.ts
// writes: none
//
// Card "useTts.ts exports a TtsState type that nothing names, its own file included": useTts.ts:6 declared
// `export type TtsState = VoiceSnapshot['state']`, which no file named (useTts returns snap.state, typed through
// VoiceSnapshot). The card deletes the line and keeps the VoiceSnapshot import that useState<VoiceSnapshot> uses.
// This case holds that: useTts.ts declares no TtsState, no other tracked file outside cases/ names it, useTts.ts still
// imports type VoiceSnapshot and still calls useState<VoiceSnapshot>, and a signed-in page at 1440x900 and 390x844
// imports useTts.ts from the dev client and it loads exporting useTts (a type-only line has no runtime trace, so the
// page proves the module still compiles and serves). USETTS_FILE reads another copy of the source in place of the
// live useTts.ts (the page import is always the live one). A BROKEN line names each thing found wrong. Nothing is written.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const REL = "src/modules/chat/hooks/useTts.ts";
const FILE = process.env.USETTS_FILE || path.join(REPO, REL);
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

function gitGrep(args) {
  try {
    return execFileSync("git", ["grep", "-n", ...args], { cwd: REPO, encoding: "utf8" }).split("\n").filter(Boolean);
  } catch (error) {
    if (error.status === 1) return []; // git grep: no match
    throw error;
  }
}

runCase(async (t) => {
  const wrong = [];
  const said = [];
  const src = fs.readFileSync(FILE, "utf8");
  if (/\bTtsState\b/.test(src)) wrong.push("useTts.ts still names TtsState");
  const others = gitGrep(["-w", "TtsState", "--", ".", ":!cases/", ":!" + REL]);
  if (others.length) wrong.push(`TtsState named at ${others.join(", ")}`);
  if (!/import\s+type\s*\{[^}]*\bVoiceSnapshot\b[^}]*\}\s*from\s*['"]@\/shared\/types['"]/.test(src)) wrong.push("useTts.ts no longer imports type VoiceSnapshot from @/shared/types");
  if (!/useState<VoiceSnapshot>/.test(src)) wrong.push("useTts.ts no longer calls useState<VoiceSnapshot>");
  if (!/export\s+function\s+useTts\b/.test(src)) wrong.push("useTts.ts no longer declares export function useTts");
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async (p) => {
      try { return { names: Object.keys(await import(p)) }; } catch (e) { return { error: String((e && e.message) || e).slice(0, 160) }; }
    }, "/" + REL);
    if (got.error) { wrong.push(`at ${size.name} useTts.ts would not load: ${got.error}`); continue; }
    if (!got.names.includes("useTts")) wrong.push(`at ${size.name} useTts.ts loads without useTts (exports: ${got.names.join(", ")})`);
    else said.push(`${size.name}: useTts.ts loads exporting ${got.names.join(", ")}`);
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`no file names TtsState, useTts.ts keeps its VoiceSnapshot import and useState<VoiceSnapshot>, and ${said.join("; ")}`);
});
