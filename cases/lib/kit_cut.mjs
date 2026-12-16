// kit_cut.mjs — the walk the "opened card never cuts its words" cases share (cases/styleguide/).
//   measureKit(t) -> {error} | {probes:[{width, slots:{name:{found:{eyebrow, dd}, cuts:[{kind, text, by}]}}}]}
// The kit's Opening, KeyValueList, Bulletin compare's EntrySide and the R&D candidate's card (pane and plate) are mounted from the live dev
// client's own modules (Vite, the app's React and i18n), each with words longer than any card is wide (a sentence and one unbroken path),
// at 1440x900 and 390x844. A source line (.ast-opening-source) or a value (.ast-kv dd) is CUT when its own box or an ancestor's clip
// (overflow hidden or clip) hides part of its text and neither it nor an ancestor carries data-cut="intended". Nothing is written.
import { withPage } from "./app.mjs";
import { sizeName } from "./at_work_reads.mjs";

export const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
export const KV_CALLERS = ["src/modules/at-work/AtWorkOpening.tsx", "src/modules/kanban/BugBoardOpening.tsx", "src/modules/kanban/card-drawer/DrawerIssuesAndTokens.tsx", "src/modules/kanban/proposed/ProposalOpening.tsx", "src/modules/proving-views/bulletin-compare/EntrySide.tsx", "src/modules/rnd/CandidateOpening.tsx", "src/modules/schedules/ScheduleDetail.tsx", "src/modules/test-suite/CaseSheet.tsx"];
export const OPENING_CALLERS = ["src/modules/at-work/AtWorkOpening.tsx", "src/modules/arete/AreteOpenings.tsx", "src/modules/cerberus/CerberusPanel.tsx", "src/modules/cerberus/fixes/FixOpenings.tsx", "src/modules/kanban/proposed/ProposedFeatures.tsx", "src/modules/kanban/card-drawer/KanbanCardDrawer.tsx", "src/modules/kanban/KanbanPanel.tsx", "src/modules/project-workspace/places/PlaceTrail.tsx", "src/modules/rnd/CandidateOpening.tsx"];
const PLACES = { opening: "src/shared/ui/Opening.tsx + KeyValueList.tsx (the kit's plate)", kv: "src/shared/ui/KeyValueList.tsx", entry: "src/modules/proving-views/bulletin-compare/EntrySide.tsx", pane: "src/modules/rnd/CandidateOpening.tsx (desk pane)", plate: "src/modules/rnd/CandidateOpening.tsx (plate)" };

const SENTENCE = "builder of the second phase of the plan and then the reviewer of the third phase who reads every long line a finger has to be able to read in full";
const PATH = "/home/lyphe/.claude/state/dispatch-souls/dispatch-hephaestus-20261215-231237-25ae/a-very-long-unbroken-directory-name-with-no-space-in-it/result.md";
const RULE = {
  id: "case-cut-rule", bulletin_id: "case-cut-bulletin", carrier_name: SENTENCE, subject: SENTENCE, raw_rule_text: SENTENCE, stage: "intake", deadline_type: "notification",
  trigger_event: PATH, notification_window_hours: 24, threshold_value: 2000, threshold_unit: "usd", window_time_basis: "clock_hours", requires_pre_approval: true,
  is_cadence: false, cadence_period: "daily", loss_types: ["water", "fire"], scope_predicate: { loss: PATH }, confidence: 0.91, source_page: 2, is_active: true,
  needs_review: false, rejected: false, source_context: { matched: false, window: "", strategy: "fallback_raw" }, verdict: null,
};
const AT = "2026-12-01T00:00:00Z";
const CANDIDATE = {
  name: "case-cut-probe", title: "A probe candidate", what: SENTENCE, why: SENTENCE, question: SENTENCE, source_url: "https://example.com/" + PATH.replaceAll("/", "-"), source: null,
  word: "rejected", filed_at: AT, filed_by: null, scout: null, spike: { session: null, launched_from: "case-chat", launched_from_name: SENTENCE, started_at: AT },
  verdict: { word: "no", evidence: SENTENCE, dir: PATH, at: AT }, rejected: { why: SENTENCE, at: AT, by: null }, adopted: null, placing: null,
};

/** Runs in the page; everything it needs is inside it. */
const MEASURE = async ({ rule, candidate, sentence, path, waitMs }) => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const round = (n) => Math.round(n * 10) / 10;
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
  let R, D, EntrySide, CandidateOpening, KeyValueList, Opening;
  try {
    const rm = await import(reactUrl); R = rm.createElement ? rm : rm.default;
    const dm = await import(domUrl); D = dm.createRoot ? dm : dm.default;
    ({ EntrySide } = await import("/src/modules/proving-views/bulletin-compare/EntrySide.tsx"));
    ({ CandidateOpening } = await import("/src/modules/rnd/CandidateOpening.tsx"));
    ({ KeyValueList } = await import("/src/shared/ui/KeyValueList.tsx"));
    ({ Opening } = await import("/src/shared/ui/Opening.tsx"));
  } catch (error) { return { error: "a module would not load: " + String(error && error.message).slice(0, 200) }; }
  const clips = (cs) => (/^(hidden|clip)$/.test(cs.overflowX) ? 1 : 0) | (/^(hidden|clip)$/.test(cs.overflowY) ? 2 : 0);
  const cutBy = (e, host) => {
    if (e.closest('[data-cut="intended"]')) return 0;
    let worst = 0;
    const own = getComputedStyle(e);
    if (clips(own) & 1 && e.scrollWidth - e.clientWidth > 1) worst = Math.max(worst, e.scrollWidth - e.clientWidth);
    if (clips(own) & 2 && e.scrollHeight - e.clientHeight > 1) worst = Math.max(worst, e.scrollHeight - e.clientHeight);
    const r = e.getBoundingClientRect();
    for (let a = e.parentElement; a && a !== host; a = a.parentElement) {
      const c = clips(getComputedStyle(a));
      const b = a.getBoundingClientRect();
      if (c & 1) worst = Math.max(worst, r.right - b.right, b.left - r.left);
      if (c & 2) worst = Math.max(worst, r.bottom - b.bottom, b.top - r.top);
    }
    return worst > 1 ? round(worst) : 0;
  };
  const noop = () => {};
  const side = Math.min(360, window.innerWidth - 16);
  const long = [["Place", "Roadmap " + sentence], ["Doing", sentence], ["Directory", path], ["Why", sentence + " " + path], ["Short", "ok"]];
  const slots = {
    opening: { element: () => R.createElement(Opening, { open: true, anchor: { x: 200, y: 260 }, onClose: noop, backLabel: "Back", source: "Roadmap · " + sentence, title: "A card", width: 320 }, R.createElement(KeyValueList, { items: long })), full: true },
    kv: { element: () => R.createElement(KeyValueList, { items: long }) },
    entry: { element: () => R.createElement(EntrySide, { rule }) },
    pane: { element: () => R.createElement(CandidateOpening, { ...cprops, inline: true }) },
    plate: { element: () => R.createElement(CandidateOpening, cprops), full: true },
  };
  const cprops = { candidate, anchor: () => null, avoid: () => null, side: "below", busy: false, refusal: null, onClose: noop, onSpike: noop, onOpenChat: noop, onOpenLauncher: noop, onAdopt: noop, onReject: noop, onReopen: noop };
  const out = {};
  for (const [name, def] of Object.entries(slots)) {
    const host = document.createElement("div");
    host.style.cssText = def.full ? "position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483647;background:#fff" : "position:absolute;left:0;top:0;z-index:2147483647;background:#fff;width:" + side + "px";
    document.body.append(host);
    const root = D.createRoot(host);
    try {
      root.render(def.element());
      const end = Date.now() + waitMs;
      const eyebrows = () => [...host.querySelectorAll(".ast-opening-source")];
      const dds = () => [...host.querySelectorAll("dl.ast-kv dd")];
      while (Date.now() < end && !(dds().length && (name === "opening" || name === "plate" ? eyebrows().length : true))) await sleep(100);
      await sleep(700);
      const cuts = [];
      for (const e of eyebrows()) { const by = cutBy(e, host); if (by > 0) cuts.push({ kind: "eyebrow", text: e.textContent.trim().slice(0, 48), by }); }
      for (const e of dds()) { const by = cutBy(e, host); if (by > 0) cuts.push({ kind: "dd", text: e.textContent.trim().slice(0, 48), by }); }
      out[name] = { found: { eyebrow: eyebrows().length, dd: dds().length }, cuts };
    } finally { try { root.unmount(); } catch {} host.remove(); await sleep(200); }
  }
  return { probe: "kit-cut", width: innerWidth, slots: out };
};

export async function measureKit(t) {
  const page = await withPage(t, { viewport: SIZES[0] });
  const probes = [];
  for (const size of SIZES) {
    await page.setViewportSize(size);
    const m = await page.evaluate(MEASURE, { rule: RULE, candidate: CANDIDATE, sentence: SENTENCE, path: PATH, waitMs: 20000 });
    if (m.error) return { error: m.error };
    probes.push(m);
  }
  return { probes };
}

/** The BROKEN sentence for one kind of cut ("dd" or "eyebrow"), or null; why is set where a thing the case needs was not drawn. */
export function judge(probes, kind) {
  const need = kind === "dd" ? ["opening", "kv", "pane"] : ["opening", "plate"];
  const wrong = [];
  const shared = new Set();
  for (const p of probes) {
    for (const slot of need) {
      const s = p.slots[slot];
      if (!s || s.found[kind] === 0) return { why: sizeName(p.width) + ": " + slot + " drew no " + (kind === "dd" ? "value" : "source line") };
    }
    for (const [slot, s] of Object.entries(p.slots)) {
      for (const c of s.cuts.filter((x) => x.kind === kind)) {
        wrong.push(sizeName(p.width) + ": " + PLACES[slot] + " " + (kind === "dd" ? "value" : "source line") + " \"" + c.text + "\" is cut by " + c.by + " px, no data-cut=intended");
        shared.add(slot);
      }
    }
  }
  if (!wrong.length) return { why: null, wrong: null };
  const callers = (kind === "dd" ? KV_CALLERS : OPENING_CALLERS).join(", ");
  return { why: null, wrong: wrong.length + " cut " + (kind === "dd" ? "values" : "source lines") + ": " + wrong.slice(0, 6).join("; ") + " | the kit's rule is shared, so these callers cut the same way: " + callers };
}
