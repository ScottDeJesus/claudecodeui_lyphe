// protects: /home/lyphe/.claude/ArchPulse/server.ts
// writes: none
//
// ArchPulse's server.ts production branch serving dist → its catch-all is reached for a path that carries a file
// extension (a missing /assets/ chunk) → the code before the index.html fallback answers 404 for an extension path,
// so only extensionless client routes get the app's page

import fs from "node:fs";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const SERVER = "/home/lyphe/.claude/ArchPulse/server.ts";

runCase(async () => {
  let src;
  try { src = fs.readFileSync(SERVER, "utf8"); } catch (e) { return cannotRun(SERVER + " unreadable: " + e.message); }
  const start = src.indexOf("const distPath");
  if (start < 0) return broken(SERVER + ": no production branch (const distPath) found");
  const end = src.indexOf("server.listen", start);
  const block = src.slice(start, end < 0 ? undefined : end);
  const fallback = block.search(/sendFile\([^;]*index\.html/);
  if (fallback < 0) return held(SERVER + ": the production branch sends no index.html fallback at all");
  const before = block.slice(0, fallback);
  const has404 = /\b404\b/.test(before);
  const hasExt = /extname\(|\\\./.test(before);
  if (!has404 || !hasExt)
    return broken(SERVER + ": the production catch-all sends index.html with no extension guard before it (404 " + (has404 ? "present" : "absent") + ", extension test " + (hasExt ? "present" : "absent") + ")");
  return held(SERVER + ": the production catch-all answers 404 for a path with an extension before it sends index.html");
});
