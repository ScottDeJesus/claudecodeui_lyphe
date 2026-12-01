// protects: src/modules/agent-launch/AgentLaunchSummarizerField.tsx, src/modules/agent-launch/AgentLaunchDefaults.tsx, src/shared/agent-launch-types.ts, src/modules/i18n/locales/en/common.json
// writes: none
//
// compaction-call-lines, phase 5 (seam E): the Summarizer field of Edit Agent Chains carries a third list, Lines effort,
// the [summarizer] lines_effort word Tool calls in brief writes its lines at, in the same grid as Model and Effort. It shows
// the census's word, and choosing another saves that one field through PUT /api/agent-launch/defaults.
//
// The census is the running server's (launch-table show, read only) with the summarizer's lines effort set to high; every
// write is answered by the page with the census it would leave (lib/agents_settings.mjs answerLaunchTable), so the
// launch-table CLI never runs. Drawn at desktop (the write) and phone width (the grid only).

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { answerLaunchTable, LAUNCH_PANEL, openAgentChains, until } from "../lib/agents_settings.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const COMMON = JSON.parse(readFileSync(path.join(REPO, "src/modules/i18n/locales/en/common.json"), "utf8"));
const WORDS = COMMON?.agentLaunch?.defaults ?? {};
const FIELD = LAUNCH_PANEL + " [data-agent-default-summarizer]";
const FROM = "high";
const TO = "medium";
const EDGE_PX = 2;

const clean = (s) => (s ?? "").replace(/\s+/g, " ").trim();

// The Settings window, opened as lib/agents_settings.mjs opens it, and waited on by the Custom compaction row: the lib's
// openAgents waits for the bug-board width row, which Settings -> Agents no longer draws.
const RAIL_SETTINGS = ':is(nav[aria-label="Views"] button[aria-label="Settings"], [data-places-rail-nav] button[data-place="settings"])';
const HOME_MENU = 'button[aria-label="Menu"]';
const SETTINGS_WINDOW = ".modal-backdrop";
const OPEN_WAIT_MS = 30000;

async function openRunnerRows(page) {
  await page.locator(RAIL_SETTINGS + ":visible, " + HOME_MENU + ":visible").first().waitFor({ timeout: OPEN_WAIT_MS });
  if ((await page.locator(RAIL_SETTINGS + ":visible").count()) > 0) {
    await page.locator(RAIL_SETTINGS + ":visible").first().click({ timeout: OPEN_WAIT_MS });
  } else {
    await page.locator(HOME_MENU + ":visible").first().click();
    await page.getByRole("menuitem", { name: "Settings", exact: true }).click({ timeout: OPEN_WAIT_MS });
  }
  const tab = page.locator(SETTINGS_WINDOW).getByRole("button", { name: "Agents", exact: true }).first();
  await tab.waitFor({ timeout: 5000 }).catch(() => undefined);
  if ((await tab.count()) > 0) await tab.click({ timeout: 10000 }).catch(() => undefined);
  await page.locator(SETTINGS_WINDOW + " [data-runner-compaction]").first().waitFor({ timeout: OPEN_WAIT_MS });
}

/** The object of the census that holds the summarizer's words, found by its summarizer_effort key. */
function holderOf(node, depth = 0) {
  if (!node || typeof node !== "object" || depth > 5) return null;
  if (!Array.isArray(node) && "summarizer_effort" in node) return node;
  for (const value of Object.values(node)) {
    const found = holderOf(value, depth + 1);
    if (found) return found;
  }
  return null;
}

function reshape(census) {
  const copy = structuredClone(census);
  const holder = holderOf(copy);
  if (holder) Object.assign(holder, { summarizer_effort: "low", summarizer_lines_effort: FROM });
  return copy;
}

function afterWrite(name, body, census) {
  if (name !== "defaults" || !census || !body || typeof body.summarizer_lines_effort !== "string") return census;
  const copy = structuredClone(census);
  const holder = holderOf(copy);
  if (holder) holder.summarizer_lines_effort = body.summarizer_lines_effort;
  return copy;
}

async function openField(t, viewport) {
  const page = await withPage(t, { viewport });
  const wire = await answerLaunchTable(page, { census: reshape, afterWrite });
  await openRunnerRows(page);
  await openAgentChains(page);
  const field = page.locator(FIELD).first();
  const drawn = await until(async () => (await field.count()) > 0, 8000);
  if (drawn) await field.scrollIntoViewIfNeeded();
  return { page, field, drawn, requests: wire.requests };
}

/** The three lists' boxes, and what is wrong with their grid at this width. */
async function gridOf(field, width, at) {
  const triggers = field.locator(".vv-select__trigger");
  const count = await triggers.count();
  if (count !== 3) return ["at " + at + " the Summarizer field draws " + count + " lists, not three"];
  const boxes = [];
  for (let i = 0; i < 3; i += 1) boxes.push(await triggers.nth(i).boundingBox());
  if (boxes.some((b) => b === null)) return ["at " + at + " a list of the Summarizer field has no box"];
  const wrong = [];
  const lefts = boxes.map((b) => Math.round(b.x));
  if (Math.max(...lefts) - Math.min(...lefts) > EDGE_PX) wrong.push("at " + at + " the three lists do not start at one edge (left " + lefts.join(", ") + ")");
  const rights = boxes.map((b) => Math.round(b.x + b.width));
  if (Math.max(...rights) > width + 1) wrong.push("at " + at + " a list runs past the screen (right " + rights.join(", ") + ")");
  return wrong;
}

runCase(async (t) => {
  const label = WORDS.summarizerLinesEffortLabel;
  if (typeof label !== "string" || label === "") return broken("en/common.json has no agentLaunch.defaults.summarizerLinesEffortLabel");
  const desk = await openField(t, { width: 1440, height: 900 });
  if (!desk.drawn) return broken("Edit Agent Chains draws no Summarizer field");
  const wrong = [];
  const fieldText = clean(await desk.field.innerText());
  if (!/Lines effort/i.test(fieldText)) wrong.push("the field does not label a list Lines effort: " + fieldText.slice(0, 160));
  wrong.push(...(await gridOf(desk.field, 1440, "1440 wide")));
  const third = desk.field.locator('.vv-select__trigger[aria-label="' + label + '"]').first();
  if ((await third.count()) === 0) return broken("the Summarizer field draws no list labelled " + label + "; " + wrong.join("; "));
  const shown = clean(await third.innerText());
  if (!shown.includes(FROM)) wrong.push("the Lines effort list shows " + shown + " over a census word of " + FROM);
  await third.click({ timeout: 10000 });
  await desk.page.getByRole("listbox").last().getByRole("option", { name: TO, exact: true }).first().click({ timeout: 10000 });
  await until(async () => desk.requests.length > 0, 8000);
  await until(async () => clean(await third.innerText()).includes(TO), 5000);
  const sent = desk.requests;
  if (sent.length !== 1 || sent[0].method !== "PUT" || sent[0].path !== "/api/agent-launch/defaults" || JSON.stringify(sent[0].body) !== JSON.stringify({ summarizer_lines_effort: TO })) {
    wrong.push("choosing " + TO + " sent " + JSON.stringify(sent) + ", not one PUT /api/agent-launch/defaults {summarizer_lines_effort: " + TO + "}");
  }
  const after = clean(await third.innerText());
  if (!after.includes(TO)) wrong.push("after the answer the list shows " + after + ", not " + TO);
  const phone = await openField(t, { width: 390, height: 844 });
  if (!phone.drawn) wrong.push("at 390 wide Edit Agent Chains draws no Summarizer field");
  else wrong.push(...(await gridOf(phone.field, 390, "390 wide")));
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("the Summarizer field draws Model, Effort and Lines effort on one edge at 1440 and 390 wide; Lines effort showed high, and choosing medium sent one PUT /api/agent-launch/defaults {summarizer_lines_effort: medium} and showed medium");
});
