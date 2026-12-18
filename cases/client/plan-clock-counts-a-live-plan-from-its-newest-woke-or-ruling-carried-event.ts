// protects: src/modules/dispatcher/PlanFace.tsx, src/modules/dispatcher/PlanGates.tsx
// writes: none
//
// A walk resumed on its designer's ruling (ruling-carried) or at the end of a wait (woke) is a start of work, as
// launched and relaunched are (gaps-finish-in-the-feature, phase cloudcli-wait): the live plan's clock counts from it.
// The wait event itself starts nothing: the walk is holding.
//
// PlanFace.tsx is imported in node with its stylesheets answered empty, the chat barrel (which PlanGates reaches for a helper's transcript, and whose
// Vite-only imports node cannot load) answered with a stub, and window and localStorage stood in, and its
// PlanClock rendered to static markup over en/common.json. Each events list is judged against the same clock rendered for
// a plain launch at the second it should count from, so the clock's own wording never enters the check.

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { register } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PIECE = path.join(REPO, "src/modules/dispatcher/PlanFace.tsx");
const LOCALE = path.join(REPO, "src/modules/i18n/locales/en/common.json");
const firstLine = (error: unknown): string => String((error as Error)?.message ?? error).split("\n")[0];
const stamp = (secondsAgo: number): string => new Date(Math.floor(Date.now() / 1000) * 1000 - secondsAgo * 1000).toISOString().replace(/\.\d{3}Z$/, "Z");

runCase(async () => {
  if (!existsSync(PIECE)) return broken("src/modules/dispatcher/PlanFace.tsx is not on disk");
  register(
    "data:text/javascript," +
      encodeURIComponent("export async function load(url, context, next) { if (/\\.(css|svg|png)(\\?|$)/.test(url)) return { format: 'module', source: 'export default {}', shortCircuit: true }; if (/\\/src\\/modules\\/chat\\/index\\.tsx?$/.test(url)) return { format: 'module', source: 'export const SubagentTranscriptView = () => null;', shortCircuit: true }; return next(url, context); }"),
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
  try {
    mod = await import(pathToFileURL(PIECE).href);
  } catch (error) {
    return broken("PlanFace.tsx would not load: " + firstLine(error));
  }
  const Clock = mod.PlanClock;
  if (Clock == null) return broken("PlanFace.tsx exports no PlanClock");
  const long = stamp(7200);
  const short = stamp(95);
  const ev = (id: number, kind: string, at: string) => ({ id, at, kind, detail: "chain-athena-case-clock", phase: null });
  const plan = (events: unknown[]) => ({ name: "athena-case-clock", title: "Athena case clock", status: "live", completed_at: null, schedule: null, phases: [], events });
  const draw = (events: unknown[]): string => renderToStaticMarkup(createElement(Clock, { plan: plan(events) } as never));
  const twoHours = (): string => draw([ev(1, "launched", long)]);
  const fresh = (): string => draw([ev(1, "launched", short)]);
  let control: string;
  try {
    control = twoHours();
  } catch (error) {
    return broken("PlanClock throws on a live plan: " + firstLine(error));
  }
  if (control.replace(/<[^>]*>/g, "").trim() === "") return cannotRun("PlanClock draws no clock in a static render, so the start of work cannot be read");
  const same = (a: () => string, b: () => string): boolean => { for (let i = 0; i < 3; i += 1) if (a() === b()) return true; return false; };
  const wrong: string[] = [];
  if (same(twoHours, fresh)) return cannotRun("the clock reads the same for two hours and 95 seconds");
  for (const kind of ["woke", "ruling-carried"]) {
    const later = (): string => draw([ev(1, "launched", long), ev(2, kind, short)]);
    if (!same(later, fresh)) wrong.push("a " + kind + " event after the launch is not counted from: " + later().replace(/<[^>]*>/g, " ").trim().slice(0, 60));
  }
  const holding = (): string => draw([ev(1, "launched", long), ev(2, "wait", short)]);
  if (!same(holding, twoHours)) wrong.push("a wait event restarted the clock");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("woke and ruling-carried each counted as a start of work and the wait event restarted nothing");
});
