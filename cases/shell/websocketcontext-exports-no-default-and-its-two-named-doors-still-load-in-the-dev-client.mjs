// protects: src/shared/context/WebSocketContext.tsx
// writes: none
//
// Card "WebSocketContext.tsx's default export (the raw context) has no importer": line 453 read
// `export default WebSocketContext`, and every consumer goes through the named useWebSocket and WebSocketProvider.
// The operator ruled the line removed (the untracked .verify probes that read .default are to stop reading it).
// This case holds that: WebSocketContext.tsx has no `export default`, still declares export const useWebSocket and
// WebSocketProvider, no tracked file outside cases/ default-imports the module, and a signed-in page at 1440x900 and
// 390x844 (withPage boots the app, which renders inside WebSocketProvider) imports the module from the dev client and
// it loads with no `default` key and with useWebSocket and WebSocketProvider. WEBSOCKET_FILE reads another copy of the
// source in place of the live file (the page import is always the live one). A BROKEN line names each thing found
// wrong. Nothing is written.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const REL = "src/shared/context/WebSocketContext.tsx";
const FILE = process.env.WEBSOCKET_FILE || path.join(REPO, REL);
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];
// A default import of the module: `import X from '…/WebSocketContext'` or `import X, { … } from …`.
const DEFAULT_IMPORT = "import[[:space:]]+[A-Za-z_$][A-Za-z0-9_$]*[[:space:]]*(,|from).*WebSocketContext['\"]";

function gitGrep(args) {
  try {
    return execFileSync("git", ["grep", "-nE", ...args], { cwd: REPO, encoding: "utf8" }).split("\n").filter(Boolean);
  } catch (error) {
    if (error.status === 1) return []; // git grep: no match
    throw error;
  }
}

runCase(async (t) => {
  const wrong = [];
  const said = [];
  const src = fs.readFileSync(FILE, "utf8");
  if (/^\s*export\s+default\b/m.test(src)) wrong.push("WebSocketContext.tsx still has an export default line");
  if (!/export\s+const\s+useWebSocket\b/.test(src)) wrong.push("WebSocketContext.tsx no longer declares export const useWebSocket");
  if (!/export\s+const\s+WebSocketProvider\b/.test(src)) wrong.push("WebSocketContext.tsx no longer declares export const WebSocketProvider");
  const importers = gitGrep([DEFAULT_IMPORT, "--", "src", "server", ":!cases/"]);
  if (importers.length) wrong.push(`the module is default-imported at ${importers.join(", ").slice(0, 160)}`);
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async (p) => {
      try { return { names: Object.keys(await import(p)) }; } catch (e) { return { error: String((e && e.message) || e).slice(0, 160) }; }
    }, "/" + REL);
    if (got.error) { wrong.push(`at ${size.name} WebSocketContext.tsx would not load: ${got.error}`); continue; }
    const lacks = ["useWebSocket", "WebSocketProvider"].filter((n) => !got.names.includes(n));
    if (got.names.includes("default")) wrong.push(`at ${size.name} the loaded module still has a default export (exports: ${got.names.join(", ")})`);
    else if (lacks.length) wrong.push(`at ${size.name} the loaded module lacks ${lacks.join(", ")} (exports: ${got.names.join(", ")})`);
    else said.push(`${size.name}: loads exporting ${got.names.join(", ")}`);
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`WebSocketContext.tsx has no default export and no file default-imports it; ${said.join("; ")}`);
});
