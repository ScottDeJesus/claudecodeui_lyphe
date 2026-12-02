// protects: src/modules/dispatcher/index.ts, src/modules/dispatcher/dispatcherState.ts, src/modules/station/CardStage.tsx, src/modules/runner-tab/RunnerPanel.tsx, src/modules/roadmap/stack/StackCard.tsx
// writes: none
//
// Card "src/modules/dispatcher/index.ts re-exports seven dispatcherState helpers that no outside file takes from the
// barrel": the barrel re-exported byArc, deckFocusIndex, epochOf, phaseProgress, phaseStatusTone, planLayer,
// planStatusTone, scheduleClock and waitsOnSiblings, but outside the module only byArc (CardStage, RunnerPanel) and
// waitsOnSiblings (CardStage, StackCard) come through it. The card cuts the re-export to those two. This case holds
// that: the barrel's dispatcherState re-export statement names exactly byArc and waitsOnSiblings and no line of the
// barrel names any of the seven; a signed-in page at 1440x900 and 390x844 imports the barrel and dispatcherState.ts
// from the dev client — the barrel loads, exports byArc, waitsOnSiblings and its other doors (useDispatcherPlans,
// PlanCard, DispatchArcDecks, operatorWords) and none of the seven, and dispatcherState still exports all nine (the
// module's own files import them there). DISPATCHER_BARREL_FILE reads another copy of the barrel's source (the
// runtime import is always the live one). A BROKEN line names each thing found wrong. Nothing is written.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const FILE = process.env.DISPATCHER_BARREL_FILE || path.join(REPO, "src/modules/dispatcher/index.ts");
const BARREL = "/src/modules/dispatcher/index.ts";
const STATE = "/src/modules/dispatcher/dispatcherState.ts";
const KEPT = ["byArc", "waitsOnSiblings"];
const GONE = ["deckFocusIndex", "epochOf", "phaseProgress", "phaseStatusTone", "planLayer", "planStatusTone", "scheduleClock"];
const OTHER_DOORS = ["useDispatcherPlans", "PlanCard", "DispatchArcDecks", "operatorWords"];
const SIZES = [
  { name: "1440x900", viewport: { width: 1440, height: 900 } },
  { name: "390x844", viewport: { width: 390, height: 844 } },
];

runCase(async (t) => {
  const wrong = [];
  const said = [];
  const src = fs.readFileSync(FILE, "utf8");
  const stmts = [...src.matchAll(/export\s*\{([^}]*)\}\s*from\s*['"]@\/modules\/dispatcher\/dispatcherState['"]/g)];
  if (stmts.length !== 1) wrong.push(`the barrel holds ${stmts.length} dispatcherState re-exports, not one`);
  const names = stmts.flatMap((m) => m[1].split(",").map((s) => s.trim()).filter(Boolean)).sort();
  if (names.join(",") !== [...KEPT].sort().join(",")) wrong.push(`the barrel's dispatcherState re-export names ${names.join(", ") || "nothing"}`);
  const namedLines = src.split("\n").map((l, i) => [i + 1, l]).filter(([, l]) => GONE.some((g) => new RegExp("\\b" + g + "\\b").test(l)));
  if (namedLines.length) wrong.push(`barrel lines ${namedLines.map(([n]) => n).join(", ")} still name a dropped helper`);
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: size.viewport });
    const got = await page.evaluate(async ({ barrel, state }) => {
      const keys = async (p) => {
        try { return { names: Object.keys(await import(p)) }; } catch (e) { return { error: String((e && e.message) || e).slice(0, 160) }; }
      };
      return { barrel: await keys(barrel), state: await keys(state) };
    }, { barrel: BARREL, state: STATE });
    if (got.barrel.error) wrong.push(`at ${size.name} the barrel would not load: ${got.barrel.error}`);
    else {
      const still = GONE.filter((g) => got.barrel.names.includes(g));
      if (still.length) wrong.push(`at ${size.name} the barrel still exports ${still.join(", ")}`);
      const lost = [...KEPT, ...OTHER_DOORS].filter((k) => !got.barrel.names.includes(k));
      if (lost.length) wrong.push(`at ${size.name} the barrel lost ${lost.join(", ")}`);
    }
    if (got.state.error) wrong.push(`at ${size.name} dispatcherState would not load: ${got.state.error}`);
    else {
      const lost = [...KEPT, ...GONE].filter((k) => !got.state.names.includes(k));
      if (lost.length) wrong.push(`at ${size.name} dispatcherState lost ${lost.join(", ")}`);
    }
    if (!got.barrel.error && !got.state.error) said.push(`${size.name}: barrel ${got.barrel.names.length} exports, dispatcherState ${got.state.names.length}`);
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held(`the barrel re-exports only byArc and waitsOnSiblings from dispatcherState and names none of the seven; ${said.join("; ")}`);
});
