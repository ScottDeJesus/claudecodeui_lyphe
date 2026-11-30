// protects: cases/shell/the-uploads-views-how-often-draws-through-the-shared-picture-in-the-uploads-words.mjs, src/shared/dayBuckets.ts
// writes: none
//
// The uploads How-often check expects as many day columns as the local dates its stand-in's window touches, from
// window.from to now, and never a fixed number: over a 25-hour fall-back day the window opened at now less 30x24 h
// touches 30 dates in the last local hour (32 in the first hour after a spring-forward), and the picture is right to draw
// that many. Read off the check's source, and the shared bucketDays run in America/Los_Angeles at three fixed instants:
// 2026-11-21 23:36 PST (30 dates, the hour the check read BROKEN), 2026-03-20 00:30 PDT (32) and 2026-11-21 08:25 PST (31).
// The first column must hold window.from's date, so a "step back by calendar days" bucketing that draws a column holding
// no instant of the window reads BROKEN too. Nothing is written.

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

process.env.TZ = "America/Los_Angeles"; // Node re-reads TZ on assignment; nothing below runs before it

const ROOT = new URL("../../", import.meta.url);
const CHECK = new URL("cases/shell/the-uploads-views-how-often-draws-through-the-shared-picture-in-the-uploads-words.mjs", ROOT);
const BUCKETS = new URL("src/shared/dayBuckets.ts", ROOT);
const SHORT = "the check (cases/shell/the-uploads-views-how-often-...-words.mjs)";
const WINDOW_DAYS = 30;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MOST_DATES = 400;

const FIXED_COUNT = [
  /\b(?:days|columns)\.length\s*(?:[!=]==?|[<>]=?)\s*\d/,
  /\b\d+\s*(?:[!=]==?|[<>]=?)\s*(?:days|columns)\.length\b/,
];
const FIXED_DATES = /\b\d+ dates\b/;
const COUNTED = [
  /\bdays\.length\s*(?:!==|===|!=|==)\s*[A-Za-z_$(]/,
  /[A-Za-z_$)\]][\w$.)\]]*\s*(?:!==|===|!=|==)\s*days\.length\b/,
];

const INSTANTS = [
  { label: "23:36 PST Nov 21 2026 (after the fall-back)", now: Date.parse("2026-11-22T07:36:00Z"), dates: 30, first: "2026-10-23" },
  { label: "00:30 PDT Mar 20 2026 (after the spring-forward)", now: Date.parse("2026-03-20T07:30:00Z"), dates: 32, first: "2026-02-17" },
  { label: "08:25 PST Nov 21 2026", now: Date.parse("2026-11-21T16:25:00Z"), dates: 31, first: "2026-10-22" },
];

const pad = (n: number) => String(n).padStart(2, "0");
const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Every local date from the instant `from` to the instant `to`, stepped by the calendar. */
function datesTouched(from: number, to: number): string[] {
  const out: string[] = [];
  const start = new Date(from);
  const last = localDay(new Date(to));
  for (let c = new Date(start.getFullYear(), start.getMonth(), start.getDate()); out.length < MOST_DATES; c = new Date(c.getFullYear(), c.getMonth(), c.getDate() + 1)) {
    out.push(localDay(c));
    if (out.at(-1) === last) break;
  }
  return out;
}

/** The source's code lines with their numbers, comment lines left out. */
function codeLines(text: string): Array<[number, string]> {
  return text.split("\n").map((line, i): [number, string] => [i + 1, line]).filter(([, line]) => !/^\s*(?:\/\/|\*|\/\*)/.test(line));
}

runCase(async () => {
  const wrong: string[] = [];

  const lines = codeLines(fs.readFileSync(fileURLToPath(CHECK), "utf8"));
  const fixed = lines.filter(([, l]) => FIXED_COUNT.some((re) => re.test(l))).map(([n]) => n);
  if (fixed.length > 0) wrong.push(`${SHORT} compares its day columns with a fixed number at line ${fixed.join(", ")}`);
  const dates = lines.filter(([, l]) => FIXED_DATES.test(l)).map(([n]) => n);
  if (dates.length > 0) wrong.push(`${SHORT} names a fixed count of dates at line ${dates.join(", ")}`);
  const counted = lines.filter(([, l]) => COUNTED.some((re) => re.test(l)));
  if (counted.length === 0) wrong.push(`${SHORT} no longer compares its day columns (days.length) with a counted number`);

  const { bucketDays } = await import(BUCKETS.href);
  const drawn: number[] = [];
  for (const at of INSTANTS) {
    const from = at.now - WINDOW_DAYS * MS_PER_DAY;
    const touched = datesTouched(from, at.now);
    if (touched.length !== at.dates || touched[0] !== at.first) {
      wrong.push(`this case's own count at ${at.label} is ${touched.length} dates from ${touched[0]}, not ${at.dates} from ${at.first}`);
      continue;
    }
    const buckets = bucketDays([], WINDOW_DAYS, at.now) as Array<{ day: string; today: boolean }>;
    drawn.push(buckets.length);
    if (buckets.length !== touched.length) wrong.push(`src/shared/dayBuckets.ts drew ${buckets.length} columns at ${at.label}, not the ${touched.length} local dates from window.from to now`);
    if (buckets[0]?.day !== at.first) wrong.push(`src/shared/dayBuckets.ts's first column at ${at.label} is ${buckets[0]?.day}, not ${at.first}, the date window.from falls on`);
    if (buckets.at(-1)?.day !== localDay(new Date(at.now)) || !buckets.at(-1)?.today) wrong.push(`src/shared/dayBuckets.ts's last column at ${at.label} is ${buckets.at(-1)?.day}, not today`);
  }

  if (wrong.length > 0) return broken(wrong.join("; "));
  return held(`the check compares days.length with a counted number (line ${counted.map(([n]) => n).join(", ")}) and no fixed one; dayBuckets drew ${drawn.join(", ")} columns at 23:36 after the fall-back, 00:30 after the spring-forward and 08:25, one per local date from window.from`);
});
