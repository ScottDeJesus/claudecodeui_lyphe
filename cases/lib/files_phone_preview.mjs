// files_phone_preview.mjs — what the four Files-preview layout cases (cases/filespreview/) share: one walk of the live cloudcli app that
// opens a file through the Files tab's row press (the registry's open-file move) at one size, waits for the press to settle, and reads
// the geometry of the preview region, the tree pane, the strip of folders and the preview header in the page itself.
//   walkFile(file, out) -> {phone, desktop} (the readings) | {verdict: "broken"|"cannotRun", why}   phone is 390x844, desktop 1440x900
//   MARKDOWN, TEXT   absolute paths of two committed files of this repo, which the strip's repository holds
//   placeOf(reading) the words a BROKEN line gives the preview's place
// Nothing of the app is written: the walk presses rows, reads the page and keeps no picture. The cases take turns through a lock
// directory and share one reading per file for two minutes, both under the system temp folder (case-files-preview*): an out-of-date
// reading is removed by the next walk, the lock by the case that took it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { webWalk } from "./web_walk.mjs";

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const MARKDOWN = path.join(REPO, "CONTRIBUTING.md");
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

/** One walk of both sizes, as it stands: {phone, desktop} readings on success, else {verdict, why} for the case to end with. */
async function walkOnce(file, out) {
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

// The runner starts four of these cases at once, and four walks (eight browsers) at once leave the dev app's API unanswered: the
// Files screen is then never reached and every case read BROKEN on a layout nobody measured (card-b-153-c-2789 rounds 1 and 2).
// So the walks take turns under one lock, the reading of the page is shared for REUSE_MS between the cases that ask for the same
// file while no source of the file manager has changed, a screen that was not reached is tried again, and a screen that still was
// not reached ends the case CANNOT RUN: nothing of the layout was measured.
const LOCK = path.join(os.tmpdir(), "case-files-preview.lock");
const WAIT_MS = 270000;
const REUSE_MS = 120000;
const TRIES = 3;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function holderAlive() {
  let pid = NaN;
  try {
    pid = Number.parseInt(fs.readFileSync(path.join(LOCK, "pid"), "utf8"), 10);
  } catch {
    return Date.now() - fs.statSync(LOCK).mtimeMs < 20000; // a holder that has not written its pid yet
  }
  if (!Number.isInteger(pid) || pid <= 1) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function takeTurn() {
  const until = Date.now() + WAIT_MS;
  while (Date.now() < until) {
    try {
      fs.mkdirSync(LOCK);
      fs.writeFileSync(path.join(LOCK, "pid"), String(process.pid));
      return true;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      try {
        if (!holderAlive()) {
          fs.rmSync(path.join(LOCK, "pid"), { force: true });
          fs.rmdirSync(LOCK);
        }
      } catch {
        // another waiter took it down first
      }
      await sleep(1000);
    }
  }
  return false;
}

function giveTurn() {
  fs.rmSync(path.join(LOCK, "pid"), { force: true });
  try {
    fs.rmdirSync(LOCK);
  } catch {
    // already taken down by a waiter that found this holder gone
  }
}

function newestSource() {
  const dir = path.join(REPO, "src", "modules", "file-manager");
  let newest = fs.statSync(fileURLToPath(import.meta.url)).mtimeMs;
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, entry.name);
      if (entry.isDirectory()) walk(p);
      else newest = Math.max(newest, fs.statSync(p).mtimeMs);
    }
  };
  walk(dir);
  return newest;
}

const reached = (why) => !/was not reached|waitFor: Timeout|app could not be opened/.test(String(why));

/** One walk of both sizes, taking turns: {phone, desktop} readings on success, else {verdict, why} for the case to end with. */
export async function walkFile(file, out) {
  if (!(await takeTurn())) return { verdict: "cannotRun", why: "another Files walk held the dev app for over " + WAIT_MS / 1000 + " s" };
  try {
    const stamp = path.join(os.tmpdir(), "case-files-preview-" + path.basename(file) + ".json");
    const source = newestSource();
    try {
      const saved = JSON.parse(fs.readFileSync(stamp, "utf8"));
      if (saved.source === source && Date.now() - saved.at < REUSE_MS && saved.read.phone && saved.read.desktop) return saved.read;
      fs.rmSync(stamp, { force: true }); // out of date: the next lines walk again
    } catch {
      // no reading kept, or a half-written one: walk
    }
    let got;
    for (let attempt = 1; attempt <= TRIES; attempt += 1) {
      got = await walkOnce(file, out);
      if (!got.verdict || reached(got.why)) break;
      await sleep(5000 * attempt);
    }
    if (got.verdict && !reached(got.why)) return { verdict: "cannotRun", why: "the Files screen was not reached in " + TRIES + " tries, so no layout was measured: " + String(got.why).slice(0, 200) };
    if (!got.verdict) fs.writeFileSync(stamp, JSON.stringify({ source, at: Date.now(), read: got }));
    return got;
  } finally {
    giveTurn();
  }
}

export const placeOf = (r) => (r.region ? "preview top " + r.region.top + " of " + r.vh + ", " + r.regionSeen + " px showing" : "no File preview region drawn");