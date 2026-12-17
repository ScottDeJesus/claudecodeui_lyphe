// THE LEAN CONTEXT SECTION'S COMPARISON (analytics-for-saving-mode-and-lean). GET /api/analytics/lean-context?days=N answers the
// envelope { section, days, data }. data.service says whether the Lean service answered ("up" or "down"); data.models is one row
// per model with a lean and an ordinary arm of per-turn medians (re_reading: cache read; fresh_reading: cache write plus uncached
// input; written: output; cost_usd) and the signed change between them; data.chats is one row per Lean chat with a turn in the
// window. An arm with no turns reads every median null and every change beside it null; a change is (lean - ordinary) / ordinary as
// a percentage, to one decimal. The Lean chats listed for a model add up to its lean arm's chats and turns. With the service down,
// every chat's freed_tokens and items_stored read null and the comparison still stands, read from the app's own records.
//
// protects: server/modules/analytics/, server/shared/analytics-types.ts, server/modules/lean-context/
// writes: none

import { api } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";

const ROUTE = "/api/analytics/lean-context";
const WINDOWS = [30, 366];
const FIGURES = ["re_reading", "fresh_reading", "written", "cost_usd"];
const SERVICE_STATES = ["up", "down"];
const PERCENT_SLACK = 0.6;
const SAW_ROWS = 6;

const isCount = (value) => Number.isInteger(value) && value >= 0;

function judgeArm(label, arm) {
  if (arm === null || typeof arm !== "object") return [`${label} is not an object`];
  const wrong = [];
  if (!isCount(arm.chats) || !isCount(arm.turns)) wrong.push(`${label} counts chats ${JSON.stringify(arm.chats)} and turns ${JSON.stringify(arm.turns)}, not whole numbers`);
  for (const figure of FIGURES) {
    const value = arm[figure];
    if (arm.turns === 0 && value !== null) wrong.push(`${label}.${figure} is ${JSON.stringify(value)} over no turns, not null`);
    if (arm.turns > 0 && !(typeof value === "number" && value >= 0)) wrong.push(`${label}.${figure} is ${JSON.stringify(value)} over ${arm.turns} turns, not a figure`);
  }
  return wrong;
}

function judgeChange(label, row) {
  const change = row.change;
  if (change === null || typeof change !== "object") return [`${label}.change is not an object`];
  const wrong = [];
  for (const figure of FIGURES) {
    const lean = row.lean?.[figure];
    const ordinary = row.ordinary?.[figure];
    const said = change[figure];
    if (typeof lean !== "number" || typeof ordinary !== "number" || ordinary === 0) {
      if (said !== null) wrong.push(`${label}.change.${figure} is ${JSON.stringify(said)} beside an arm with no figure, not null`);
      continue;
    }
    const expected = (100 * (lean - ordinary)) / ordinary;
    if (typeof said !== "number" || Math.abs(said - expected) > PERCENT_SLACK) wrong.push(`${label}.change.${figure} is ${JSON.stringify(said)}, (lean - ordinary) / ordinary is ${expected.toFixed(1)}%`);
  }
  return wrong;
}

function judgeChat(label, chat, service) {
  if (typeof chat?.title !== "string" || typeof chat?.model !== "string" || !isCount(chat?.turns) || chat.turns === 0) {
    return [`${label}: a chat row lacks its title, model or turns: ${JSON.stringify(chat).slice(0, 160)}`];
  }
  const wrong = [];
  for (const key of ["freed_tokens", "items_stored"]) {
    const value = chat[key];
    const fits = service === "down" ? value === null : value === null || isCount(value);
    if (!fits) wrong.push(`${label}: chat "${chat.title}" ${key} is ${JSON.stringify(value)} with the service ${service}`);
  }
  if (!(chat.fetches === null || isCount(chat.fetches))) wrong.push(`${label}: chat "${chat.title}" fetches is ${JSON.stringify(chat.fetches)}`);
  const share = chat.returned_share;
  if (!(share === null || (typeof share === "number" && share >= 0 && share <= 1))) wrong.push(`${label}: chat "${chat.title}" returned_share is ${JSON.stringify(share)}, not a share from 0 to 1`);
  return wrong;
}

function judgeSums(label, models, chats) {
  const wrong = [];
  for (const row of models) {
    const mine = chats.filter((chat) => chat?.model === row.model);
    const turns = mine.reduce((sum, chat) => sum + (isCount(chat.turns) ? chat.turns : 0), 0);
    if (row.lean?.chats !== mine.length || row.lean?.turns !== turns) wrong.push(`${label}: ${row.model}'s lean arm counts ${row.lean?.chats} chats and ${row.lean?.turns} turns, its Lean chats listed are ${mine.length} with ${turns} turns`);
  }
  const orphans = chats.filter((chat) => typeof chat?.model === "string" && !models.some((row) => row.model === chat.model));
  if (orphans.length > 0) wrong.push(`${label}: ${orphans.length} Lean chats name a model data.models has no row for, e.g. ${orphans[0].model}`);
  return wrong;
}

function judgeWindow(days, json) {
  const { section, data } = json ?? {};
  if (section !== "lean-context" || json?.days !== days || data?.days !== days) return { wrong: [`days=${days} answered section ${section}, days ${json?.days}, data.days ${data?.days}`] };
  if (!Array.isArray(data.models) || !Array.isArray(data.chats)) return { wrong: [`days=${days}: data.models and data.chats are not both lists`] };
  const label = `days=${days}`;
  const wrong = [];
  if (!SERVICE_STATES.includes(data.service)) wrong.push(`${label}: data.service is ${JSON.stringify(data.service)}, not up or down`);
  const names = data.models.map((row) => row?.model);
  if (names.some((name) => typeof name !== "string" || name === "") || new Set(names).size !== names.length) wrong.push(`${label}: data.models names ${JSON.stringify(names)}, not one row per model`);
  const models = data.models.filter((row) => row !== null && typeof row === "object");
  for (const row of models) {
    wrong.push(...judgeArm(`${label} ${row.model}.lean`, row.lean), ...judgeArm(`${label} ${row.model}.ordinary`, row.ordinary), ...judgeChange(`${label} ${row.model}`, row));
  }
  for (const chat of data.chats) wrong.push(...judgeChat(label, chat, data.service));
  wrong.push(...judgeSums(label, models, data.chats));
  return { wrong, saw: `${label}: service ${data.service}, ${models.length} models, ${data.chats.length} Lean chats` };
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
  return held(`per-turn medians, signed changes and Lean chat sums agree — ${saw.join("; ")}`);
});
