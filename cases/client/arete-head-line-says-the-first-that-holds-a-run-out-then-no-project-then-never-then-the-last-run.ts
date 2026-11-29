// protects: src/modules/arete/areteWords.ts
// writes: none
// THE HEAD'S LINE IS THE FIRST THAT HOLDS (arete-station, phase 8, seam J): a run is out (the project, the minutes left, the tickets
// filed); no project is listed; she has never gone out; the last run and why it closed - and beside it when she next goes out
// (scheduleLine over saySchedule). Asked with pictures that hold several cases at once, so the order is what is judged; t echoes its
// key and options, so the words themselves are not. INV-76: no line says a run's key. Imports areteWords; nothing is written.

import { broken, held, runCase } from "../lib/case.mjs";

const WORDS = "../../src/modules/arete/areteWords.ts";
const KEY = "arete-20261129T060000Z";
const t = ((key: string, options?: Record<string, unknown>) => (options === undefined ? key : key + " " + JSON.stringify(options))) as any;
const ago = (minutes: number) => new Date(Date.now() - minutes * 60000).toISOString();
const project = (name: string, scouts: boolean) => ({ name, path: "/srv/" + name, scouts });
const OUT = { key: KEY, opened_by: "go", opened_at: ago(13), minutes: 60, minutes_left: 47, state: "open", closed_at: null, why: null, filed: 6, suggested: 0,
  sitting: { project: "CloudCLI", state: "out", outcome: null, cause: null, started_at: ago(12), deadline: ago(-47) } };
const last = (why: string) => ({ ...OUT, key: "arete-20261127T060000Z", opened_at: ago(2 * 1440), minutes_left: 0, state: "closed", closed_at: ago(2 * 1440 - 50), why, filed: 9, sitting: null });
const schedule = { frequency: "off", day: null, time: "06:00", cron: null };
function picture(projects: unknown[], out: unknown, lastRun: unknown): any {
  return { generated_at: new Date().toISOString(), settings: { schedule, minutes: 60, tickets: 10, judges: 2, include: [], projects, path: "/x/arete.toml", crontab: null },
    run: { out, last: lastRun }, ground: [], tickets: { standing: { awaiting: 0, judging: 0, todo: 0, wont_do: 0, unjudged: 0, by_hand: 0 }, items: [] },
    suggestions: { features: [], epics: [] }, board: null };
}

runCase(async () => {
  let words: any;
  try { words = await import(WORDS); } catch (error) { return broken(WORDS + " would not load: " + String((error as Error)?.message ?? error).split("\n")[0]); }
  const { headLine, scheduleLine } = words;
  if (typeof headLine !== "function" || typeof scheduleLine !== "function") return broken("areteWords.ts exports no headLine or no scheduleLine");
  const none = [project("CloudCLI", false), project("The house", false)];
  const some = [project("CloudCLI", true), project("The house", false)];
  const wrong: string[] = [];
  const lOut = headLine(picture(none, OUT, last("ticket limit reached")), t);
  const lNoProject = headLine(picture(none, null, last("ticket limit reached")), t);
  const lNoProjectNever = headLine(picture(none, null, null), t);
  const lNever = headLine(picture(some, null, null), t);
  const lTickets = headLine(picture(some, null, last("ticket limit reached")), t);
  const lStopped = headLine(picture(some, null, last("stopped by the operator")), t);
  for (const [what, said] of [["the project she is in", "CloudCLI"], ["the minutes left", "47"], ["the tickets filed", "6"]]) {
    if (!lOut.includes(said)) wrong.push("a run out does not say " + what + " (" + lOut + ")");
  }
  if (lOut === lNoProject) wrong.push("a run out reads as no project listed");
  if (lNoProject !== lNoProjectNever) wrong.push("with no project listed the line still says the last run (" + lNoProject + ")");
  if (lNever === lNoProject) wrong.push("never gone out reads as no project listed");
  if (lTickets === lNever) wrong.push("a last run reads as never gone out");
  if (!lTickets.includes("9")) wrong.push("the last run's line does not say the tickets it filed (" + lTickets + ")");
  if (lTickets === lStopped) wrong.push("the last run's line does not say why it closed");
  for (const line of [lOut, lNoProject, lNever, lTickets, lStopped]) if (line.includes("arete-2026")) wrong.push("a line says a run's key: " + line);
  let off = "", weekly = "";
  try {
    off = scheduleLine(schedule, t, "en");
    weekly = scheduleLine({ frequency: "weekly", day: "mon", time: "06:30", cron: "30 6 * * 1" }, t, "en");
  } catch (error) { wrong.push("scheduleLine threw: " + String((error as Error)?.message ?? error).split("\n")[0]); }
  if (off && off === weekly) wrong.push("scheduleLine says off and weekly alike");
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("out wins and says CloudCLI, 47 and 6; no project wins over the last run; then never; the last run says 9 and its close; no key is said; off and weekly differ");
});
