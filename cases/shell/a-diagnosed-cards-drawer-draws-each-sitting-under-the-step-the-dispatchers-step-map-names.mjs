// A card on the diagnosed flow (a Cerberus ticket, diagnosed before it was filed) is tagged `bug` — card_notes.FLOW_TAG
// maps diagnosed to bug — yet its checklist is DIAGNOSED_STEPS: four steps, no Sort. Its drawer must place each sitting
// the feed names (DispatcherCard.flow = 'diagnosed') under the step the dispatcher's own map names
// (card_notes_owed._step_index, asked live, with card_notes.steps_of for the step words): scenarios under the 2nd step,
// builder and fix-pass under Fix, athena-1 under Confirm. The tag alone cannot tell this card from a bug's, so a drawer
// that reads the flow from the tag draws every sitting one step late. Board from lib/kanban_board.mjs with this card's
// detail answered as the diagnosed checklist, feed from lib/kanban_feed.mjs. Read at 1440x900 and 390x844. Nothing is written.
//
// protects: src/modules/kanban/card-drawer/DrawerChecklist.tsx, src/modules/kanban/hooks/useKanbanWalks.ts, src/modules/kanban/utils/walkModel.ts, src/modules/kanban/card-drawer/KanbanCardDrawer.tsx, cases/lib/kanban_feed.mjs, /home/lyphe/.claude/hooks/dispatcher/card_notes_owed.py
// writes: none

import { execFileSync } from "node:child_process";
import { withPage } from "../lib/app.mjs";
import { broken, CannotRun, held, runCase } from "../lib/case.mjs";
import { CARDS, NOTE_LINES, detailOf, openBoard, openDrawer } from "../lib/kanban_board.mjs";
import { feedCards, stage, walk } from "../lib/kanban_feed.mjs";

const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const WAIT_MS = 15000;
const FLOW = "diagnosed";
const CARD = CARDS.bug;
const TAGS = ["bug"];
const STAGES = [
  stage("scenarios", "athena", "case-launch-dg-scenarios", "done"),
  stage("builder", "hephaestus", "case-launch-dg-builder", "done"),
  stage("athena-1", "athena", "case-launch-dg-athena-1", "done"),
  stage("fix-pass", "hephaestus", "case-launch-dg-fix-pass", "waiting"),
];
const PLACES = "DrawerChecklist.tsx (stepIndexOf), useKanbanWalks.ts (walkOf), walkModel.ts (flowOf / KanbanFlow)";
// The dispatcher's own stage-to-step map: card_notes.steps_of and card_notes_owed._step_index, asked in a child process.
const MAP = "import json, sys\nsys.path.insert(0, \"/home/lyphe/.claude/hooks\")\nfrom dispatcher import card_notes, card_notes_owed\nflow = sys.argv[1]\nsteps = list(card_notes.steps_of(flow))\nwant = {}\nfor name in sys.argv[2:]:\n    i = card_notes_owed._step_index(flow, name, docs=False)\n    want[name] = steps[i] if i is not None and 0 <= i < len(steps) else None\nprint(json.dumps({\"steps\": steps, \"want\": want}))\n";

function dispatcherMap() {
  try {
    const out = execFileSync("python3", ["-I", "-c", MAP, FLOW, ...STAGES.map((s) => s.name)], { encoding: "utf8", timeout: 30000, cwd: "/tmp" });
    return JSON.parse(out);
  } catch (error) {
    if (error.code === "ENOENT") throw new CannotRun("python3 is not on PATH — never a finding");
    return { error: String(error.stderr || error.message).trim().split("\n").pop() };
  }
}

/** Under which step each sitting is drawn: the step row holding it, its own words with its sittings taken out. */
async function placedAt(t, size, steps) {
  const page = await withPage(t, { viewport: size });
  await openBoard(page);
  const feed = await feedCards(page, [walk({ card: CARD.id, title: CARD.title, state: "walking", flow: FLOW, stages: STAGES })]);
  await openBoard(page);
  const base = detailOf(CARD);
  const last = steps.length - 1;
  const detail = {
    ...base, tags: TAGS,
    checklist: steps.map((text, i) => ({
      id: `${CARD.id}-s${i + 1}`, cardId: CARD.id, text, state: i < last ? "done" : "active", sortOrder: i,
      note: i === 0 ? NOTE_LINES.join("\n") : "", createdAt: base.createdAt, doneAt: i < last ? base.createdAt : null,
    })),
  };
  // Registered after the board's routes, so it answers this card's detail first: the flow's own steps and tags.
  await page.route((url) => url.pathname === `/api/kanban/cards/${CARD.id}`, (route) =>
    route.request().method() === "GET"
      ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ card: detail }) })
      : route.fallback());
  const drawer = await openDrawer(page, CARD.id);
  await drawer.getByText(steps[last], { exact: false }).first().waitFor({ timeout: WAIT_MS }).catch(() => {});
  const rows = drawer.locator("[data-stage]");
  await rows.first().waitFor({ timeout: WAIT_MS }).catch(() => {});
  for (let waited = 0; waited < WAIT_MS && (await rows.count()) < STAGES.length; waited += 250) await page.waitForTimeout(250);
  if ((await rows.count()) === 0) return { none: feed.heard() };
  const placed = await drawer.evaluate((root) =>
    Object.fromEntries([...root.querySelectorAll("[data-stage]")].map((row) => {
      const holder = row.closest("li:not([data-stage])");
      let own = "";
      if (holder) {
        const copy = holder.cloneNode(true);
        for (const inner of copy.querySelectorAll("[data-stage]")) inner.remove();
        own = (copy.textContent ?? "").replace(/\s+/g, " ").trim();
      }
      return [row.getAttribute("data-stage"), own];
    })));
  return { placed };
}

runCase(async (t) => {
  const map = dispatcherMap();
  if (map.error) return broken(`card_notes_owed.py: the dispatcher's stage-to-step map would not answer for flow ${FLOW}: ${map.error}`);
  const unmapped = STAGES.map((s) => s.name).filter((name) => map.want[name] === null);
  if (unmapped.length) return broken(`card_notes_owed.py: _step_index places no step of flow ${FLOW} for ${unmapped.join(", ")}`);
  const wrong = [];
  for (const size of SIZES) {
    const at = `${size.width}x${size.height}`;
    const seen = await placedAt(t, size, map.steps);
    if (seen.none) {
      wrong.push(`at ${at} the drawer draws no sitting of the walk (feed answered ${seen.none.seeds} seed(s), ${seen.none.sockets} socket(s))`);
      continue;
    }
    for (const name of STAGES.map((s) => s.name)) {
      const want = map.want[name];
      const own = seen.placed[name];
      if (own === undefined) wrong.push(`at ${at} no "${name}" sitting is drawn`);
      else if (!own.includes(want)) wrong.push(`at ${at} "${name}" stands under ${JSON.stringify(own.slice(0, 50) || "no step")}, want "${want}"`);
    }
  }
  if (wrong.length) return broken(`a ${FLOW} card (tags ${TAGS.join(",")}): ${wrong.join("; ")} — places: ${PLACES}, against card_notes_owed.py _step_index`);
  return held(`at 1440x900 and 390x844 every sitting of the ${FLOW} walk stands under the step card_notes_owed._step_index names: ${STAGES.map((s) => `${s.name} -> "${map.want[s.name]}"`).join(", ")}`);
});
