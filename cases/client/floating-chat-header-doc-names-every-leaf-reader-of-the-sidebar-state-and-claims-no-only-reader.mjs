// protects: src/modules/project-workspace/FloatingChatHeader.tsx
// writes: none
// The promise: FloatingChatHeader's doc comment tells the truth about who reads the sidebar state. It claims no
// "only reader", names every other leaf that calls useProjectSidebarState( (measured on src, never a fixed list),
// and keeps the design rule: WorkspaceFrame, the shell and the door never subscribe — and no WorkspaceFrame file does.
import { runCase, held, broken } from "../lib/case.mjs";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const REL = "src/modules/project-workspace/FloatingChatHeader.tsx";
const DEFINER = "src/modules/project-workspace/context/ProjectsStateContext.tsx";
const HEADER = process.env.FLOATING_HEADER_FILE || path.join(REPO, REL);
const CALL = /\buseProjectSidebarState\(/;

function walk(dir, out) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== "node_modules") walk(p, out); }
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

runCase(async () => {
  if (!existsSync(HEADER)) return broken(`${REL} is not on disk`);
  const src = readFileSync(HEADER, "utf8");
  const at = src.search(/export\s+default\s+function\s+FloatingChatHeader\b/);
  if (at < 0) return broken(`${REL}: no export default function FloatingChatHeader`);
  const open = src.lastIndexOf("/**", at);
  const close = src.indexOf("*/", open);
  if (open < 0 || close < 0 || close > at) return broken(`${REL}: no doc comment above FloatingChatHeader`);
  const doc = src.slice(open, close).replace(/^\s*\*\s?/gm, " ").replace(/\s+/g, " ");

  const readers = walk(path.join(REPO, "src"), [])
    .map((f) => path.relative(REPO, f))
    .filter((r) => r !== REL && r !== DEFINER && CALL.test(readFileSync(path.join(REPO, r), "utf8")));
  const leaves = readers.map((r) => path.basename(r).replace(/\.(ts|tsx)$/, ""));

  const wrong = [];
  if (/\bonly\s+(new\s+)?reader/i.test(doc)) wrong.push('says "only reader"');
  if (/header alone/i.test(doc)) wrong.push('says the read lives "in this small header alone"');
  const unnamed = leaves.filter((n) => !new RegExp(`\\b${n}\\b`).test(doc));
  if (unnamed.length) wrong.push(`does not name the leaf reader(s) ${unnamed.join(", ")}`);
  if (!/WorkspaceFrame/.test(doc) || !/never subscribe/i.test(doc)) wrong.push('no longer says WorkspaceFrame, the shell and the door "never subscribe"');
  const frameReaders = readers.filter((r) => /WorkspaceFrame/.test(path.basename(r)));
  if (frameReaders.length) wrong.push(`WorkspaceFrame reads the sidebar state: ${frameReaders.join(", ")}`);

  if (wrong.length) return broken(`${REL}: doc comment ${wrong.join("; ")}`);
  return held(`${REL}: names ${leaves.length} other leaf reader(s) (${leaves.join(", ")}), no "only" claim, frame/shell/door never subscribe`);
});