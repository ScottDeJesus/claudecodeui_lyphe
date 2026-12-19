import type { TFunction } from 'i18next';

import type { GinaBugBody, GinaContextValue, GinaDoor, GinaNote, GinaOutcome } from '@/shared/daybook-feedback-types';
import { buildBugWords, ginaSentLine } from '@/shared/daybook-feedback-words';

/*
 * THE GINA FACE'S WORDS: how a note, its age, its door, where she was and what it became are said, and the words a Bug
 * or a Feature starts from. Pure: nothing here reads, holds or draws. Times are Los Angeles time, the Daybook's own.
 * The ticket's words are English whatever the reader's language: the ticket is not translated.
 */

const ZONE = 'America/Los_Angeles';
/** The context keys the Daybook's page sends; any other is drawn as it came. */
const KNOWN = new Set(['scope', 'period_end', 'ym', 'view', 'techs', 'visit', 'layout', 'width']);

type Context = Record<string, GinaContextValue>;

/** Her first line that holds anything: what a row says of her note. */
export function firstLine(words: string): string {
  return words.split('\n').map((line) => line.trim()).find((line) => line !== '') ?? '';
}

/** Her first sentence, cut to `max` characters: a Bug's or a Feature's title before he edits it. */
export function firstSentence(words: string, max: number): string {
  const line = firstLine(words);
  const end = line.search(/[.!?](\s|$)/);
  const sentence = end < 0 ? line : line.slice(0, end + 1);
  return sentence.length <= max ? sentence : `${sentence.slice(0, max - 1).trimEnd()}…`;
}

/** "Tue, Dec 16, 7:12 AM": a moment, in the reader's language. */
export function sentDay(iso: string, lang: string): string {
  return new Intl.DateTimeFormat(lang, { timeZone: ZONE, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
}

/** "3 days ago", "yesterday", "2 hours ago": how long since `iso`, counted from `now` (epoch ms). */
export function agoWords(iso: string, now: number, lang: string): string {
  const seconds = (Date.parse(iso) - now) / 1000;
  const words = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  if (Math.abs(seconds) < 3600) return words.format(Math.round(seconds / 60), 'minute');
  if (Math.abs(seconds) < 86400) return words.format(Math.round(seconds / 3600), 'hour');
  return words.format(Math.round(seconds / 86400), 'day');
}

/** When she sent it, and how long ago: "Tue, Dec 16, 7:12 AM · 3 days ago". */
export function whenWords(iso: string, now: number, lang: string): string {
  return `${sentDay(iso, lang)} · ${agoWords(iso, now, lang)}`;
}

/** The door, in words: "the tailnet". */
export function doorWords(t: TFunction, door: GinaDoor): string {
  return t(`cerberus.gina.door.${door}`);
}

/** What a note became, by the title he gave it: "On Gina's board: <title>", "An idea: <title>", "Set aside". */
export function outcomeWords(t: TFunction, outcome: GinaOutcome): string {
  return outcome.act === 'aside' ? t('cerberus.gina.row.aside') : t(`cerberus.gina.row.${outcome.act}`, { title: outcome.title ?? '' });
}

function text(value: GinaContextValue | undefined): string | null {
  return value === undefined || value === null || value === '' ? null : String(value);
}

function calendarDay(day: string, lang: string): string {
  const at = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(at.getTime()) ? day : new Intl.DateTimeFormat(lang, { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }).format(at);
}

function calendarMonth(ym: string, lang: string): string {
  const at = new Date(`${ym}-15T12:00:00Z`);
  return Number.isNaN(at.getTime()) ? ym : new Intl.DateTimeFormat(lang, { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(at);
}

/** Where she was, as the sheet's rows: the pay period or month, what she was looking at, the techs, the visit, the layout, the width. */
export function whereRows(t: TFunction, context: Context, lang: string): Array<readonly [string, string]> {
  const w = 'cerberus.gina.where';
  const rows: Array<readonly [string, string]> = [];
  const scope = text(context.scope);
  const periodEnd = text(context.period_end);
  const ym = text(context.ym);
  if (scope === 'period' && periodEnd !== null) rows.push([t(`${w}.period`), t(`${w}.periodEnding`, { day: calendarDay(periodEnd, lang) })]);
  if (scope === 'month' && ym !== null) rows.push([t(`${w}.month`), calendarMonth(ym, lang)]);
  const view = text(context.view);
  if (view !== null) rows.push([t(`${w}.view`), t(`${w}.views.${view}`, { defaultValue: view })]);
  const techs = text(context.techs);
  if (techs !== null) rows.push([t(`${w}.techs`), techs.split(',').join(', ')]);
  const visit = text(context.visit);
  if (visit !== null) rows.push([t(`${w}.visit`), visit]);
  const layout = text(context.layout);
  if (layout !== null) rows.push([t(`${w}.layout`), t(`${w}.layouts.${layout}`, { defaultValue: layout })]);
  const width = context.width;
  if (typeof width === 'number') rows.push([t(`${w}.width`), t(`${w}.widthPx`, { px: width })]);
  for (const [key, value] of Object.entries(context)) {
    if (!KNOWN.has(key)) rows.push([key, text(value) ?? '—']);
  }
  return rows;
}

/** What BugForm starts from: her first sentence as the title, medium, and the lane's default words (hers verbatim, then when, where and who). */
export function bugDraft(note: GinaNote): GinaBugBody {
  return { title: firstSentence(note.words, 200), priority: 'medium', words: buildBugWords(note) };
}

/** What FeatureForm's goal starts from: her words, then the line that says she sent them. */
export function featureGoal(note: GinaNote): string {
  return `${note.words.trim()}\n\n${ginaSentLine(note.sent_at)}`;
}
