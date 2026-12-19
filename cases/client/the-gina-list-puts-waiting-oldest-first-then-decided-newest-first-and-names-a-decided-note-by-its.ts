// protects: src/modules/daybook-feedback/utils/ginaModel.ts, src/modules/daybook-feedback/utils/ginaWords.ts, src/modules/i18n/locales/en/common.json
// writes: none
//
// A list holding waiting and decided notes -> the face's ordering and its outcome words run (the real en words) -> under Waiting only
// the waiting notes stand, oldest first; under All the decided ones follow, newest first; a bug reads "On Gina's board: <title>", a
// feature "An idea: <title>", an aside "Set aside", and no ticket number or plan name shows; a first sentence is cut to its limit.

import fs from "node:fs";
import { broken, held, runCase } from "../lib/case.mjs";
import { orderNotes } from "../../src/modules/daybook-feedback/utils/ginaModel.ts";
import { firstSentence, outcomeWords } from "../../src/modules/daybook-feedback/utils/ginaWords.ts";

const en = JSON.parse(fs.readFileSync(new URL("../../src/modules/i18n/locales/en/common.json", import.meta.url), "utf8"));
const t = ((key: string, opts?: Record<string, string>) => {
  const v = key.split(".").reduce((n: any, k) => n?.[k], en);
  return typeof v === "string" ? v.replace(/\{\{(\w+)\}\}/g, (_, k) => opts?.[k] ?? "") : key;
}) as any;
const note = (id: number, sent_at: string, outcome: unknown = null) => ({ id, sent_at, email: "g@x", door: "tailnet", words: "w" + id, context: {}, outcome }) as any;
const done = (act: string, ref: string | null, title: string | null) => ({ act, ref, title, note: null, by: "op", at: "2026-12-18T00:00:00Z" }) as any;

runCase(async () => {
  const wrong: string[] = [];
  const is = (label: string, ok: boolean, saw: unknown) => { if (!ok) wrong.push(label + " (saw " + JSON.stringify(saw) + ")"); };
  const notes = [
    note(3, "2026-12-16T10:00:00Z"), note(1, "2026-12-14T10:00:00Z"), note(2, "2026-12-15T10:00:00Z"),
    note(4, "2026-12-10T10:00:00Z", done("bug", "731", "Smith visit twice")), note(5, "2026-12-12T10:00:00Z", done("aside", null, null)),
  ];
  const w = orderNotes(notes, "waiting");
  is("Waiting: waiting oldest first, no decided", JSON.stringify([w.waiting.map((n: any) => n.id), w.decided.length]) === "[[1,2,3],0]", [w.waiting.map((n: any) => n.id), w.decided.length]);
  const a = orderNotes(notes, "all");
  is("All: the same waiting, decided newest first", JSON.stringify([a.waiting.map((n: any) => n.id), a.decided.map((n: any) => n.id)]) === "[[1,2,3],[5,4]]", [a.waiting.map((n: any) => n.id), a.decided.map((n: any) => n.id)]);
  const bug = outcomeWords(t, done("bug", "731", "Smith visit twice"));
  const feature = outcomeWords(t, done("feature", "daybook-note-41", "Allow a second visit"));
  const aside = outcomeWords(t, done("aside", null, null));
  is("bug reads On Gina's board: <title>", bug.replace(/\u2019/g, "'") === "On Gina's board: Smith visit twice", bug);
  is("feature reads An idea: <title>", feature === "An idea: Allow a second visit", feature);
  is("aside reads Set aside", aside === "Set aside", aside);
  is("no number or plan name shows", !/731|daybook-note|\d/.test(bug + feature + aside), [bug, feature, aside]);
  const long = "A".repeat(150) + " " + "B".repeat(150) + ". Then more.";
  const cut = firstSentence(long, 200);
  is("a first sentence is cut to 200 characters", cut.length <= 200 && cut.length > 150, cut.length);
  is("a short first sentence ends at its stop", firstSentence("Visit shows twice. More words here.", 200) === "Visit shows twice.", firstSentence("Visit shows twice. More words here.", 200));
  if (wrong.length) return broken(wrong.slice(0, 4).join("; "));
  return held("Waiting [1,2,3]; All adds decided [5,4]; bug/feature/aside read by title with no number; the title cut to 200");
});
