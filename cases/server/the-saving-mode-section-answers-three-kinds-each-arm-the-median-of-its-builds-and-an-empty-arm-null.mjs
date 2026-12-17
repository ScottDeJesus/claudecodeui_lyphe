// THE USAGE-SAVING MODE SECTION'S ARITHMETIC (analytics-for-saving-mode-and-lean). GET /api/analytics/saving-mode?days=N answers
// the envelope { section, days, data }. data.kinds holds feature, card and inline once each, each with a single and an ordinary arm
// and the signed change between them; data.builds is one row per finished build with its kind and arm; data.gates is the single
// sessions' four gates in order. An arm's builds is the count of its rows. An arm with none reads every median null, and so does
// every change beside it: an empty kind is an answer, never a 502. An arm with some reads each median as the median of its rows'
// figures (a figure no row has is null), and each change is (single - ordinary) / ordinary as a percentage, printed to one decimal.
// Every figure is the rows' own, derived by the reader, never typed in.
//
// protects: server/modules/analytics/, server/shared/analytics-types.ts, /home/lyphe/.claude/hooks/plan_runner/single/
// writes: none

import { api } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const ROUTE = "/api/analytics/saving-mode";
const WINDOWS = [30, 366];
const KINDS = ["feature", "card", "inline"];
const ARMS = ["single", "ordinary"];
const FIGURES = ["tokens_read", "tokens_written", "cost_usd", "wall_s", "cost_per_file"];
const GATES = ["scenarios", "build", "review", "docs"];
// A change printed to one decimal place, from medians the reader may round to the cent.
const PERCENT_SLACK = 0.6;
const SAW_ROWS = 6;

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function near(said, expected) {
  return Math.abs(said - expected) <= Math.max(0.005, Math.abs(expected) * 0.001);
}

function judgeArm(label, arm, rows) {
  if (arm === null || typeof arm !== "object") return [`${label} is not an object`];
  const wrong = [];
  if (arm.builds !== rows.length) wrong.push(`${label}.builds is ${JSON.stringify(arm.builds)}, data.builds holds ${rows.length} such rows`);
  for (const figure of FIGURES) {
    const values = rows.map((row) => row[figure]).filter((value) => typeof value === "number");
    const expected = median(values);
    const said = arm[figure];
    if (expected === null && said !== null) wrong.push(`${label}.${figure} is ${JSON.stringify(said)} with no row to take a median of, not null`);
    if (expected !== null && (typeof said !== "number" || !near(said, expected))) wrong.push(`${label}.${figure} is ${JSON.stringify(said)}, the median of its ${values.length} rows is ${expected}`);
  }
  return wrong;
}

function judgeChange(label, kind) {
  const change = kind.change;
  if (change === null || typeof change !== "object") return [`${label}.change is not an object`];
  const wrong = [];
  for (const figure of FIGURES) {
    const single = kind.single?.[figure];
    const ordinary = kind.ordinary?.[figure];
    const said = change[figure];
    if (typeof single !== "number" || typeof ordinary !== "number" || ordinary === 0) {
      if (said !== null) wrong.push(`${label}.change.${figure} is ${JSON.stringify(said)} beside an arm with no figure, not null`);
      continue;
    }
    const expected = (100 * (single - ordinary)) / ordinary;
    if (typeof said !== "number" || Math.abs(said - expected) > PERCENT_SLACK) wrong.push(`${label}.change.${figure} is ${JSON.stringify(said)}, (single - ordinary) / ordinary is ${expected.toFixed(1)}%`);
  }
  return wrong;
}

function judgeWindow(days, json) {
  const { section, data } = json ?? {};
  if (section !== "saving-mode" || json?.days !== days || data?.days !== days) return { wrong: [`days=${days} answered section ${section}, days ${json?.days}, data.days ${data?.days}`] };
  if (!Array.isArray(data.kinds) || !Array.isArray(data.builds) || !Array.isArray(data.gates)) return { wrong: [`days=${days}: data.kinds, data.builds and data.gates are not all lists`] };
  const wrong = [];
  const kinds = data.kinds.map((kind) => kind?.kind);
  if (kinds.length !== KINDS.length || KINDS.some((kind) => kinds.filter((each) => each === kind).length !== 1)) wrong.push(`days=${days}: data.kinds names ${JSON.stringify(kinds)}, not feature, card and inline once each`);
  const gates = data.gates.map((gate) => gate?.gate);
  if (JSON.stringify(gates) !== JSON.stringify(GATES)) wrong.push(`days=${days}: data.gates is ${JSON.stringify(gates)}, not ${GATES.join(", ")}`);
  const strays = data.builds.filter((row) => !KINDS.includes(row?.kind) || !ARMS.includes(row?.arm));
  if (strays.length > 0) wrong.push(`days=${days}: ${strays.length} build rows name no known kind and arm, e.g. ${JSON.stringify(strays[0]).slice(0, 160)}`);
  const counts = [];
  for (const kind of data.kinds.filter((each) => KINDS.includes(each?.kind))) {
    for (const arm of ARMS) {
      const rows = data.builds.filter((row) => row?.kind === kind.kind && row?.arm === arm);
      wrong.push(...judgeArm(`days=${days} ${kind.kind}.${arm}`, kind[arm], rows));
      counts.push(`${kind.kind}/${arm} ${rows.length}`);
    }
    wrong.push(...judgeChange(`days=${days} ${kind.kind}`, kind));
  }
  return { wrong, saw: `days=${days}: ${counts.join(", ")}` };
}

runCase(async () => {
  const wrong = [];
  const saw = [];
  for (const days of WINDOWS) {
    const r = await api(`${ROUTE}?days=${days}`);
    if (r.status !== 200) {
      wrong.push(`days=${days} answered ${r.status} ${String(r.text ?? "").slice(0, 160)}`);
      continue;
    }
    const judged = judgeWindow(days, r.json);
    wrong.push(...judged.wrong);
    if (judged.saw) saw.push(judged.saw);
  }
  if (wrong.length > 0) return broken(wrong.slice(0, SAW_ROWS).join("; "));
  return held(`each arm the median of its rows and each change its signed percent — ${saw.join("; ")}`);
});
