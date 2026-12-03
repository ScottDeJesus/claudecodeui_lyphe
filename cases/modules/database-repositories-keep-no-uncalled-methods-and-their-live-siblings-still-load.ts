// protects: server/modules/database/repositories/kanban-questions.db.ts, server/modules/database/repositories/projects.db.ts, server/modules/database/repositories/push-subscriptions.ts, server/modules/database/repositories/sessions.db.ts
// writes: none
//
// Four repositories kept methods nothing called (card b-158-c-1783): kanban-questions' countUnanswered (its header
// said the approve gate reads an unanswered count from here; no gate does), projects' five path-keyed methods
// (getCustomProjectName, updateCustomProjectName, updateProjectIsStarred, updateProjectIsArchived, deleteProjectPath),
// push-subscriptions' removeAllForUser alias with deletePushSubscriptionsForUser behind it, and sessions'
// getSessionsByProjectPath. This case holds the cut: no repository source declares any of them; no file under server/,
// src/, shared/, scripts/ or .verify/ names one as a word; kanban-questions' header names no unanswered count; each
// live repository still loads with its live siblings (the ById project methods, the push aliases saveSubscription,
// getSubscriptions, removeSubscription, the archived and paged session reads); the signed-in app draws its frame at
// 1440x900 and then 390x844. DB_REPOS_DIR reads another copy of the four sources (the runtime import is always the
// live one). Nothing is written.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";
import { withPage } from "../lib/app.mjs";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const LIVE = path.join(REPO, "server/modules/database/repositories");
const DIR = process.env.DB_REPOS_DIR || LIVE;
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const GONE: Record<string, string[]> = {
  "kanban-questions.db.ts": ["countUnanswered"],
  "projects.db.ts": ["getCustomProjectName", "updateCustomProjectName", "updateProjectIsStarred", "updateProjectIsArchived", "deleteProjectPath"],
  "push-subscriptions.ts": ["removeAllForUser", "deletePushSubscriptionsForUser"],
  "sessions.db.ts": ["getSessionsByProjectPath"],
};
const KEPT: Record<string, string[]> = {
  "kanban-questions.db.ts": [],
  "projects.db.ts": ["updateCustomProjectNameById","updateProjectIsStarredById","updateProjectIsArchivedById","deleteProjectById"],
  "push-subscriptions.ts": ["saveSubscription", "getSubscriptions", "removeSubscription", "getPushSubscriptions", "deletePushSubscription"],
  "sessions.db.ts": ["getSessionsByProjectPathIncludingArchived", "getSessionsByProjectPathPage"],
};
const ALL = Object.values(GONE).flat();
const walk = (root: string) => fs.existsSync(root) ? (fs.readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.(ts|tsx|js|mjs|cjs)$/.test(f) && !/node_modules|dist/.test(f)).map((f) => path.join(root, f)) : [];

runCase(async (t: any) => {
  const wrong: string[] = [];
  for (const [file, gone] of Object.entries(GONE)) {
    const p = path.join(DIR, file);
    if (!fs.existsSync(p)) { wrong.push(file + " is gone"); continue; }
    const src = fs.readFileSync(p, "utf8");
    for (const n of gone) if (new RegExp("^\\s*" + n + "\\s*\\(", "m").test(src)) wrong.push(file + " still declares " + n);
    if (file === "kanban-questions.db.ts" && /unanswered count/i.test(src)) wrong.push("kanban-questions.db.ts's header still names an approve-gate unanswered count");
  }
  const named = new RegExp("\\b(" + ALL.join("|") + ")\\b");
  for (const root of ["server", "src", "shared", "scripts", ".verify"]) for (const f of walk(path.join(REPO, root))) {
    if (path.dirname(f) === LIVE && DIR !== LIVE) continue;
    const m = fs.readFileSync(f, "utf8").match(named);
    if (m) wrong.push(path.relative(REPO, f) + " names " + m[1]);
  }
  for (const [file, kept] of Object.entries(KEPT)) {
    let mod: any;
    try { mod = await import(pathToFileURL(path.join(LIVE, file)).href); } catch (e: any) { wrong.push(file + " does not load: " + String(e?.message || e).slice(0, 120)); continue; }
    const objs = Object.values(mod).filter((v: any) => v && typeof v === "object") as any[];
    const repo = objs.find((o) => kept.every((k) => typeof o[k] === "function") && Object.values(o).some((v) => typeof v === "function"));
    if (!repo) wrong.push(file + " no longer exports a repository with " + (kept.join(",") || "any method"));
  }
  const page = await withPage(t, { viewport: SIZES[0] });
  for (const viewport of SIZES) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(400);
    const drawn = await page.evaluate(() => (document.querySelector("#root")?.childElementCount || 0) + ":" + document.body.innerText.trim().length);
    const [kids, text] = drawn.split(":").map(Number);
    if (!kids || !text) wrong.push("at " + viewport.width + "x" + viewport.height + " the signed-in app draws no frame (" + drawn + ")");
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held("no repository declares or any file names the eight uncalled methods; the kanban-questions header names no unanswered count; the live siblings still load; the app draws at 1440x900 and 390x844");
});
