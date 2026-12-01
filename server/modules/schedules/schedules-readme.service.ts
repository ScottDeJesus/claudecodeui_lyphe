import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { CronJob } from '@/shared/types.js';

import { describeCron } from './schedules-cron-describe.js';

/**
 * README's two lists of cron jobs, written from the registry instead of by hand.
 *
 * The house README (`~/.claude/README.md`) names every crontab line twice: a row of the §2
 * "Nightly/weekly jobs" table, and a name in the services table's "The house's cron jobs" row. Typed by
 * hand they drifted every time a line was added (card c-856, then arete's line); so each sync rewrites
 * them from the registry it has just brought up to date.
 *
 * **Only the bytes between the markers are ours.** The jobs table sits between two marker LINES; the
 * services cell sits mid-table, where a marker line would split the GFM table, so its markers are
 * inline. Everything outside them — the hand-written estate-backup timer rows, the prose — is never
 * touched, and a README whose markers are gone is an error named in the sync's report, not a guess.
 *
 * **Which rows:** every cron row the box still holds — every state but `missing`. A row whose source
 * went unread is `failed`, not gone, and keeps its row like it keeps its place in the registry.
 *
 * **The Does sentence is the row's `purpose`, verbatim** (set through `cron-registry-sync add
 * --purpose`), followed by the command the line runs and its `logPath`; the Time is `describeCron` of its
 * expression. The command is shown because the registry name is the operator's word and may not say it. A row with
 * no purpose says so in words rather than leaving a blank or inventing one.
 *
 * **Safe to run again and beside other writers.** The sync runs on every crontab write, on stale
 * registry reads and nightly; it re-reads README right before writing, writes nothing when the regions
 * already read the same, and otherwise replaces the file through a temp file and a rename in the same
 * folder, so a reader never sees half a README and a hand edit outside the regions survives.
 */

/** Where the README lives; the env var points a run elsewhere (a scratch copy) without code changes. */
const README_PATH_ENV = 'CRON_README_PATH';
const DEFAULT_README_PATH = path.join(os.homedir(), '.claude', 'README.md');

export const JOBS_BEGIN = '<!-- cron-registry jobs begin: written by `cron-registry-sync sync` from the cron registry; change a job through the registry, never here -->';
export const JOBS_END = '<!-- cron-registry jobs end -->';
export const SERVICES_BEGIN = '<!-- cron-registry services begin -->';
export const SERVICES_END = '<!-- cron-registry services end -->';

const NO_PURPOSE = 'No purpose in the registry yet — give it one with `cron-registry-sync add --purpose`.';
const JOBS_HEADER = ['| Job | Time | Does |', '| --- | --- | --- |'];
const UNTIMED = Number.MAX_SAFE_INTEGER;
/** cron's own log idiom at the end of a line, which the door composes from `--log`. */
const LOG_REDIRECT = /\s*>>\s*\S+\s+2>&1\s*$/;

/** What a README write did: wrote new regions, found them already right, or was not asked to run. */
export type ReadmeWrite = 'written' | 'unchanged' | 'skipped';

/**
 * Rewrite README's generated cron regions from `jobs` (the whole registry). Throws when README will
 * not read or write or a marker is missing; the sync turns that into its report's error.
 */
export async function writeReadmeRegions(jobs: CronJob[]): Promise<ReadmeWrite> {
  // A test run hands the sync a made-up registry; written into the real README it would replace the
  // house's job list with fixtures. NODE_ENV=test is what vitest sets.
  if (process.env.NODE_ENV === 'test') return 'skipped';

  const target = process.env[README_PATH_ENV] || DEFAULT_README_PATH;
  const before = await fs.readFile(target, 'utf8');
  const after = renderReadme(before, jobs);
  if (after === before) return 'unchanged';

  await replaceFile(target, after);
  return 'written';
}

/** README's text with both regions rewritten from `jobs`; everything outside the markers kept. */
export function renderReadme(readme: string, jobs: CronJob[]): string {
  const listed = listedJobs(jobs);
  const table = [...JOBS_HEADER, ...listed.map(jobRow)].join('\n');
  const withJobs = replaceRegion(readme, JOBS_BEGIN, JOBS_END, `\n\n${table}\n\n`);
  return replaceRegion(withJobs, SERVICES_BEGIN, SERVICES_END, servicesText(listed));
}

function listedJobs(jobs: CronJob[]): CronJob[] {
  return jobs
    .filter((job) => job.kind === 'cron' && job.state !== 'missing')
    .sort((a, b) => timeOfDayMinutes(a.expression) - timeOfDayMinutes(b.expression) || a.command.localeCompare(b.command));
}

/** Minutes past midnight of a plain `m h …` expression; anything else sorts after the timed rows. */
function timeOfDayMinutes(expression: string): number {
  const [minute, hour] = expression.trim().split(/\s+/);
  if (!/^\d{1,2}$/.test(minute ?? '') || !/^\d{1,2}$/.test(hour ?? '')) return UNTIMED;
  return Number(hour) * 60 + Number(minute);
}

function jobRow(job: CronJob): string {
  return `| \`${cell(job.name)}\` | ${cell(describeCron(job.expression))} | ${cell(doesText(job))} |`;
}

/** The purpose, then what runs (the line's command, its log redirection said separately), then the log. */
function doesText(job: CronJob): string {
  const purpose = asSentence(job.purpose?.trim() || NO_PURPOSE);
  const runs = `Runs ${codeSpan(commandWithoutLog(job))}.`;
  if (job.logPath === null) return `${purpose} ${runs}`;
  return `${purpose} ${runs} Logs to ${codeSpan(homeRelative(job.logPath))}.`;
}

/** The purpose closed with a full stop, so the "Runs" sentence after it starts a sentence of its own. */
function asSentence(text: string): string {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

function commandWithoutLog(job: CronJob): string {
  const command = job.logPath === null ? job.command : job.command.replace(LOG_REDIRECT, '');
  return homeRelative(command.trim());
}

function homeRelative(text: string): string {
  return text.split(os.homedir()).join('~');
}

/** A code span that survives a backtick inside the text (CommonMark: a longer fence, padded). */
function codeSpan(text: string): string {
  return text.includes('`') ? `\`\` ${text} \`\`` : `\`${text}\``;
}

function servicesText(listed: CronJob[]): string {
  const names = listed.map((job) => cell(job.name)).join(', ');
  return `${names}. Every one is a row of §2's jobs table, written there from the cron registry.`;
}

/** One table cell's text: a pipe would end the cell and a newline the row. */
function cell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
}

function replaceRegion(text: string, begin: string, end: string, inner: string): string {
  const start = text.indexOf(begin);
  const stop = start < 0 ? -1 : text.indexOf(end, start + begin.length);
  if (start < 0 || stop < 0) {
    throw new Error(`README has no generated region '${begin}' … '${end}'`);
  }
  return text.slice(0, start + begin.length) + inner + text.slice(stop);
}

/** Write `content` beside `target` and rename it over, keeping the file's mode. */
async function replaceFile(target: string, content: string): Promise<void> {
  const { mode } = await fs.stat(target);
  const temp = path.join(path.dirname(target), `.${path.basename(target)}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`);
  try {
    await fs.writeFile(temp, content, { mode });
    await fs.rename(temp, target);
  } catch (error) {
    await removeLeftover(temp);
    throw error;
  }
}

async function removeLeftover(temp: string): Promise<void> {
  try {
    await fs.unlink(temp);
  } catch (error) {
    const isAbsent = error instanceof Error && 'code' in error && error.code === 'ENOENT';
    if (!isAbsent) throw new Error(`could not remove the temp file ${temp}`, { cause: error });
  }
}
