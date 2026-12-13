// protects: src/modules/dispatcher/PlanNow.tsx, src/modules/roadmap/RoadmapTab.tsx, src/shared/context/PlaceStripContext.tsx
// writes: none
//
// A waiting task's NOW line at phone width (gaps-finish-in-the-feature, phase cloudcli-wait): the line is named by the
// task's title, so beside the neutral "waiting until ..." Badge and the builder's reason the title keeps a readable share
// of the line, at least a quarter of it, on a 390 px phone; the reason gives way first. PlanNow is rendered to static
// markup in node over en/common.json, and its waiting line is laid into the running dev app's roadmap NOW list (a complete plan draws none, so with
// no plan moving it is laid in a NOW list of its own inside the widest plan card, and with no plan in the lane at all in a card of its own on the empty In flight face)
// at phone width through the house's walk command (web-walk run -), where the title's box is measured, then removed. The roadmap's
// faces are its place strip's (Roadmap, Stack, In flight), and the strip may stand on any of them, so the walk turns it to In
// flight, the face that draws the live cards, before it looks for a host.

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { register } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PIECE = path.join(REPO, "src/modules/dispatcher/PlanNow.tsx");
const LOCALE = path.join(REPO, "src/modules/i18n/locales/en/common.json");
const WALK = path.join(os.homedir(), ".claude/scripts/web-walk");
const TITLE = "A designed walk is walked in legs and ends ruling at every limit";
const firstLine = (error: unknown): string => String((error as Error)?.message ?? error).split("\n")[0];
const phase = (key: string, position: number, title: string, status: string, extra: Record<string, unknown> = {}) => ({
  key, position, title, assignee: "hephaestus", status, chain_id: null, done_at: null, waits_on: [], busy: status === "running",
  stalled: null, rounds: 0, cost_usd: 0, paid_vendor: null, tokens: 0, tokens_in: 0, tokens_out: 0, tokens_cache_read: null,
  ruling: null, waiting: null, start_here: [], stages: [], ...extra,
});
const findReading = (value: any): any => {
  if (value === null || typeof value !== "object") return null;
  if (typeof value.titleW === "number" && typeof value.lineW === "number") return value;
  for (const inner of Object.values(value)) { const got = findReading(inner); if (got) return got; }
  return null;
};

runCase(async () => {
  if (!existsSync(PIECE)) return broken("src/modules/dispatcher/PlanNow.tsx is not on disk");
  if (!existsSync(WALK)) return cannotRun("the walk command is not at " + WALK);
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
  let mod: any;
  try { mod = await import(pathToFileURL(PIECE).href); } catch (error) { return broken("PlanNow.tsx would not load: " + firstLine(error)); }
  const Piece = mod.PlanNow ?? mod.default;
  if (Piece == null) return broken("PlanNow.tsx exports no PlanNow");
  const until = new Date(Math.floor((Date.now() + 26 * 3600e3) / 1000) * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const plan = {
    name: "athena-case-phone-wait", title: "Athena case feature", status: "live", events: [], completed_at: null,
    phases: [phase("nightly", 2, TITLE, "running", { waiting: { until, why: "the nightly schedule must fire before the proof can be read" } })],
  };
  let html: string;
  try { html = renderToStaticMarkup(createElement(Piece, { plan } as never)); } catch (error) { return broken("a plan with a waiting phase makes PlanNow throw: " + firstLine(error)); }
  const at = html.indexOf('data-now-phase="nightly"');
  if (at < 0) return broken("the waiting phase has no line");
  const li = html.slice(html.lastIndexOf("<li", at), html.indexOf("</li>", at) + 5);
  const run = `async ({page}) => { const inFlight = page.getByRole('tab', { name: /^In flight/ }); if (await inFlight.count()) await inFlight.first().click(); else await page.getByText('In flight').first().click(); await page.waitForSelector('[data-plan-now], [data-plan-name], .vv-empty', { timeout: 20000 }); return page.evaluate(({ li, ul, title }) => {
    let list = document.querySelector('[data-plan-now]'); let made = null; let where = 'the roadmap NOW list';
    if (list) list.insertAdjacentHTML('beforeend', li);
    else { const cards = Array.from(document.querySelectorAll('[data-plan-name]')).filter((e) => e.offsetParent !== null).sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width);
      if (!cards.length) { const empty = document.querySelector('.vv-empty'); const column = empty && empty.closest('.max-w-7xl'); if (!column) return { noHost: true }; column.insertAdjacentHTML('beforeend', '<div data-athena-case-host class="rounded-lg border border-border p-3">' + ul + '</div>'); made = column.lastElementChild; list = made.lastElementChild; where = 'a NOW list laid in a card of its own on the empty In flight face'; }
      else { cards[0].insertAdjacentHTML('beforeend', ul); made = cards[0].lastElementChild; list = made; where = 'a NOW list laid in plan card ' + cards[0].getAttribute('data-plan-name'); } }
    const line = list.lastElementChild;
    const named = Array.from(line.querySelectorAll('[title]')).find((e) => e.getAttribute('title') === title && e.textContent === title);
    const out = { vw: innerWidth, lineW: Math.round(line.getBoundingClientRect().width), titleW: named ? Math.round(named.getBoundingClientRect().width) : -1, where };
    made ? made.remove() : line.remove(); return out; }, ${JSON.stringify({ li, ul: html, title: TITLE })}); }`;
  const walk = { app: "cloudcli", sizes: ["phone"], themes: ["dark"], steps: [{ open: "roadmap" }, { step: "title", run }] };
  const ran = spawnSync(WALK, ["run", "-"], { input: JSON.stringify(walk), encoding: "utf8", timeout: 240000, env: process.env });
  const text = (ran.stdout ?? "") + "\n";
  let reading: any = null;
  try { reading = findReading(JSON.parse(text)); } catch { for (const line of text.split("\n").reverse()) { try { reading = findReading(JSON.parse(line)); } catch { continue; } if (reading) break; } }
  if (!reading && text.includes('"noHost":true')) return cannotRun("the roadmap at phone width drew neither a NOW list nor a plan card to lay one in");
  if (!reading) return cannotRun("the walk gave no reading (exit " + ran.status + "): " + (text + (ran.stderr ?? "")).trim().split("\n").slice(-2).join(" ").slice(0, 300));
  if (reading.titleW < 0) return broken("the waiting line draws no element holding the task's title");
  if (reading.titleW < reading.lineW / 4) return broken("at phone width (" + reading.vw + " px) the waiting line's title is " + reading.titleW + " px of a " + reading.lineW + " px line, under a quarter: the badge and the reason take the line");
  return held("at phone width (" + reading.vw + " px) the waiting line's title keeps " + reading.titleW + " px of a " + reading.lineW + " px line, in " + reading.where);
});
