// protects: index.html, src/
// writes: none
//
// index.html, src/**/*.{js,ts,jsx,tsx} and the @apply lines of src/**/*.css as the repo holds them → read with git grep for a whole class (after the start of a string, a space, a quote or a variant's colon) → no line spells flex-shrink[-N], flex-grow[-N], overflow-ellipsis, decoration-slice, decoration-clone or a (bg|text|border|ring|divide|placeholder)-opacity-N utility: they stay written shrink, grow, text-ellipsis, box-decoration-slice/clone and the colour's slash modifier

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const CODE = ["index.html", "src/*.js", "src/*.ts", "src/*.jsx", "src/*.tsx"];
const BEFORE = "(^|[ \"'\x60:])";
const AFTER = "([- \"'\x60]|$)";
const OLD = BEFORE + "(flex-shrink|flex-grow|overflow-ellipsis|decoration-slice|decoration-clone)" + AFTER;
const OPACITY = BEFORE + "(bg|text|border|ring|divide|placeholder)-opacity-[0-9]+";
const OLD_TOKEN = /^(flex-shrink(-\d+)?|flex-grow(-\d+)?|overflow-ellipsis|decoration-slice|decoration-clone|(bg|text|border|ring|divide|placeholder)-opacity-\d+)$/;

/** git grep -nE over the paths: {lines} ([] when nothing matches), or {error}. */
function gitGrep(pattern, paths) {
  const run = spawnSync("git", ["grep", "-nE", pattern, "--", ...paths], { cwd: REPO, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (run.status === 1) return { lines: [] };
  if (run.status !== 0) return { error: "git grep exited " + run.status + ": " + String(run.stderr || run.error || "").trim().slice(0, 160) };
  return { lines: run.stdout.split("\n").filter(Boolean) };
}

runCase(async () => {
  const old = gitGrep(OLD, CODE);
  const opacity = gitGrep(OPACITY, CODE);
  const apply = gitGrep("@apply", ["src/*.css"]);
  const failed = [old, opacity, apply].find((r) => r.error);
  if (failed) return cannotRun(failed.error);
  const applied = apply.lines.filter((line) => {
    const words = line.slice(line.indexOf("@apply") + 6).split(";")[0].split(/\s+/);
    return words.some((word) => OLD_TOKEN.test(word.replace(/^.*:/, "").replace(/^!|!$/g, "")));
  });
  const hits = [...old.lines, ...opacity.lines, ...applied];
  if (hits.length) return broken(hits.length + " line(s) still spell an old class, first: " + hits.slice(0, 3).map((h) => h.slice(0, 110)).join(" | "));
  return held("no line of index.html or src/**/*.{js,ts,jsx,tsx} spells an old class, nor any of the " + apply.lines.length + " @apply lines of src/**/*.css");
});
