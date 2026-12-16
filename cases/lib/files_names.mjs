// files_names.mjs — what the three Files-names cases (cases/filespreview/) share: one walk of the live cloudcli app that opens each of
// the four sample files (text, image, PDF, sheet) through the Files tab's open-file move and reads, in the page, the names the folder
// listing and the preview header give — whole, or cut.
//   walkNames(out) -> {phone, desktop} each {vw, vh, files: {<name>: {listing, header}}} | {verdict: "broken"|"cannotRun", why}
//   NAMES, LONG       the four sample names; the 25-character one
//   cutOf(reading)    the words that say what an element's name does not show, or "" when whole
// Nothing of the app is written. The cases take turns through the lock the other Files cases use (case-files-preview.lock) and share
// one reading for two minutes while no source of the file manager has changed, both under the system temp folder.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { webWalk } from "./web_walk.mjs";
import { REPO, SIZES } from "./files_phone_preview.mjs";

export const NAMES = ["notes.txt", "image.png", "page.pdf", "sheet-past-column-cv.xlsx"];
export const LONG = NAMES[3];
const lastLine = (s) => (String(s || "").trim().split("\n").filter(Boolean).pop() || "").slice(0, 300);

// Runs in the page. Every number is CSS px. An element "cuts" its name when the text runs past its own box (an ellipsis or a clip) or past
// the screen, or when a line clamp hides lines.
function readNames(names) {
  const innermost = (root, name) => {
    let found = null;
    for (const el of root.querySelectorAll("*")) {
      if (!(el.textContent || "").includes(name)) continue;
      if (!found || found.contains(el)) found = el;
    }
    return found;
  };
  const look = (el, clip) => {
    if (!el) return null;
    const b = el.getBoundingClientRect();
    const c = clip.getBoundingClientRect();
    return {
      shown: el.getClientRects().length > 0,
      sideCut: el.scrollWidth - el.clientWidth > 1,
      lineCut: el.scrollHeight - el.clientHeight > 1,
      pastClip: b.right > c.right + 1 || b.left < c.left - 1,
      pastScreen: b.right > window.innerWidth + 1 || b.left < -1,
    };
  };
  const section = document.querySelector('section[aria-label="Folder contents"]');
  const region = document.querySelector('[aria-label="File preview"]');
  const files = {};
  for (const name of names) {
    const row = section && [...section.querySelectorAll("button")].find((b) => (b.textContent || "").includes(name));
    const dl = region && region.querySelector('button[aria-label="Download"]');
    let header = dl;
    while (header && header.parentElement !== region) header = header.parentElement;
    const edit = region && region.querySelector('button[aria-label="Edit file"]');
    const box = (el) => (el && el.getClientRects().length ? { right: Math.round(el.getBoundingClientRect().right), left: Math.round(el.getBoundingClientRect().left) } : null);
    files[name] = {
      listing: row ? look(innermost(row, name), row) : null,
      header: header
        ? { named: (header.textContent || "").includes(name), name: look(innermost(header, name), header), download: box(dl), edit: box(edit), sideScroll: header.scrollWidth - header.clientWidth > 1 }
        : null,
    };
  }
  return { vw: window.innerWidth, vh: window.innerHeight, files };
}

export function cutOf(el) {
  if (!el) return "its name is not on screen at all";
  if (!el.shown) return "its name is not drawn";
  const why = [];
  if (el.sideCut) why.push("the name runs past its own box (an ellipsis)");
  if (el.lineCut) why.push("lines of the name are hidden");
  if (el.pastClip) why.push("the name runs past its row");
  if (el.pastScreen) why.push("the name runs off the screen");
  return why.join(", ");
}

async function walkOnce(out) {
  const abs = NAMES.map((n) => path.join(REPO, "walk", "samples", n));
  const steps = [];
  abs.forEach((file, i) => {
    steps.push({ open: "file-preview", with: { file } });
    steps.push({ step: "read" + i, run: "async ({ page }) => { await page.waitForTimeout(800); return page.evaluate(" + readNames.toString() + ", " + JSON.stringify([NAMES[i]]) + "); }" });
  });
  const walk = { app: "cloudcli", sizes: ["desktop", "phone"], timeout_ms: 270000, steps };
  const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), env: { WEB_WALK_OUT: out }, timeoutMs: 280000 });
  if (ran.error) return { verdict: "broken", why: "web-walk run did not end: " + ran.error.message };
  const a = ran.answer;
  if (!a) return { verdict: "broken", why: "web-walk run answered no JSON (exit " + ran.status + "): " + lastLine(ran.stderr || ran.stdout) };
  if (a.fault === "app-down" || a.fault === "sign-in") return { verdict: "cannotRun", why: "the dev app could not be opened: " + String(a.summary || a.fault).slice(0, 240) };
  const failed = Array.isArray(a.failed) ? a.failed : [];
  if (failed.length) return { verdict: "broken", why: "a sample did not open in the Files preview: " + failed[0].variant + " step " + failed[0].step + ": " + String(failed[0].why || "").slice(0, 220) };
  const found = {};
  for (const [size, dims] of Object.entries(SIZES)) {
    found[size] = { vw: dims.width, vh: dims.height, files: {} };
    NAMES.forEach((n, i) => {
      const read = a.read && a.read["read" + i];
      const all = read && typeof read === "object" ? ("vw" in read ? [read] : Object.values(read)) : [];
      const mine = all.find((r) => r && r.vw === dims.width && r.vh === dims.height);
      if (mine && mine.files && mine.files[n]) found[size].files[n] = mine.files[n];
    });
    if (Object.keys(found[size].files).length < NAMES.length) return { verdict: "cannotRun", why: "the walk read too few samples at " + size + ": " + JSON.stringify(a.read || null).slice(0, 200) };
  }
  return found;
}

const LOCK = path.join(os.tmpdir(), "case-files-preview.lock");
const WAIT_MS = 270000;
const REUSE_MS = 120000;
const TRIES = 3;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reached = (why) => !/was not reached|waitFor: Timeout|app could not be opened/.test(String(why));

function holderAlive() {
  let pid = NaN;
  try {
    pid = Number.parseInt(fs.readFileSync(path.join(LOCK, "pid"), "utf8"), 10);
  } catch {
    return Date.now() - fs.statSync(LOCK).mtimeMs < 20000;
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
    // already taken down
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

/** One walk of both sizes, taking turns: {phone, desktop} readings on success, else {verdict, why} for the case to end with. */
export async function walkNames(out) {
  if (!(await takeTurn())) return { verdict: "cannotRun", why: "another Files walk held the dev app for over " + WAIT_MS / 1000 + " s" };
  try {
    const stamp = path.join(os.tmpdir(), "case-files-preview-names.json");
    const source = newestSource();
    try {
      const saved = JSON.parse(fs.readFileSync(stamp, "utf8"));
      if (saved.source === source && Date.now() - saved.at < REUSE_MS && saved.read.phone && saved.read.desktop) return saved.read;
      fs.rmSync(stamp, { force: true });
    } catch {
      // no reading kept, or a half-written one: walk
    }
    let got;
    for (let attempt = 1; attempt <= TRIES; attempt += 1) {
      got = await walkOnce(out);
      if (!got.verdict || reached(got.why)) break;
      await sleep(5000 * attempt);
    }
    if (got.verdict && !reached(got.why)) return { verdict: "cannotRun", why: "the Files screen was not reached in " + TRIES + " tries, so no name was measured: " + String(got.why).slice(0, 200) };
    if (!got.verdict) fs.writeFileSync(stamp, JSON.stringify({ source, at: Date.now(), read: got }));
    return got;
  } finally {
    giveTurn();
  }
}
