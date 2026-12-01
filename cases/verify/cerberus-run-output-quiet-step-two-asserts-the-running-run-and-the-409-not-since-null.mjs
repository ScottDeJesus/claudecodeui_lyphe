// With .verify/cerberus-run-output-quiet.sh as the fix leaves it → its step-2 block (echo "== 2." up to echo "== 3.") and header item 2 are read → a step-2 line asserts .run != null and .run.result == null with no .since == null assert, a line asserts the second press answers 409 (or CERBERUS_RUN_ACTIVE) and exits 1 otherwise, no step-2 echo or header-item line still says the need has no since or since null, and the file parses under bash -n.
//
// protects: .verify/cerberus-run-output-quiet.sh
// writes: none
import { broken, held, runCase } from "../lib/case.mjs";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const REPO = "/home/lyphe/.claude/claudecodeui_lyphe";
const HARNESS = ".verify/cerberus-run-output-quiet.sh";
// A line that still tells the reader the need has no since: "no since", "no \x60since\x60", "since null", "since is still null".
const STALE = /no \x60?since\x60?|since\x60? (?:is )?(?:still )?null/i;
const SAW = 120;

const cut = (line) => line.trim().slice(0, SAW);
const isEcho = (line) => /^\s*echo /.test(line);

runCase(async () => {
  const abs = path.join(REPO, HARNESS);
  if (!fs.existsSync(abs)) return broken(HARNESS + " is gone");
  const lines = fs.readFileSync(abs, "utf8").split("\n");
  const from = lines.findIndex((l) => /^echo "== 2\./.test(l));
  const to = lines.findIndex((l) => /^echo "== 3\./.test(l));
  if (from < 0 || to <= from) return broken(HARNESS + ": its step 2 block (echo \"== 2.\" up to echo \"== 3.\") is not there");
  const code = lines.slice(from, to).filter((l) => !l.trim().startsWith("#"));
  const parts = [];
  const sinceAssert = code.find((l) => /\.since\s*==\s*null/.test(l));
  if (sinceAssert) parts.push("step 2 still asserts .since == null (" + cut(sinceAssert) + ")");
  if (!code.some((l) => /\.run\s*!=\s*null/.test(l) && /\.run\.result\s*==\s*null/.test(l))) parts.push("no step-2 line asserts .run != null and .run.result == null");
  if (!code.some((l) => /409|CERBERUS_RUN_ACTIVE/.test(l) && /exit 1/.test(l) && !isEcho(l))) parts.push("the second press is not asserted: no step-2 line checks 409 or CERBERUS_RUN_ACTIVE and exits 1");
  const h2 = lines.findIndex((l) => /^#\s+2\.\s/.test(l));
  const h3 = lines.findIndex((l) => /^#\s+3\.\s/.test(l));
  const header = h2 >= 0 && h3 > h2 ? lines.slice(h2, h3) : [];
  const said = [...header, ...code.filter(isEcho)].filter((l) => STALE.test(l));
  if (said.length) parts.push(said.length + " line(s) of step 2 or its header item still say the need has no since (" + cut(said[0]) + ")");
  const syntax = spawnSync("bash", ["-n", abs], { encoding: "utf8" });
  if (syntax.status !== 0) parts.push("it does not parse: " + (syntax.stderr || "").split("\n")[0]);
  if (parts.length) return broken(HARNESS + ": " + parts.join("; "));
  return held(HARNESS + " step 2 asserts the running run (.run != null, .run.result == null) and the 409 of a second press, with no since == null and no line saying the need has no since");
});
