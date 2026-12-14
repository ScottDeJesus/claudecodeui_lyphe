// SCHEDULED PROMPT IDS. readRegistry's scheduled-prompt rows are keyed by their own scheduled_messages row, never by a
// hash of their text: two pending prompts of one user with the same text, or with the same first 120 characters, must
// be two distinct registry ids, or SchedulesPanel gets duplicate React keys and opens the wrong row's detail. Each id is
// scheduled-prompt:user:<scheduled_messages.id>, and a second read gives each row the same id.
//
// Scratch app database (lib/scheduled_messages_house.mjs); nothing of the operator's is touched.
//
// protects: server/modules/schedules/schedules-read.service.ts
// writes: none

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { SERVER, firstLine, scheduledHouse } from "../lib/scheduled_messages_house.mjs";

const PLACE = "server/modules/schedules/schedules-read.service.ts toPromptJob";

runCase(async (t: any) => {
  let h: any;
  let svc: any;
  try {
    h = await scheduledHouse(t, "sched-ids");
    svc = await import(SERVER + "/modules/schedules/schedules-read.service.ts");
  } catch (error) {
    return cannotRun("the scratch app database or the read service would not load: " + firstLine(error));
  }
  if (typeof svc?.readRegistry !== "function") return broken(PLACE + ": schedules-read.service.ts exports no readRegistry");
  const repo = h.db.scheduledMessagesDb;
  h.session("case-ids-session");
  const T = Date.now();
  const opening = "Case prompt opening ".repeat(8); // 160 chars: past the 120 the command is cut to
  const texts = ["Reply with the single word ok.", "Reply with the single word ok.", opening + "tail A", opening + "tail B"];
  const rows = texts.map((content, i) =>
    repo.create({ userId: h.userId, sessionId: "case-ids-session", content, options: {}, scheduledFor: new Date(T + (i + 10) * 60_000) }),
  );
  const prompts = (snap: any) => (snap?.jobs ?? []).filter((j: any) => j.kind === "scheduled-prompt");
  const first = prompts(svc.readRegistry(h.userId));
  const second = prompts(svc.readRegistry(h.userId));

  const wrong: string[] = [];
  if (first.length !== 4) wrong.push("the read held " + first.length + " prompt rows, not the 4 pending (setup)");
  const ids = first.map((j: any) => j.id);
  const distinct = new Set(ids).size;
  if (distinct !== ids.length) wrong.push(PLACE + ": " + ids.length + " pending prompts read as " + distinct + " distinct ids " + JSON.stringify(ids));
  const want = rows.map((r: any) => "scheduled-prompt:user:" + r.id);
  const missing = want.filter((w: string) => !ids.includes(w));
  if (missing.length > 0) wrong.push(PLACE + ": no row read with id " + missing.join(", ") + " (read " + JSON.stringify(ids) + ")");
  const again = second.map((j: any) => j.id);
  if (JSON.stringify([...again].sort()) !== JSON.stringify([...ids].sort())) wrong.push(PLACE + ": a second read gave ids " + JSON.stringify(again) + ", not " + JSON.stringify(ids));
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held("4 pending prompts (2 identical texts, 2 sharing 120 chars) read as " + ids.join(", ") + ", the same on a second read");
});