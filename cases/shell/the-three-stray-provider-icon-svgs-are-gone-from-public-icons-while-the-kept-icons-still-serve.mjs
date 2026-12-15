// protects: public/icons/claude-ai-icon.svg, public/icons/codex-white.svg, public/icons/cursor-white.svg, public/icons/codex.svg, public/icons/cursor.svg, public/manifest.json
// writes: none
//
// Card "Stray provider icon SVGs in public/icons that nothing names": claude-ai-icon.svg, codex-white.svg and cursor-white.svg
// were upstream leftovers (the provider logos live in the code since 7bed675ad). This case holds that they are gone: not
// tracked, not on disk, not served by the app's dev server at /icons/<name> as an image, and named by no request the signed-in
// page makes at 1440x900 or 390x844. The operator ruled codex.svg and cursor.svg stay, so they must still be tracked and
// serve as SVG; every icon the manifest names must still serve as an image. Nothing is written.
//
// To see it fail: it reads BROKEN naming each stray path while the three files exist. Never set anything in a runner.
//
// Run: node cases/shell/the-three-stray-provider-icon-svgs-are-gone-from-public-icons-while-the-kept-icons-still-serve.mjs
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runCase, held, broken, cannotRun } from "../lib/case.mjs";
import { withPage } from "../lib/app.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const STRAY = ["claude-ai-icon.svg", "codex-white.svg", "cursor-white.svg"].map((n) => "public/icons/" + n);
const KEPT = ["codex.svg", "cursor.svg"].map((n) => "public/icons/" + n);
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];
const isImage = (res) => /^image\//.test(res.headers()["content-type"] || "");

await runCase(async (t) => {
  const wrong = [];
  const ls = spawnSync("git", ["-C", REPO, "ls-files", "-z", "public/icons"], { encoding: "utf8", timeout: 30000 });
  if (ls.status !== 0) return cannotRun("git ls-files exited " + ls.status + " — " + (ls.stderr || "").trim());
  const tracked = new Set(ls.stdout.split("\0").filter(Boolean));
  for (const rel of STRAY) {
    if (tracked.has(rel)) wrong.push(rel + ": git still tracks it");
    if (fs.existsSync(path.join(REPO, rel))) wrong.push(rel + ": still on disk");
  }
  for (const rel of KEPT) {
    if (!tracked.has(rel)) wrong.push(rel + ": the operator ruled it stays, but git no longer tracks it");
  }
  let manifest;
  try { manifest = JSON.parse(fs.readFileSync(path.join(REPO, "public/manifest.json"), "utf8")); }
  catch (e) { return cannotRun("public/manifest.json unreadable — " + e.message); }
  const manifestIcons = (manifest.icons || []).map((i) => i.src).filter(Boolean);
  if (!manifestIcons.length) return cannotRun("public/manifest.json names no icons");

  const said = [];
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const origin = new URL(page.url()).origin;
    const asked = [];
    page.on("request", (req) => asked.push(req.url()));
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => undefined);
    for (const rel of STRAY) {
      const url = origin + "/" + rel.replace(/^public\//, "");
      const res = await page.request.get(url, { failOnStatusCode: false });
      if (isImage(res)) wrong.push(size.name + ": " + url + " still answers " + res.status() + " as " + res.headers()["content-type"]);
    }
    for (const rel of KEPT) {
      const url = origin + "/" + rel.replace(/^public\//, "");
      const res = await page.request.get(url, { failOnStatusCode: false });
      if (res.status() !== 200 || !/svg/.test(res.headers()["content-type"] || "")) wrong.push(size.name + ": " + url + " no longer answers as an SVG (" + res.status() + ")");
    }
    for (const src of manifestIcons) {
      const res = await page.request.get(new URL(src, origin).href, { failOnStatusCode: false });
      if (res.status() !== 200 || !isImage(res)) wrong.push(size.name + ": manifest icon " + src + " answers " + res.status());
    }
    for (const rel of STRAY) {
      const base = path.basename(rel);
      for (const u of asked) if (u.includes(base)) wrong.push(size.name + ": the page itself asked for " + u);
    }
    said.push(size.name + " checked " + STRAY.length + " stray paths, " + KEPT.length + " kept SVGs, " + manifestIcons.length + " manifest icons");
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("the three stray icons are untracked, off disk and not served; codex.svg, cursor.svg and the manifest icons still serve — " + said.join("; "));
});
