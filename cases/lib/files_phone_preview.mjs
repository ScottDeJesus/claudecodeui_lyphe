// files_phone_preview.mjs — what the four Files-preview layout cases (cases/filespreview/) share: one walk of the live cloudcli app that
// opens a file through the Files tab's row press (the registry's open-file move) at one size, waits for the press to settle, and reads
// the geometry of the preview region, the tree pane, the strip of folders and the preview header in the page itself.
//   walkFile(file, out) -> {phone, desktop} (the readings) | {verdict: "broken"|"cannotRun", why}   phone is 390x844, desktop 1440x900
//   MARKDOWN, TEXT   absolute paths of two committed files of this repo, which the strip's repository holds
//   placeOf(reading) the words a BROKEN line gives the preview's place
// Nothing is written: the walk presses rows, reads the page and keeps no picture.
import path from "node:path";
import { fileURLToPath } from "node:url";

import { webWalk } from "./web_walk.mjs";

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const MARKDOWN = path.join(REPO, "ATLAS.md");
export const TEXT = path.join(REPO, "walk", "samples", "notes.txt");
export const SIZES = { phone: { width: 390, height: 844 }, desktop: { width: 1440, height: 900 } };
export const SETTLE_MS = 800;
const lastLine = (s) => (String(s || "").trim().split("\n").filter(Boolean).pop() || "").slice(0, 300);

// Runs in the page. Every number is CSS px.
function readGeometry() {
  const box = (el) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right), w: Math.round(b.width), h: Math.round(b.height) };
  };
  const shown = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
  // The part of el the reader can see: its box cut by the screen and by every ancestor that clips it.
  const seen = (el) => {
    const b = el.getBoundingClientRect();
    let top = Math.max(b.top, 0);
    let bottom = Math.min(b.bottom, window.innerHeight);
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      if (getComputedStyle(p).overflowY === "visible") continue;
      const q = p.getBoundingClientRect();
      top = Math.max(top, q.top);
      bottom = Math.min(bottom, q.bottom);
    }
    return Math.max(0, Math.round(bottom - top));
  };
  const region = document.querySelector('[aria-label="File preview"]');
  const tree = document.querySelector('section[aria-label="Project files"]');
  const strip = document.querySelector('[role="group"][aria-label="Folders"]');
  const edit = region && region.querySelector('button[aria-label="Edit file"]');
  const download = region && [...region.querySelectorAll("button")].find((b) => /Download/.test(b.textContent || ""));
  const tabs = region ? [...region.querySelectorAll('[role="tablist"]')] : [];
  const label = region && [...region.querySelectorAll("span")].find((s) => /^Preview$/i.test((s.textContent || "").trim()));
  const rows = [label, edit, download, ...tabs].filter(shown).map(box);
  return {
    vw: window.innerWidth,
    vh: window.innerHeight,
    region: box(region),
    regionSeen: region && shown(region) ? seen(region) : 0,
    tree: box(tree),
    treeShown: shown(tree),
    strip: box(strip),
    edit: shown(edit),
    download: shown(download),
    tabs: tabs.filter(shown).length,
    label: shown(label),
    headerSpread: rows.length ? Math.max(...rows.map((r) => r.bottom)) - Math.min(...rows.map((r) => r.top)) : null,
  };
}
const READ = "async ({ page }) => { await page.waitForTimeout(" + SETTLE_MS + "); return page.evaluate(" + readGeometry.toString() + "); }";

/** One walk of both sizes: {phone, desktop} readings on success, else {verdict, why} for the case to end with. */
export async function walkFile(file, out) {
  const walk = { app: "cloudcli", sizes: ["desktop", "phone"], timeout_ms: 200000, steps: [{ open: "file-preview", with: { file } }, { step: "reading", run: READ }] };
  const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), env: { WEB_WALK_OUT: out }, timeoutMs: 240000 });
  if (ran.error) return { verdict: "broken", why: "web-walk run did not end: " + ran.error.message };
  const a = ran.answer;
  if (!a) return { verdict: "broken", why: "web-walk run answered no JSON (exit " + ran.status + "): " + lastLine(ran.stderr || ran.stdout) };
  if (a.fault === "app-down" || a.fault === "sign-in") return { verdict: "cannotRun", why: "the dev app could not be opened: " + String(a.summary || a.fault).slice(0, 240) };
  const failed = Array.isArray(a.failed) ? a.failed : [];
  if (failed.length) return { verdict: "broken", why: path.basename(file) + " did not open in the Files preview: " + failed[0].variant + " step " + failed[0].step + ": " + String(failed[0].why || "").slice(0, 220) };
  const read = a.read ? a.read.reading : undefined;
  const all = read && typeof read === "object" ? ("vw" in read ? [read] : Object.values(read)) : [];
  const found = {};
  for (const [name, size] of Object.entries(SIZES)) found[name] = all.find((r) => r && r.vw === size.width && r.vh === size.height);
  const missing = Object.entries(found).filter(([, r]) => !r).map(([name]) => name);
  if (missing.length) return { verdict: "cannotRun", why: "the walk read no geometry at " + missing.join(", ") + ": " + JSON.stringify(a.read || null).slice(0, 200) };
  return found;
}

export const placeOf = (r) => (r.region ? "preview top " + r.region.top + " of " + r.vh + ", " + r.regionSeen + " px showing" : "no File preview region drawn");