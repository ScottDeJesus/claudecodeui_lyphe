// The kit's KeyValueList label column takes a width (card: field names in the bulletin comparison panel wrap onto two lines).
// Bulletin compare's entry side lists the fifteen fields of a bulletin rule under the page's own labels (DEADLINE TYPE, WINDOW
// (HRS), PRE-APPROVAL?, SCOPE PREDICATE ...), and the R&D candidate's opening lists its facts (SPIKE DIRECTORY, REJECTED BECAUSE,
// LAUNCHED FROM ...); in the kit's fixed 78 px column they broke onto two lines. EntrySide, CandidateOpening's desk pane and its
// plate are mounted from the live dev client's own modules (Vite, the app's React and i18n) into a 360 px side, each label is
// measured against its line height and its own box (wrapped = taller than 1.5 lines, cut = wider than its box), the entry's value
// column must keep 160 px, and a KeyValueList that asks for no width must keep the 78 px column every other screen has.
// Read at 1440x900 and 390x844. Nothing reaches a server beyond the page load, and nothing is written.
//
// protects: src/shared/ui/verve/astrolabe.css, src/shared/ui/KeyValueList.tsx, src/modules/proving-views/bulletin-compare/EntrySide.tsx, src/modules/rnd/CandidateOpening.tsx
// writes: none

import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const SIDE_PX = 360;
const VALUE_MIN_PX = 160;
const DEFAULT_PX = "78px";
const WAIT_MS = 20000;
const AT = "2026-12-01T00:00:00Z";

// A rule with every one of the fifteen fields filled, so no label stands beside a dash only.
const RULE = {
  id: "case-kv-rule", bulletin_id: "case-kv-bulletin", carrier_name: "Case Carrier", subject: "First notice to the adjuster",
  raw_rule_text: "The franchise must contact the adjuster within 24 hours.", stage: "intake", deadline_type: "notification",
  trigger_event: "job_received", notification_window_hours: 24, threshold_value: 2000, threshold_unit: "usd",
  window_time_basis: "clock_hours", requires_pre_approval: true, is_cadence: false, cadence_period: "daily", loss_types: ["water", "fire"],
  scope_predicate: { loss: "water" }, confidence: 0.91, source_page: 2, is_active: true, needs_review: false, rejected: false,
  source_context: { matched: false, window: "", strategy: "fallback_raw" }, verdict: null,
};
// A rejected candidate that went through a spike launched from a chat and came back with a verdict and a directory.
const CANDIDATE = {
  name: "case-kv-probe", title: "A probe candidate", what: "What it is.", why: "Why it might help.", question: "Does it hold?",
  source_url: "https://example.com/page", source: null, word: "rejected", filed_at: AT, filed_by: null, scout: null,
  spike: { session: null, launched_from: "case-chat", launched_from_name: null, started_at: AT },
  verdict: { word: "no", evidence: "It does not hold.", dir: "/tmp/case-kv-spike", at: AT },
  rejected: { why: "It does not hold.", at: AT, by: null }, adopted: null, placing: null,
};

/** Mounts the three screens and a plain list from the dev client's own modules, measures their labels, takes them off. Runs in the page. */
const MEASURE = async ({ rule, candidate, side, waitMs }) => {
  const seen = performance.getEntriesByType("resource").map((e) => { try { return new URL(e.name); } catch { return null; } }).filter(Boolean);
  const dep = (file) => { const u = seen.find((x) => x.pathname.endsWith("/node_modules/.vite/deps/" + file)); return u ? u.pathname + u.search : null; };
  let reactUrl = dep("react.js");
  let domUrl = dep("react-dom_client.js");
  if (!reactUrl || !domUrl) {
    const src = await (await fetch("/src/shared/ui/KeyValueList.tsx")).text();
    const v = src.match(/\/node_modules\/\.vite\/deps\/[^"']*\?v=([0-9a-z]+)/);
    if (v) { reactUrl = reactUrl || "/node_modules/.vite/deps/react.js?v=" + v[1]; domUrl = domUrl || "/node_modules/.vite/deps/react-dom_client.js?v=" + v[1]; }
  }
  if (!reactUrl || !domUrl) return { error: "the dev client's React modules were not found on the page" };
  let R, D, EntrySide, CandidateOpening, KeyValueList;
  try {
    const rm = await import(reactUrl); R = rm.createElement ? rm : rm.default;
    const dm = await import(domUrl); D = dm.createRoot ? dm : dm.default;
    ({ EntrySide } = await import("/src/modules/proving-views/bulletin-compare/EntrySide.tsx"));
    ({ CandidateOpening } = await import("/src/modules/rnd/CandidateOpening.tsx"));
    ({ KeyValueList } = await import("/src/shared/ui/KeyValueList.tsx"));
  } catch (error) { return { error: "a module would not load: " + String(error && error.message).slice(0, 200) }; }
  const host = document.createElement("div");
  host.style.cssText = "position:absolute;left:0;top:0;z-index:2147483647;background:#fff;width:" + Math.min(side, window.innerWidth - 16) + "px";
  document.body.append(host);
  const roots = [];
  const put = (slot, element) => {
    const box = document.createElement("div"); box.setAttribute("data-case-slot", slot); host.append(box);
    const root = D.createRoot(box); root.render(element); roots.push(root);
  };
  const noop = () => {};
  const props = { candidate, anchor: () => null, avoid: () => null, side: "below", busy: false, refusal: null, onClose: noop, onSpike: noop, onOpenChat: noop, onOpenLauncher: noop, onAdopt: noop, onReject: noop, onReopen: noop };
  try {
    put("entry", R.createElement(EntrySide, { rule }));
    put("pane", R.createElement(CandidateOpening, Object.assign({}, props, { inline: true })));
    put("plate", R.createElement(CandidateOpening, props));
    put("plain", R.createElement(KeyValueList, { items: [["Source", "x"], ["Pages", "2"]] }));
    const list = (slot) => host.querySelector('[data-case-slot="' + slot + '"] dl.ast-kv');
    const end = Date.now() + waitMs;
    while (Date.now() < end && !(list("entry") && list("pane") && list("plain"))) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 400));
    const labels = (dl) => dl ? [...dl.querySelectorAll("dt")].map((dt) => {
      const cs = getComputedStyle(dt);
      const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.55;
      return { text: dt.textContent.replace(/\s+/g, " ").trim(), wraps: dt.getBoundingClientRect().height > lh * 1.5, cut: dt.scrollWidth > dt.clientWidth + 1 };
    }) : null;
    const columns = (dl) => dl ? getComputedStyle(dl).gridTemplateColumns.split(" ") : null;
    const plateEl = [...document.querySelectorAll('[data-rnd-opening="case-kv-probe"]')].find((el) => !el.closest("[data-rnd-pane]"));
    const plateDl = plateEl ? plateEl.querySelector("dl.ast-kv") : null;
    return { entry: labels(list("entry")), entryColumns: columns(list("entry")), pane: labels(list("pane")), plate: labels(plateDl), plain: columns(list("plain")) };
  } finally {
    roots.forEach((r) => { try { r.unmount(); } catch {} });
    host.remove();
  }
};

const named = (rows) => rows.map((r) => r.text).join(", ");

function judgeLabels(place, rows, fails) {
  if (rows === null) return fails.push(place + " drew no key-value list");
  const keys = rows.filter((r) => /\.(fields|opening)\./.test(r.text));
  if (keys.length) fails.push(place + " shows translation keys, not labels: " + named(keys));
  const wraps = rows.filter((r) => r.wraps);
  if (wraps.length) fails.push(place + ": " + wraps.length + " of " + rows.length + " labels take two lines (" + named(wraps) + ")");
  const cut = rows.filter((r) => r.cut);
  if (cut.length) fails.push(place + ": " + cut.length + " labels are cut (" + named(cut) + ")");
}

runCase(async (t) => {
  const page = await withPage(t, { viewport: SIZES[0] });
  const seen = new Map();
  let plates = 0;
  for (const size of SIZES) {
    await page.setViewportSize(size);
    const m = await page.evaluate(MEASURE, { rule: RULE, candidate: CANDIDATE, side: SIDE_PX, waitMs: WAIT_MS });
    if (m.error) return cannotRun(m.error);
    const fails = [];
    judgeLabels("EntrySide.tsx (Bulletin compare, through KeyValueList.tsx and astrolabe.css's label column)", m.entry, fails);
    if (m.entryColumns && parseFloat(m.entryColumns[1]) < VALUE_MIN_PX) fails.push("EntrySide.tsx leaves its values " + m.entryColumns[1] + ", under " + VALUE_MIN_PX + "px");
    judgeLabels("CandidateOpening.tsx's desk pane", m.pane, fails);
    if (m.plate !== null) { plates += 1; judgeLabels("CandidateOpening.tsx's plate", m.plate, fails); }
    if (m.plain === null) fails.push("KeyValueList.tsx drew no list when given no width");
    else if (m.plain[0] !== DEFAULT_PX) fails.push("a KeyValueList that asks for no width has a " + m.plain[0] + " label column, not " + DEFAULT_PX + " (KeyValueList.tsx / astrolabe.css)");
    for (const fail of fails) seen.set(fail, (seen.get(fail) || []).concat([size.width + "x" + size.height]));
  }
  const fails = [...seen].map(([fail, sizes]) => sizes.length === SIZES.length ? fail : fail + " (" + sizes.join(",") + ")");
  if (fails.length) return broken(fails.join(" | "));
  return held("every Bulletin compare field label and every candidate fact label sits on one line, uncut, in a " + SIDE_PX + " px side at 1440x900 and 390x844 (the plate drawn at " + plates + " of 2 sizes), the entry's values keep " + VALUE_MIN_PX + " px, and a list that asks for no width keeps 78px");
});
