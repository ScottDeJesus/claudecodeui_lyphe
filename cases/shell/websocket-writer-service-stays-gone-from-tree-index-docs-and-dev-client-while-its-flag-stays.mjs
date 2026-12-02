// protects: server/modules/websocket/services/websocket-writer.service.ts, server/modules/websocket/MANUAL.md, docs/architecture/MANUAL.md, server/modules/websocket/services/chat-session-writer.service.ts, server/modules/providers/list/codex/codex-runtime.provider.ts
// writes: none
//
// Card "websocket-writer.service.ts: the WebSocketWriter class is never imported or constructed; chat-session-writer
// replaced it": the file is deleted, its MANUAL.md row and governs entry go, and the comments and docs stop naming the
// deleted class, while the duck-typed isWebSocketWriter flag stays (ChatSessionWriter sets it, codex-runtime reads it).
// This case holds that: the file is not on disk nor in git's index; no tracked file under server/, src/ or docs/ names
// websocket-writer or the whole word WebSocketWriter (isWebSocketWriter is a different word); ChatSessionWriter still
// sets isWebSocketWriter and codex-runtime still reads it; and a signed-in page at 1440x900 and 390x844 loads the app
// and fetches the old path from the dev client without an answer carrying "class WebSocketWriter". Nothing is written.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const GONE = "server/modules/websocket/services/websocket-writer.service.ts";
const WRITER = "server/modules/websocket/services/chat-session-writer.service.ts";
const CODEX = "server/modules/providers/list/codex/codex-runtime.provider.ts";
const MARK = "class WebSocketWriter";
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

function git(args) {
  try {
    return execFileSync("git", args, { cwd: REPO, encoding: "utf8" }).trim();
  } catch (e) {
    if (e.status === 1) return "";
    throw e;
  }
}

runCase(async (t) => {
  const wrong = [];
  const said = [];
  if (fs.existsSync(REPO + GONE)) wrong.push(`${GONE} is still on disk`);
  if (git(["ls-files", "--", GONE])) wrong.push(`git ls-files still tracks ${GONE}`);
  const naming = git(["grep", "-l", "-e", "websocket-writer", "--", "server", "src", "docs"]);
  if (naming) wrong.push(`tracked files name websocket-writer: ${naming.split("\n").slice(0, 5).join(", ")}`);
  const word = git(["grep", "-lw", "WebSocketWriter", "--", "server", "src", "docs"]);
  if (word) wrong.push(`tracked files name WebSocketWriter: ${word.split("\n").slice(0, 5).join(", ")}`);
  for (const [file, what] of [[WRITER, "sets"], [CODEX, "reads"]]) {
    const text = fs.existsSync(REPO + file) ? fs.readFileSync(REPO + file, "utf8") : "";
    if (!text.includes("isWebSocketWriter")) wrong.push(`${file} no longer ${what} isWebSocketWriter`);
  }
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async (p) => {
      const r = await fetch(p, { cache: "no-store" });
      return { status: r.status, body: await r.text() };
    }, "/" + GONE);
    if (got.body.includes(MARK)) wrong.push(`at ${size.name} the dev client answered /${GONE} ${got.status} carrying "${MARK}"`);
    said.push(`${size.name}: app loaded, old path ${got.status} without the class`);
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`no websocket-writer file on disk, in the index or named under server/src/docs, the flag kept, and ${said.join("; ")}`);
});
