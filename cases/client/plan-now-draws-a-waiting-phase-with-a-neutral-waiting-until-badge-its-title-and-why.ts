// protects: src/modules/dispatcher/PlanNow.tsx, src/modules/i18n/locales/en/common.json, src/shared/types.ts
// writes: none
//
// The plan card's NOW lines draw a task whose walk holds for an instant (gaps-finish-in-the-feature, phase cloudcli-wait):
// its line stays, named by the task's title (never an id), and beside the title wears the existing Badge, tone neutral,
// worded by dispatcher.now.waiting with the instant in the app's own short clock (clockOf), and the builder's reason as a
// text node. A running phase that does not wait keeps its assignee and no badge.
//
// The piece is imported in node, its stylesheets answered empty, window and an empty localStorage stood in, and rendered
// to static markup over en/common.json through i18next. The tone is judged against the Badge's own neutral and warn
// renders, so a change of how Badge spells a tone changes nothing here.

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PIECE = path.join(REPO, "src/modules/dispatcher/PlanNow.tsx");
const LOCALE = path.join(REPO, "src/modules/i18n/locales/en/common.json");
const pick = (base: string): string | null => { for (const ext of [".ts", ".tsx", "/index.ts", "/index.tsx"]) if (existsSync(base + ext)) return base + ext; return null; };
const firstLine = (error: unknown): string => String((error as Error)?.message ?? error).split("\n")[0];
const textOf = (html: string): string => html.replace(/<[^>]*>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const traits = (tag: string): string[] => {
  const out: string[] = [];
  for (const m of tag.matchAll(/([a-zA-Z-:]+)="([^"]*)"/g)) {
    if (m[1] === "class") for (const token of m[2].split(/\s+/).filter(Boolean)) out.push("class:" + token);
    else out.push(m[1] + "=" + m[2]);
  }
  return out;
};
const CHAIN = "chain-athena-case-wait-20261129-000000-abcd";
const phase = (key: string, position: number, title: string, status: string, extra: Record<string, unknown> = {}) => ({
  key, position, title, assignee: "hephaestus", status, chain_id: status === "not started" ? null : CHAIN + "-" + key, done_at: null,
  waits_on: [], busy: status === "running", stalled: null, rounds: 0, cost_usd: 0, paid_vendor: null, tokens: 0, tokens_in: 0,
  tokens_out: 0, tokens_cache_read: null, ruling: null, waiting: null, start_here: [], stages: [], ...extra,
});

runCase(async () => {
  if (!existsSync(PIECE)) return broken("src/modules/dispatcher/PlanNow.tsx is not on disk");
  const ui = pick(path.join(REPO, "src/shared/ui"));
  const state = pick(path.join(REPO, "src/modules/dispatcher/dispatcherState"));
  if (ui === null || state === null) return cannotRun("src/shared/ui or src/modules/dispatcher/dispatcherState is not on disk");
  register(
    "data:text/javascript," +
      encodeURIComponent("export async function load(url, context, next) { if (/\\.(css|svg|png)(\\?|$)/.test(url)) return { format: 'module', source: 'export default {}', shortCircuit: true }; return next(url, context); }"),
  );
  const kept = new Map<string, string>();
  (globalThis as any).window ??= globalThis;
  (globalThis as any).localStorage ??= {
    getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, String(v)); },
    removeItem: (k: string) => { kept.delete(k); }, clear: () => kept.clear(), key: () => null, length: 0,
  };
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const i18n = (await import("i18next")).default;
  const { initReactI18next } = await import("react-i18next");
  const en = JSON.parse(await readFile(LOCALE, "utf8"));
  await i18n.use(initReactI18next).init({ lng: "en", fallbackLng: "en", defaultNS: "common", ns: ["common"], resources: { en: { common: en } }, interpolation: { escapeValue: false }, react: { useSuspense: false } });
  let mod: any; let uiMod: any; let stateMod: any;
  try {
    mod = await import(pathToFileURL(PIECE).href);
    uiMod = await import(pathToFileURL(ui).href);
    stateMod = await import(pathToFileURL(state).href);
  } catch (error) {
    return broken("PlanNow.tsx or its kit would not load: " + firstLine(error));
  }
  const Piece = mod.PlanNow ?? mod.default;
  if (Piece == null) return broken("PlanNow.tsx exports no PlanNow");
  const wording = en?.dispatcher?.now?.waiting;
  if (typeof wording !== "string" || !wording.includes("{{time}}")) return broken("en common.json has no dispatcher.now.waiting carrying {{time}}");
  const untilMs = Math.floor((Date.now() + 2 * 3600e3) / 1000) * 1000;
  const until = new Date(untilMs).toISOString().replace(/\.\d{3}Z$/, "Z");
  const why = "the nightly schedule must fire once <b>for real</b>";
  const plan = {
    name: "athena-case-waiting-plan", title: "Athena case feature", status: "live", events: [], completed_at: null,
    phases: [
      phase("ground", 1, "Lay the ground", "done"),
      phase("nightly", 2, "Prove the nightly fire", "running", { waiting: { until, why } }),
      phase("card", 3, "Draw the card", "running"),
    ],
  };
  let html: string;
  try {
    html = renderToStaticMarkup(createElement(Piece, { plan } as never));
  } catch (error) {
    return broken("a plan with a waiting phase makes PlanNow throw: " + firstLine(error));
  }
  const wrong: string[] = [];
  const lineOf = (key: string): string => { const at = html.indexOf('data-now-phase="' + key + '"'); return at < 0 ? "" : html.slice(at, html.indexOf("</li>", at)); };
  const waitLine = lineOf("nightly");
  const plainLine = lineOf("card");
  const time = stateMod.clockOf(until);
  const expected = wording.replace("{{time}}", time);
  if (!/^waiting until /i.test(expected)) wrong.push('dispatcher.now.waiting reads "' + wording + '", not "waiting until {{time}}"');
  if (waitLine === "") wrong.push("the waiting phase has no line");
  else {
    const tag = (waitLine.match(/<[a-z]+[^>]*data-now-waiting[^>]*>/) ?? [""])[0];
    if (tag === "") wrong.push("the waiting line wears no data-now-waiting badge");
    else {
      const after = waitLine.slice(waitLine.indexOf(tag) + tag.length);
      if (!textOf(after.slice(0, after.indexOf("</"))).includes(time)) wrong.push("the badge does not carry the short time " + time);
      const neutral = renderToStaticMarkup(createElement(uiMod.Badge, { as: "span", tone: "neutral" } as never, "x"));
      const warn = renderToStaticMarkup(createElement(uiMod.Badge, { as: "span", tone: "warn" } as never, "x"));
      const own = traits((neutral.match(/^<[^>]*>/) ?? [""])[0]).filter((t) => !traits((warn.match(/^<[^>]*>/) ?? [""])[0]).includes(t));
      const worn = traits(tag);
      const missing = own.filter((t) => !worn.includes(t));
      if (own.length === 0) wrong.push("Badge renders neutral and warn alike, so the tone cannot be told");
      else if (missing.length > 0) wrong.push("the waiting badge is not the neutral Badge (lacks " + missing.join(" ") + ")");
    }
    const said = textOf(waitLine);
    if (!said.includes(expected)) wrong.push('the line does not say "' + expected + '": "' + said.slice(0, 120) + '"');
    if (!said.includes("Prove the nightly fire")) wrong.push("the waiting line does not name the task by its title");
    if (!said.includes(why)) wrong.push("the builder's reason is not beside the badge");
    if (waitLine.includes("<b>")) wrong.push("the reason reached the markup as markup, not text");
  }
  if (html.includes(CHAIN)) wrong.push("a chain id reaches the card");
  if (plainLine === "") wrong.push("the running phase that does not wait lost its line");
  else {
    if (plainLine.includes("data-now-waiting")) wrong.push("a phase whose waiting is null wears a waiting badge");
    if (!textOf(plainLine).includes("hephaestus")) wrong.push("a phase whose waiting is null lost its assignee");
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held('the waiting line read "' + expected + '" on the neutral Badge beside its title and reason; the other line kept its assignee');
});
