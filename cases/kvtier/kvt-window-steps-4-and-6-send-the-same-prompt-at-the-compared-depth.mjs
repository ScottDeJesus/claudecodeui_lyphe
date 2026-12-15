// protects: rust/kv-tier/src/bin/kvt-window/qwen.rs
// writes: none
// 6-compare judges step 4's 100000-token record against step 6's, so both runs must send the same prompt there:
// when step 6 plants the needle sentence near the start, step 4's text carries it too (planted, not asked).
// Read-only: reads the needle argument of the 4-depth and 6-depth measure_server calls in qwen.rs.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const FILE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../rust/kv-tier/src/bin/kvt-window/qwen.rs");

function needleArg(src, step) {
  const m = src.match(new RegExp("measure_server\\(([^;]*?)\"" + step + "\"([^;]*?)\\)\\?", "s"));
  if (!m) return null;
  const args = m[2].split(",").map((s) => s.trim()).filter(Boolean);
  return args[args.length - 1];
}

runCase(async () => {
  let src;
  try { src = fs.readFileSync(FILE, "utf8"); } catch (e) { return cannotRun("reading qwen.rs: " + e.message); }
  const off = needleArg(src, "4-depth");
  const on = needleArg(src, "6-depth");
  if (off === null || on === null) return cannotRun("qwen.rs no longer measures 4-depth and 6-depth through measure_server; rewrite this case to the new shape, same promise");
  if (off === "false" && on !== "false") return broken(`step 4 prepares its text with needle=${off}, step 6 with needle=${on}: the sentence planted at token 128 shifts step 6's 100000-token prompt, so 6-compare judges two different prompts`);
  if (off === "true" && on === "true") return broken("both steps plant and ask: step 4's last step (100000) then ends with the question, step 6's 100000 does not");
  return held(`step 4 measures with ${off}, step 6 with ${on}: the 100000-token prompts are built from the same planted text`);
});