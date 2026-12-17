// protects: server/modules/lean-context/index.ts, server/index.ts, src/shared/api.ts
// writes: none
//
// The four lines are exported from the barrel word for word (UPSTREAM may be the string with <origin> or a function of the
// origin); createLeanContextModule is called in server/index.ts within a few lines of createCodeModeModule(); api.ts holds
// api.leanContext.reading naming GET /api/lean-context/reading with provider, model and sessionId. Files read as text, the
// barrel imported; nothing run, nothing written.

import { readFileSync } from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { LINES } from "../lib/lean_module.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");

runCase(async () => {
  const wrong: string[] = [];
  let lean: any;
  try {
    lean = await import("../../server/modules/lean-context/index.ts");
  } catch (error) {
    wrong.push(`the lean-context barrel will not load: ${String((error as Error)?.message ?? error).split("\n")[0]}`);
  }
  if (lean) {
    for (const [name, want] of [["DOWN_LINE", LINES.DOWN], ["REMOTE_LINE", LINES.REMOTE], ["MODEL_LINE", LINES.MODEL]] as const) {
      if (lean[name] !== want) wrong.push(`${name} reads ${JSON.stringify(lean[name])}, not the designed line`);
    }
    const origin = "https://gateway.example.net";
    const up = lean.UPSTREAM_LINE;
    const got = typeof up === "function" ? up(origin) : typeof up === "string" ? up.replace("<origin>", origin) : undefined;
    if (got !== LINES.UPSTREAM.replace("<origin>", origin)) wrong.push(`UPSTREAM_LINE gave ${JSON.stringify(got)}, not the designed line naming its origin`);
    if (typeof lean.createLeanContextModule !== "function") wrong.push("the barrel exports no createLeanContextModule");
  }

  const entry = readFileSync(path.join(ROOT, "server/index.ts"), "utf8").split("\n");
  const call = entry.findIndex((line) => /\bcreateLeanContextModule\(\s*app\s*\)/.test(line) && !/^\s*(\/\/|import)/.test(line));
  const code = entry.findIndex((line) => /\bcreateCodeModeModule\(\)/.test(line) && !/^\s*(\/\/|import)/.test(line));
  if (call < 0) wrong.push("server/index.ts never calls createLeanContextModule(app)");
  else if (code >= 0 && Math.abs(call - code) > 12) wrong.push(`createLeanContextModule(app) stands ${Math.abs(call - code)} lines from createCodeModeModule()`);
  if (!entry.some((line) => /^import .*createLeanContextModule.*lean-context/.test(line))) wrong.push("server/index.ts does not import createLeanContextModule from the lean-context module");

  const api = readFileSync(path.join(ROOT, "src/shared/api.ts"), "utf8");
  const at = api.search(/\bleanContext\s*:/);
  if (at < 0) wrong.push("src/shared/api.ts has no leanContext group");
  else {
    const block = api.slice(at, at + 900);
    if (!/reading/.test(block) || !block.includes("/api/lean-context/reading")) wrong.push("api.leanContext has no reading calling /api/lean-context/reading");
    for (const word of ["provider", "model", "sessionId"]) if (!block.includes(word)) wrong.push(`api.leanContext.reading does not carry ${word}`);
  }

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the four lines read word for word from the barrel; server/index.ts calls createLeanContextModule(app) beside Code Mode's; api.leanContext.reading names the route with provider, model and sessionId");
});