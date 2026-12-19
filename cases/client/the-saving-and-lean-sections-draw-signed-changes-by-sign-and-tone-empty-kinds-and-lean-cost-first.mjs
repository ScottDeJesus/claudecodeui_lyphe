// THE TWO SECTIONS ON SCREEN (analytics-for-saving-mode-and-lean). The signed-in Analytics page is served both sections' answers as
// fixtures (the routes fulfilled in the page, nothing read from the house), each judged at desktop and at phone width:
// - Usage-saving mode (drawn as paired bars, one row per kind: [data-pair-row], its chart in [data-saving-part="cost"] then the small
//   multiples in [data-saving-part="detail"]): the feature and card kinds have no single-session build and each says "no
//   single-session build yet" beside the ordinary baseline's figures, with no change toned; the inline kind's signed changes
//   ([data-change-words]) each carry their + or − in their words and a tone (the row's data-change-tone saving | extra | even) that
//   agrees with the sign, so the colour is never the only telling; a plain line ([data-saving-fairness]) says the comparison is
//   per file the design names.
// - Lean context: the first part of the section is the cost comparison (data-lean-part="cost"), what was freed comes after it; with
//   the service down, one line ([data-lean-service="down"]) says so and the cost comparison is still drawn.
// Neither panel scrolls sideways. The Analytics place is opened as walk/screens.toml opens it (the places rail's insights button,
// then the Analytics tab) at a desk's width, with the section chosen the way the panel keeps a choice (localStorage analytics-view);
// the phone's look is the same panel at a phone's width.
//
// protects: src/modules/analytics/, src/modules/i18n/locales/en/common.json
// writes: none

import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const HOME_PATH = "/home";
const PLACE = "insights";
const DAYS = 30;
const VIEW_KEY = "analytics-view";
const OPEN_TIMEOUT_MS = 25000;
// A resize re-lays the panel out over a frame or two; its figures are read after it settles.
const SETTLE_MS = 500;
const SIZES = [
  { name: "desktop", viewport: { width: 1440, height: 900 } },
  { name: "phone", viewport: { width: 390, height: 844 } },
];
const STATES = [{ id: "saving-mode", service: null }, { id: "lean-context", service: "up" }, { id: "lean-context", service: "down" }];
const SAVING_ROUTE = /\/api\/analytics\/saving-mode(\?|$)/;
const LEAN_ROUTE = /\/api\/analytics\/lean-context(\?|$)/;
const NO_SINGLE = /no single-session builds? yet/i;
const SIGNED = /([+−-])\s?(\d+(?:\.\d+)?)/;
const SIGN_OF_TONE = { extra: "+", saving: "−" };
const PERCENT_SLACK = 0.6;
const ONE_LINE_MAX = 200;
const SAW_ROWS = 6;
const INLINE_CHANGES = { tokens_read: ["saving", 30], tokens_written: ["extra", 12.5], cost_usd: ["saving", 18.2], wall_s: ["extra", 40], cost_per_file: ["saving", 10.1] };
// The charts in document order: the cost chart, then the small multiples, each keyed by the figure it draws.
const SAVING_CHARTS = { cost: ["cost_usd"], detail: ["cost_per_file", "tokens_read", "tokens_written", "wall_s"] };
const LEAN_CHARTS = ["cost_usd", "re_reading", "fresh_reading", "written"];
const LEAN_CHANGES = { cost_usd: ["extra", 13.5], re_reading: ["saving", 37.5], fresh_reading: ["extra", 50] };
const EMPTY_ARM = { builds: 0, tokens_read: null, tokens_cached: null, tokens_written: null, cost_usd: null, wall_s: null, cost_per_file: null };
const NO_CHANGE = { tokens_read: null, tokens_cached: null, tokens_written: null, cost_usd: null, wall_s: null, cost_per_file: null };

const now = () => Math.floor(Date.now() / 1000);
const flat = (text) => String(text ?? "").replace(/\s+/g, " ").slice(0, 160);

// Feature and card have no single-session build; inline has one, with a signed change on every figure.
function savingAnswer() {
  const at = now();
  const build = (name, kind, arm, cost) => ({
    name, kind, arm, chain: null, model: arm === "single" ? "opus" : null, files: 9, tokens_read: 2940000, tokens_cached: 2100000, tokens_written: 50625,
    gate_cost: arm === "single" ? { scenarios: 0.3, build: 1.1, review: 0.5, docs: 0.2, other: cost - 2.1 } : null,
    cost_usd: cost, wall_s: 7560, cost_per_file: cost / 9, band_cost_per_file: arm === "single" ? 0.278 : null,
    sent_back: arm === "single" ? 1 : null, compacted: arm === "single" ? true : null, finished_at: at - 3600, band: 0, cost_basis: "tally",
  });
  return {
    days: DAYS,
    generated_at: at,
    since: at - DAYS * 86400,
    records_from: null,
    bands: [{ from: 1, to: 9 }, { from: 10, to: 19 }, { from: 20, to: 37 }, { from: 38, to: null }],
    left_out: { no_record: 0, other_provider: 0, unreadable: 0 },
    launches: { tally: 4, priced: 0 },
    kinds: [
      { kind: "feature", single: EMPTY_ARM, ordinary: { builds: 6, tokens_read: 4200000, tokens_cached: 3000000, tokens_written: 61000, cost_usd: 4.12, wall_s: 5400, cost_per_file: 0.31 }, change: NO_CHANGE },
      { kind: "card", single: EMPTY_ARM, ordinary: { builds: 4, tokens_read: 1300000, tokens_cached: 900000, tokens_written: 22000, cost_usd: 1.37, wall_s: 2100, cost_per_file: 0.28 }, change: NO_CHANGE },
      {
        kind: "inline",
        single: { builds: 1, tokens_read: 2940000, tokens_cached: 2100000, tokens_written: 50625, cost_usd: 2.29, wall_s: 7560, cost_per_file: 0.25 },
        ordinary: { builds: 5, tokens_read: 4200000, tokens_cached: 3000000, tokens_written: 45000, cost_usd: 2.8, wall_s: 5400, cost_per_file: 0.278 },
        change: { tokens_read: -30, tokens_cached: -30, tokens_written: 12.5, cost_usd: -18.2, wall_s: 40, cost_per_file: -10.1 },
      },
    ],
    builds: [
      build("Build a cut feature in one session", "inline", "single", 2.29),
      build("Tidy the board filters", "inline", "ordinary", 2.8),
      build("Show the cache figures", "feature", "ordinary", 4.12),
      build("Fix the stuck card", "card", "ordinary", 1.37),
    ],
  };
}

function leanAnswer(service) {
  const up = service === "up";
  const chat = (title, turns, freed, stored, fetches, share) => ({
    chat: title.toLowerCase().replace(/\W+/g, "-"), title, model: "claude-opus-5-5", turns, cost_usd: 0.42, freed_tokens: up ? freed : null, items_stored: up ? stored : null,
    fetches: up ? fetches : null, returned_share: up ? share : null,
  });
  return {
    days: DAYS,
    generated_at: now(),
    since: now() - DAYS * 86400,
    service,
    ordinary_chats: 10,
    unread: 0,
    models: [{
      model: "claude-opus-5-5",
      lean: { chats: 2, turns: 80, re_reading: 50000, fresh_reading: 9000, written: 800, cost_usd: 0.42 },
      ordinary: { chats: 10, turns: 400, re_reading: 80000, fresh_reading: 6000, written: 820, cost_usd: 0.37 },
      change: { re_reading: -37.5, fresh_reading: 50, written: -2.4, cost_usd: 13.5 },
    }],
    chats: [chat("Tidy the board filters", 50, 120000, 35, 6, 0.08), chat("Read the spike notes", 30, 90000, 25, 3, 0.05)],
    totals: up ? { chats: 2, freed_tokens: 210000, items_stored: 60, fetches: 9, returned_share: 0.07 } : null,
  };
}

// Opens the Analytics place fresh at a desk's width with `id` as the kept choice; null when its panel stands, else the verdict.
async function openSection(page, id) {
  await page.setViewportSize(SIZES[0].viewport);
  await page.goto(new URL(HOME_PATH, page.url()).href, { waitUntil: "domcontentloaded" });
  const place = page.locator(`[data-places-rail-nav] [data-place="${PLACE}"]`).filter({ visible: true }).first();
  try {
    await place.waitFor({ state: "visible", timeout: OPEN_TIMEOUT_MS });
  } catch {
    return cannotRun(`the places rail's ${PLACE} button did not show at ${HOME_PATH} within ${OPEN_TIMEOUT_MS} ms`);
  }
  await page.evaluate(([key, value]) => window.localStorage.setItem(key, value), [VIEW_KEY, JSON.stringify({ section: id, days: DAYS })]);
  await place.click();
  const tab = page.getByRole("tab", { name: "Analytics" }).filter({ visible: true }).first();
  try {
    await tab.waitFor({ state: "visible", timeout: OPEN_TIMEOUT_MS });
  } catch {
    return cannotRun(`Insights drew no Analytics tab within ${OPEN_TIMEOUT_MS} ms`);
  }
  await tab.click();
  return standingPanel(page, id);
}

// null when the panel stands on `id` with its section drawn, else the verdict saying what stood instead.
async function standingPanel(page, id) {
  try {
    await page.waitForSelector(`[data-analytics-panel="${id}"] [data-analytics-section]`, { timeout: OPEN_TIMEOUT_MS });
    return null;
  } catch {
    const shown = await page.evaluate(() => {
      const panel = document.querySelector("[data-analytics-panel]");
      if (panel === null) return null;
      return { id: panel.getAttribute("data-analytics-panel"), frame: panel.querySelector("[data-analytics-frame]")?.getAttribute("data-analytics-frame") ?? null };
    });
    if (shown === null) return cannotRun(`no Analytics panel stood within ${OPEN_TIMEOUT_MS} ms`);
    if (shown.id !== id) return broken(`the Analytics panel opened ${shown.id} when ${id} was chosen: no ${id} section is registered`);
    return broken(`the ${id} section stood ${shown.frame ?? "undrawn"} with its answer served, never drawn`);
  }
}

async function factsOf(page, id) {
  return page.evaluate(({ panelId, savingCharts, leanCharts }) => {
    const panel = document.querySelector(`[data-analytics-panel="${panelId}"]`);
    // Every row of every paired-bar chart under `root`, each keyed by the figure its chart (in document order) draws.
    const rowsOf = (root, figures) => [...root.querySelectorAll("[data-pair-bars]")].flatMap((chart, at) => [...chart.querySelectorAll("[data-pair-row]")].map((row) => {
      const words = row.querySelector("[data-change-words]");
      return {
        row: row.getAttribute("data-pair-row"), key: figures[at], tone: row.getAttribute("data-change-tone"), whole: row.innerText,
        text: words === null ? "" : (words.textContent ?? "").trim(), has: words !== null, shown: words !== null && words.getClientRects().length > 0,
      };
    }));
    const kinds = {};
    const cost = panel.querySelector('[data-saving-part="cost"]');
    const detail = panel.querySelector('[data-saving-part="detail"]');
    const saving = [...(cost === null ? [] : rowsOf(cost, savingCharts.cost)), ...(detail === null ? [] : rowsOf(detail, savingCharts.detail))];
    for (const kind of ["feature", "card", "inline"]) {
      const lead = saving.find((each) => each.row === kind && each.key === "cost_usd");
      kinds[kind] = lead === undefined ? null : { text: lead.whole, changes: saving.filter((each) => each.row === kind && each.has) };
    }
    const leanCost = panel.querySelector('[data-lean-part="cost"]');
    const down = panel.querySelector('[data-lean-service="down"]');
    return {
      kinds,
      fairness: panel.querySelector("[data-saving-fairness]")?.innerText.trim() ?? null,
      parts: [...panel.querySelectorAll("[data-lean-part]")].map((each) => each.getAttribute("data-lean-part")),
      costChanges: leanCost === null ? [] : rowsOf(leanCost, leanCharts).filter((each) => each.has),
      down: down === null ? null : { text: down.innerText.trim(), shown: down.getClientRects().length > 0 },
      overflow: panel.scrollWidth - panel.clientWidth,
    };
  }, { panelId: id, savingCharts: SAVING_CHARTS, leanCharts: LEAN_CHARTS });
}

function judgeToned(where, change) {
  if (!change.shown) return [`${where} ${change.key} change is not shown`];
  const signed = SIGNED.exec(change.text);
  if (change.tone === "even") return signed && Number(signed[2]) > 0 ? [`${where} ${change.key} reads "${change.text}" toned even`] : [];
  const sign = SIGN_OF_TONE[change.tone];
  if (sign === undefined) return [`${where} ${change.key} change is toned ${JSON.stringify(change.tone)}, not saving, extra or even`];
  const said = signed === null ? null : signed[1] === "+" ? "+" : "−";
  return said === sign ? [] : [`${where} ${change.key} change reads "${change.text}" toned ${change.tone}: its sign is not in its words`];
}

function judgeExpected(where, changes, expected) {
  const wrong = [];
  for (const [key, [tone, percent]] of Object.entries(expected)) {
    const change = changes.find((each) => each.key === key);
    if (change === undefined) { wrong.push(`${where} draws no ${key} change`); continue; }
    const signed = SIGNED.exec(change.text);
    if (change.tone !== tone || signed === null || Math.abs(Number(signed[2]) - percent) > PERCENT_SLACK) wrong.push(`${where} ${key} change reads "${change.text}" toned ${change.tone}, not ${tone} at ${percent}%`);
  }
  return wrong;
}

function judgeSaving(facts) {
  const wrong = [];
  for (const [kind, baseline] of [["feature", "4.12"], ["card", "1.37"]]) {
    const block = facts.kinds[kind];
    if (block === null) { wrong.push(`no ${kind} row in the cost chart ([data-pair-row="${kind}"])`); continue; }
    if (!NO_SINGLE.test(block.text)) wrong.push(`the ${kind} row does not say "no single-session builds yet": ${flat(block.text)}`);
    if (!block.text.includes(baseline)) wrong.push(`the ${kind} row does not show the ordinary baseline's $${baseline}`);
    const toned = block.changes.filter((change) => change.tone === "saving" || change.tone === "extra");
    if (toned.length > 0) wrong.push(`the ${kind} row tones ${toned.length} changes with no single-session build to compare`);
  }
  const inline = facts.kinds.inline;
  if (inline === null) wrong.push('no inline row in the cost chart ([data-pair-row="inline"])');
  else {
    for (const change of inline.changes) wrong.push(...judgeToned("inline", change));
    wrong.push(...judgeExpected("the inline rows", inline.changes, INLINE_CHANGES));
  }
  if (facts.fairness === null || !/\bfiles?\b/i.test(facts.fairness)) wrong.push(`no plain per-file line ([data-saving-fairness]): ${flat(facts.fairness)}`);
  if (facts.overflow > 1) wrong.push(`the saving panel scrolls sideways by ${facts.overflow}px`);
  return wrong;
}

function judgeLean(facts, service) {
  const wrong = [];
  if (facts.parts[0] !== "cost") wrong.push(`the Lean section's first part is ${JSON.stringify(facts.parts[0] ?? null)}, not the cost comparison (parts: ${facts.parts.join(", ")})`);
  for (const change of facts.costChanges) wrong.push(...judgeToned("lean cost", change));
  wrong.push(...judgeExpected("the Lean cost comparison", facts.costChanges, LEAN_CHANGES));
  if (service === "up") {
    if (facts.parts.indexOf("freed") < 1) wrong.push(`what was freed is not drawn after the cost comparison (parts: ${facts.parts.join(", ")})`);
    if (facts.down !== null) wrong.push(`the service answered yet the section says "${flat(facts.down.text)}"`);
  } else if (facts.down === null || !facts.down.shown) wrong.push('with the service down the section draws no [data-lean-service="down"] line');
  else if (facts.down.text === "" || facts.down.text.includes("\n") || facts.down.text.length > ONE_LINE_MAX) wrong.push(`the service-down words are not one line: ${flat(facts.down.text)}`);
  if (facts.overflow > 1) wrong.push(`the Lean panel scrolls sideways by ${facts.overflow}px`);
  return wrong;
}

runCase(async (t) => {
  const page = await withPage(t, { viewport: SIZES[0].viewport });
  let lean = leanAnswer("up");
  const fulfil = (route, section, data) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ section, days: DAYS, data }) });
  await page.route(SAVING_ROUTE, (route) => fulfil(route, "saving-mode", savingAnswer()));
  await page.route(LEAN_ROUTE, (route) => fulfil(route, "lean-context", lean));
  const wrong = [];
  for (const state of STATES) {
    if (state.service !== null) lean = leanAnswer(state.service);
    const refused = await openSection(page, state.id);
    if (refused !== null) return refused;
    for (const size of SIZES) {
      await page.setViewportSize(size.viewport);
      await page.waitForTimeout(SETTLE_MS);
      const gone = await standingPanel(page, state.id);
      if (gone !== null) return gone;
      const facts = await factsOf(page, state.id);
      const lines = state.id === "saving-mode" ? judgeSaving(facts) : judgeLean(facts, state.service);
      const where = state.service === null ? size.name : `${size.name}, service ${state.service}`;
      wrong.push(...lines.map((line) => `${where}: ${line}`));
    }
  }
  if (wrong.length > 0) return broken(wrong.slice(0, SAW_ROWS).join("; "));
  return held("desktop and phone: empty kinds said beside the baseline, every change signed in words and toned to match, the per-file line, Lean cost first and the down line beside a standing comparison");
});
