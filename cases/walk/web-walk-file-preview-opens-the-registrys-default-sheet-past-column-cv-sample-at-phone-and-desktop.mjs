// protects: walk/screens.toml, walk/app.mjs, walk/samples/, /home/lyphe/.claude/hooks/web_walk/apps.toml, /home/lyphe/.claude/hooks/web_walk/node/steps.mjs
// writes: none
//
// A walk can picture card c-2683's sheet in the live Files preview with no setup (card c-2685). The registry's default
// file for cloudcli is the committed sample walk/samples/sheet-past-column-cv.xlsx, whose sheet's range starts past
// column CV. A walk {open: file-preview} with no `with` opens it through the Files tab at 1440x900 and 390x844 and sees each
// of the sample's cell texts and its column letters. The case reads the sample with the repo's xlsx, so a changed sample is
// judged by what it holds. Every picture and report goes under this case's scratch folder, removed at the end.
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { webWalk } from "../lib/web_walk.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SAMPLE = path.join(REPO, "walk", "samples", "sheet-past-column-cv.xlsx");
const PREFIX = "case-walk-file-preview-sample-";
const lastLine = (s) => (String(s || "").trim().split("\n").filter(Boolean).pop() || "").slice(0, 300);

function sampleOf() {
  const X = createRequire(path.join(REPO, "package.json"))("xlsx");
  const wb = X.readFile(SAMPLE);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const range = X.utils.decode_range(sheet["!ref"]);
  const texts = Object.keys(sheet).filter((k) => k[0] !== "!" && String(sheet[k].v ?? "").trim()).map((k) => String(sheet[k].v).trim());
  const letters = [];
  for (let c = range.s.c; c <= range.e.c; c++) letters.push(X.utils.encode_col(c));
  return { ref: sheet["!ref"], firstCol: range.s.c, texts, letters };
}

runCase(async () => {
  if (!existsSync(SAMPLE)) return broken("walk/samples/sheet-past-column-cv.xlsx is not on disk");
  let s;
  try {
    s = sampleOf();
  } catch (error) {
    return cannotRun("the repo's xlsx would not read the sample: " + String(error && error.message || error).split("\n")[0]);
  }
  if (s.firstCol < 100) return broken("the sample's range " + s.ref + " starts inside A:CV, not past column CV");
  if (!s.texts.length || s.texts.length > 12 || s.letters.length > 6) return broken("the sample " + s.ref + " is not a small sheet the preview can show whole (" + s.texts.length + " cells)");
  const out = mkdtempSync(path.join(os.tmpdir(), PREFIX));
  try {
    const env = { WEB_WALK_OUT: out };
    const steps = [{ open: "file-preview" }, { see: s.texts }];
    for (const letter of s.letters) steps.push({ see: { text: letter, exact: true } });
    steps.push({ shot: "sheet" });
    const walk = { app: "cloudcli", sizes: ["desktop", "phone"], timeout_ms: 200000, steps };
    const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), env, timeoutMs: 240000 });
    if (ran.error) return broken("web-walk run did not end: " + ran.error.message);
    const a = ran.answer;
    if (!a) return broken("web-walk run answered no JSON (exit " + ran.status + "): " + lastLine(ran.stderr || ran.stdout));
    if (a.fault === "app-down" || a.fault === "sign-in") return cannotRun("the dev app could not be opened: " + String(a.summary || a.fault).slice(0, 240));
    const failed = Array.isArray(a.failed) ? a.failed : [];
    if (!a.ok || failed.length) {
      const first = failed[0] ? failed[0].variant + " step " + failed[0].step + ": " + String(failed[0].why || "").slice(0, 220) : "";
      return broken("file-preview with the registry's default file failed: " + (first || String(a.summary || "").slice(0, 300)));
    }
    return held("file-preview opened the default sample (" + s.ref + ") at 1440x900 and 390x844 showing " + s.texts.length + " cells under " + s.letters.join(", "));
  } finally {
    if (path.basename(out).startsWith(PREFIX)) rmSync(out, { recursive: true, force: true });
  }
});