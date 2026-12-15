// An expired confirmation is lapsed on the run sheet, and never counted Confirmed. A run whose armed walk holds one grant
// past its expires_at, neither consumed nor revoked, is opened in the Uploads view's run sheet: After the run draws it as
// `data-upload-confirmation="expired"` with neither "Waiting for the press" nor "It stands until", and the head's
// "How far this upload got" stops at Walked (`data-uploads-stage="1"`). The engine refuses a press on such a grant
// (/opt/shadow-connector/core/upload_engine/grants/store.py: consumed_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()).
// A control run whose grant expires tomorrow still reads "standing", "Waiting for the press", stage 2. Both are judged at
// 1440x900 and 390x844. The client wire's UploadConfirmation doc names the expiry (read from disk).
// The overview, the run read, its events, its stream and the feed are this case's own stand-ins; nothing is written.
//
// protects: src/modules/upload-runs/RunAfter.tsx, src/modules/upload-runs/RunSheetHead.tsx, src/shared/upload-runs-types.ts
// writes: none

import fs from "node:fs";

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const WAIT_MS = 30000;
const DAY_MS = 86400000;
// Read off src/ and the live page 2026-12-14: the rail, the home's Menu and its Cerberus entry.
const CERBERUS = ':is(nav[aria-label="Views"] button[aria-label="Cerberus"], [data-places-rail-nav] button[data-place="cerberus"])';
const HOME_MENU = 'button[aria-label="Menu"]';
const MENU_ENTRY = ':is([role="menu"], [role="dialog"]) :is(button, [role="menuitem"])';
const TYPES = new URL("../../src/shared/upload-runs-types.ts", import.meta.url);
const LAPSED = "cafe0000e001"; // 12 lowercase hex, as every run's session_id is
const STANDING = "cafe0000e002";

const iso = (ms) => new Date(ms).toISOString();

function summary(sid, now) {
  return {
    session_id: sid, account_id: "case-account", dry_run: false, imported: false, job_id: `case-job-${sid}`,
    upload_type: "initial", archetype: "case_flow", customer_name: `Case ${sid}`, project_number: null, job_label: null,
    generated_by: "eis:case", invocation_id: null, claude_session_id: null, model: null,
    started_at: iso(now - 2 * DAY_MS), ended_at: iso(now - 2 * DAY_MS + 60000), state: "ended", ending: "completed",
    stop_reason: null, stopped_by: null, terminal_reason: "success", rc: 0, stderr_head: null,
    counts: { turns: 1, tool_calls: 1, asked: 0, answers: 0, quiet: 0, rate_limited: 0, stream_errors: 0, events: 0, events_dropped: 0 },
    walks: { total: 1, armed: 1, bumpy: 0, halted: 0 }, verdict: "clean", tone: "positive", reasons: [],
  };
}

function whole(sid, now, expiresAt) {
  const walk = `${sid}-walk`;
  return {
    run: summary(sid, now),
    walks: [{ id: walk, archetype: "case_flow", variant: null, mode: "armed", armed: true, outcome: "completed", bumpy: false,
      refused_count: 0, generated_by: "eis:case", created_at: iso(now - 2 * DAY_MS), updated_at: iso(now - 2 * DAY_MS), cleared_at: null, steps: [] }],
    after: [{ grant_id: `${sid}-grant`, walk_id: walk, action_type: "press", confirmed_by: "eis:case", confirmed_at: iso(now - 2 * DAY_MS + 120000),
      granted_via: "eis_app", expires_at: iso(expiresAt), revoked_at: null, revoke_reason: null, bookkeeping_revoke: false,
      consumed_at: null, consumed_by_run_id: null, expired: expiresAt < now }],
    presses: [],
  };
}

function overview(url, now) {
  const days = Number(new URL(url).searchParams.get("days") ?? 30);
  const type = (upload_type) => ({ upload_type, clean: upload_type === "initial" ? 2 : 0, hiccups: 0, live: 0, trend: null, last_at: null });
  return {
    generated_at: iso(now), window: { days, from: iso(now - days * DAY_MS), to: iso(now) },
    filters: { by: null, tests: 0, account: null }, live: null, types: [type("initial"), type("final")],
    runs: [summary(STANDING, now), summary(LAPSED, now)], truncated: false, people: [{ generated_by: "eis:case", runs: 2 }], accounts: ["case-account"],
  };
}

async function openUploads(page) {
  await page.locator(`${CERBERUS}:visible, ${HOME_MENU}:visible`).first().waitFor({ timeout: WAIT_MS });
  if ((await page.locator(`${CERBERUS}:visible`).count()) > 0) {
    await page.locator(`${CERBERUS}:visible`).first().click({ timeout: WAIT_MS });
  } else {
    await page.locator(`${HOME_MENU}:visible`).first().click();
    await page.locator(MENU_ENTRY, { hasText: /^\s*Cerberus\s*$/ }).first().click({ timeout: WAIT_MS });
  }
  await page.getByRole("tab", { name: "Uploads", exact: true }).click({ timeout: WAIT_MS });
}

/** One run's sheet at one size: its stage, its one confirmation's state and words. */
async function sheetOf(t, size, sid) {
  const now = Date.now();
  const expiresAt = sid === LAPSED ? now - DAY_MS : now + DAY_MS;
  const page = await withPage(t, { viewport: size });
  const asked = [];
  page.on("request", (request) => { const u = new URL(request.url()); if (u.pathname.startsWith("/api/upload-runs")) asked.push(u.pathname); });
  const json = (body) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.pathname === "/api/upload-runs/overview", (route) => route.fulfill(json(overview(route.request().url(), now))));
  await page.route((url) => url.pathname === "/api/upload-runs/feed", (route) => route.fulfill({ status: 200, contentType: "text/event-stream", body: "retry: 600000\n\n" }));
  await page.route((url) => url.pathname.startsWith("/api/upload-runs/runs/"), (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === `/api/upload-runs/runs/${sid}`) return route.fulfill(json(whole(sid, now, expiresAt)));
    if (path.endsWith("/stream")) return route.fulfill({ status: 410, contentType: "application/json", body: JSON.stringify({ error: "not_live" }) });
    if (path.endsWith("/events")) return route.fulfill(json({ events: [], next: null }));
    return route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
  await openUploads(page);
  const row = page.locator(`li[data-upload-run="${sid}"] button`).first();
  try {
    await row.waitFor({ timeout: WAIT_MS });
  } catch {
    return { missing: `the run row ${sid} never showed in the Uploads list` };
  }
  // A type tile of the overview can stand over the list where a pointer would land; the row's own click is what opens it.
  await row.evaluate((button) => button.click());
  const stageEl = page.locator(`[data-uploads-stage]`).first();
  const entry = page.locator(`[data-upload-confirmation]`).first();
  try {
    await stageEl.waitFor({ timeout: WAIT_MS });
    await entry.waitFor({ timeout: WAIT_MS });
  } catch {
    const shown = (await page.locator('[role="dialog"], [data-uploads-sheet-head]').first().innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 900);
    return { missing: `the sheet of ${sid} drew no stage strip or no confirmation line (asked: ${[...new Set(asked)].join(", ")}; shown: ${shown})` };
  }
  return {
    stage: await stageEl.getAttribute("data-uploads-stage"),
    state: await entry.getAttribute("data-upload-confirmation"),
    text: (await entry.innerText()).replace(/\s+/g, " ").trim(),
  };
}

runCase(async (t) => {
  const fails = [];
  const source = fs.readFileSync(TYPES, "utf8");
  const typeAt = source.indexOf("export type UploadConfirmation =");
  const docStart = source.lastIndexOf("/**", typeAt);
  const doc = typeAt < 0 || docStart < 0 ? "" : source.slice(docStart, typeAt);
  if (!/expir|laps/i.test(doc)) fails.push("src/shared/upload-runs-types.ts: UploadConfirmation's doc names no expiry");
  for (const size of SIZES) {
    const at = `${size.width}x${size.height}`;
    const lapsed = await sheetOf(t, size, LAPSED);
    if (lapsed.missing) return broken(`${at}: ${lapsed.missing}`);
    if (lapsed.state !== "expired" || /Waiting for the press|It stands until/.test(lapsed.text)) {
      fails.push(`RunAfter.tsx at ${at}: expired grant reads "${lapsed.state}"${/Waiting for the press/.test(lapsed.text) ? " (Waiting for the press)" : ""}, want "expired"`);
    }
    if (lapsed.stage !== "1") fails.push(`RunSheetHead.tsx at ${at}: expired grant lights stage ${lapsed.stage}, want 1`);
    const standing = await sheetOf(t, size, STANDING);
    if (standing.missing) return broken(`${at}: ${standing.missing}`);
    if (standing.state !== "standing" || !/Waiting for the press/.test(standing.text)) {
      fails.push(`RunAfter.tsx at ${at}: unexpired grant reads "${standing.state}", want "standing"`);
    }
    if (standing.stage !== "2") fails.push(`RunSheetHead.tsx at ${at}: unexpired grant lights stage ${standing.stage}, want 2`);
  }
  if (fails.length > 0) return broken(fails.join("; "));
  return held("at 1440x900 and 390x844 an expired grant reads expired at stage 1, an unexpired one standing at stage 2, and UploadConfirmation's doc names the expiry");
});