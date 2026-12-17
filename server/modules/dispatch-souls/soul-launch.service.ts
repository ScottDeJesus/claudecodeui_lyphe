import path from 'node:path';

import type { SoulLaunchSnapshot, SoulLaunchState } from '@/shared/types.js';

import { isDispatcherWork, readDispatcherChainLaunchIds } from './dispatcher-work.service.js';
import { readCpuWaitMarker, type CpuWaitMarker } from './cpu-wait.transport.js';
import type { LaunchReadCache } from './launch-read-cache.js';
import { isLaunchStillOut, listLaunchDirs, readLaunchFiles, type SoulLaunchFiles } from './soul-launch.transport.js';

/**
 * What the launcher's files MEAN: which launches this lane carries, what each one is doing, and
 * which provider its pin paints.
 *
 * Nothing here touches a socket, an HTTP request or a launch. Given the bytes on disk and a clock
 * it answers with snapshots — which is what lets a hermetic fixture tree prove the whole
 * classification with no soul in existence.
 */

/** The launcher's own word for a soul that ended correctly (`solo/child.py:_write_result`). */
const STATUS_DONE = 'done';

/**
 * The endings that are a CAP rather than a fault: `souls._classify` names the wrapper's own hour
 * and its idle bound, and `orphan` is a child that outlived its pipe. Nothing went wrong with the
 * work, so they are painted as `stopped` — the same amber the pinned agents give the reader's own
 * Stop — and never as a failure.
 */
const STATUS_STOPPED: readonly string[] = ['idle', 'timeout', 'orphan'];

/** How long an ENDED launch stays on the lane after its receipt, when a caller names no window. */
const DEFAULT_ENDED_KEEP_S = 6 * 60 * 60;

/** A finite number, or the fallback. `typeof` alone admits `NaN`, which renders all the way to the DOM. */
function readNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A finite number, or `null` — for the fields where "not set" is a real answer (`ended_at`, `cost_usd`). */
function readNumberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** A string, or `''`. Free text from the launcher: it reaches the DOM as a text node, never as markup. */
function readString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** A record's field, without asserting the record is one. */
function field(record: unknown, name: string): unknown {
  return record !== null && typeof record === 'object' ? (record as Record<string, unknown>)[name] : undefined;
}

/**
 * How an ended soul reads on the pin, off its receipt's own `status`.
 *
 * `done` is the launcher's word for a soul that finished and carried words; the cap words are
 * `stopped`; everything else the launcher can write (`crash`, `api_error`, `incomplete`) is a
 * failure. An unrecognised word is a failure too — it is NOT `done`, and saying "finished" about a
 * launch this lane does not understand is the one answer that could mislead.
 */
function stateForStatus(status: string): SoulLaunchState {
  if (status === STATUS_DONE) return 'completed';
  return STATUS_STOPPED.includes(status) ? 'stopped' : 'failed';
}

/**
 * Which provider a launch's pin paints.
 *
 * THE RECEIPT OUTRANKS THE PIN WHEREVER IT SPEAKS. `spec.json` records what the switch settled at
 * launch time and `result.json` records the endpoint the child actually ran on, and the two
 * disagree exactly when a DeepSeek key was refused mid-flight — a case the launcher handles by
 * sending the soul back to Claude, deliberately, so the run finishes. So a live launch paints its
 * pin and an ended one paints what it ran on; the pin never claims DeepSeek for a soul Claude paid
 * for.
 *
 * WHEREVER IT SPEAKS is the part that has to be said out loud, because `result.json` is written by
 * several paths that never ran a child to an endpoint: the crash stub the launcher leaves when a
 * wrapper is killed outright, and the reaper's stub, both carry `status` and no `provider` at all.
 * Reading those as Claude painted six real crashes the Claude mark while the launcher's own
 * `launch.out` said `provider=deepseek` and their `child.log` was full of deepseek-flash models
 * (measured 2026-09-13, 7 of 49 launch directories). A stub with no provider says nothing about the
 * endpoint, so the launch-time pin — which the launcher ALWAYS wrote, before the fork — is what the
 * row reads, and only a launch that recorded no provider either falls back to Claude.
 */
function providerOf(spec: unknown, result: unknown, ended: boolean): 'deepseek' | 'claude' {
  const receipt = ended ? readString(field(result, 'provider')) : '';
  const word = receipt !== '' ? receipt : readString(field(spec, 'provider'));
  return word === 'deepseek' ? 'deepseek' : 'claude';
}

/**
 * The model a launch ran on, for the pin to name — from the first record that names one:
 *
 * 1. THE RECEIPT, once the launch has ended: `result.json` records the id the child was actually served
 *    (`claude-sonnet-5-5`), so it outranks every word the launcher was merely asked for.
 * 2. THE CHILD'S OWN INIT EVENT (`servedModel`, off its `child.log`): the same id, seconds after the
 *    launch. It names a soul while it runs, because `spec.json` holds only the word the launcher was
 *    asked for (`opus`), or `''` for a soul that took the default, and the receipt lands at the end.
 *    Where both exist they agree (newest 400 launches: 398 carry both, none differ).
 * 3. THE SPEC'S WORD, before the child has announced anything.
 * 4. `''`: the pin then draws no model rather than a guess. The launch table (`charters/launch.toml`)
 *    is never asked — it says what a soul WOULD be given, not what it was.
 */
function modelOf(spec: unknown, result: unknown, ended: boolean, servedModel: string): string {
  const receipt = ended ? readString(field(result, 'model')) : '';
  if (receipt !== '') return receipt;
  if (servedModel !== '') return servedModel;
  return readString(field(spec, 'model'));
}

/**
 * The receipt's PAID dollars: its own `cost_usd`, and 0 where the receipt NAMES the operator's
 * Claude subscription.
 *
 * A receipt's `cost_usd` is the CLI's self-report of what the outing cost, and on a subscription
 * that self-report is not money — the launcher prices such a child at 0 now
 * (`plan_runner/costs.py:result_cost` returns the PAID share alone) and records its TOKENS instead.
 * Receipts written before that rule carry the figure anyway — one on disk today says
 * `provider: claude`, `cost_usd: 5.467351`, `tokens_in: 12386281` — so the word the receipt itself
 * carries is what settles an old one: named the subscription (`claude`), the dollars are suppressed
 * outright rather than shown as `$0.00`, and the tokens beside it are the whole of the spend. A
 * receipt that names the API BILL (`anthropic`) is the third payer — a Claude child a key paid for —
 * and its figure IS money: it is read as it stands.
 *
 * A receipt that names NOTHING is the stub the launcher or the reaper writes for a wrapper that was
 * killed outright; it says nothing about the endpoint, so it overrules nothing it stored.
 */
function receiptCostUsd(result: unknown, ended: boolean): number | null {
  if (!ended) return null;
  if (readString(field(result, 'provider')) === 'claude') return 0;
  return readNumberOrNull(field(result, 'cost_usd'));
}

/**
 * The receipt's tokens: its own three counts, and ALL OF THEM `null` where a vendor billed it.
 *
 * A SPEND FIGURE IS DOLLARS **OR** TOKENS, BY WHO WAS USED (operator rule, 2026-09-24): a soul on
 * the operator's Claude subscription reads `1.2M in · 48k out` and no `$`, and one DeepSeek billed
 * reads `$0.28 DeepSeek` and NO tokens — DeepSeek's tokens are DeepSeek's own business, which is
 * the other half of the same rule `receiptCostUsd` keeps for the money. `null` rather than `0` for
 * the same reason it returns `null` while the soul is out: the pin draws nothing for a figure that
 * was never a figure of this kind, and `0` would read as a measured amount.
 *
 * `provider` is the launch's resolved word ({@link providerOf}), so a receipt that names nothing
 * falls back to the pin the launcher wrote — never to showing a vendor's tokens as Claude's.
 *
 * A RECEIPT THAT NAMES THE API BILL (`anthropic`) IS A VENDOR'S TOO, though its pin mark is Claude
 * (`providerOf` answers `claude`, which is right — it is Claude, paid by a key): its `$` is a real
 * bill and its tokens are the key vendor's own business, so they are withheld as DeepSeek's are.
 */
function receiptTokens(
  result: unknown,
  ended: boolean,
  provider: 'deepseek' | 'claude',
): { tokens: number | null; tokens_in: number | null; tokens_out: number | null } {
  const word = readString(field(result, 'provider'));
  if (!ended || provider !== 'claude' || word === 'anthropic') {
    return { tokens: null, tokens_in: null, tokens_out: null };
  }
  return {
    tokens: readNumberOrNull(field(result, 'tokens')),
    tokens_in: readNumberOrNull(field(result, 'tokens_in')),
    tokens_out: readNumberOrNull(field(result, 'tokens_out')),
  };
}

/**
 * One launch directory's snapshot, or `null` when this lane does not carry that launch.
 *
 * A launch is carried while it is OUT, and for {@link DEFAULT_ENDED_KEEP_S} after its receipt.
 * With no receipt it is `running` while either the wrapper that owes the receipt or the child
 * itself is still alive, and `failed` once both are gone and nothing was ever written — the
 * SIGKILLed wrapper the launcher reaps on its next pass. That state is short-lived by design
 * (the reap writes the stub receipt), but it must not read as `running` in the meantime: a pinned
 * row that never finishes is worse than one that says it died.
 *
 * `now` is epoch SECONDS, like every timestamp the launcher's Python wrote with `time.time()`.
 *
 * `dispatcherChainLaunchIds` is the lane's one index of the launches the dispatcher's chains hold
 * (`readDispatcherChainLaunchIds`), which settles `dispatcher_work` for a launch written before the
 * mark existed. A caller that reads only a launch's state (`running-launchers.service.ts`) omits it
 * and the flag then answers from the spec alone.
 *
 * `cpuWait` is the launch's marker in the pacer's `cpu-wait/` folder, when it has one. A launch that waits for the
 * box's CPU is still `running` — its launcher is alive and owes a receipt — and says so in `cpu_wait` besides: set
 * only while that launcher is PROVED alive and its soul has not started, because a launcher killed outright leaves
 * its marker behind and a pin must not say "Waiting" over a corpse. A caller that reads only the state omits it.
 */
export function classifyLaunch(
  files: SoulLaunchFiles,
  now: number,
  keepS: number = DEFAULT_ENDED_KEEP_S,
  dispatcherChainLaunchIds?: ReadonlySet<string>,
  cpuWait: CpuWaitMarker | null = null,
): SoulLaunchSnapshot | null {
  const { spec, result } = files;
  const startedAt = readNumberOrNull(field(spec, 'started_at'));
  // No spec, or a spec with no start: this directory is not a launch, or not one anything honest
  // could be said about. A `null` drops it rather than putting a phantom on the wall.
  if (spec === null || startedAt === null) return null;

  const ended = result !== null;
  const status = readString(field(result, 'status'));
  const state: SoulLaunchState = ended
    ? stateForStatus(status)
    : files.launcherAlive || files.childAlive
      ? 'running'
      : 'failed';

  const endedAt = ended ? readNumber(field(result, 'ended_at'), startedAt) : null;
  // A launch still out is carried however long it has been out: a single-session gate has no wall cap. An ended launch
  // is carried for `keepS` from its OWN end; a launch that died with no receipt has nothing but its start to age
  // against, and is carried from there. Past the window it is omitted whether or not it was dismissed: the state root
  // holds a fortnight of launches and this lane is a pin list, not an archive.
  if (state !== 'running' && now - (endedAt ?? startedAt) >= keepS) return null;

  const provider = providerOf(spec, result, ended);
  return {
    launch_id: files.launchId,
    // The launcher's own stamp of which conversation made this launch (`solo/launch.py`, from
    // `CLAUDE_CODE_SESSION_ID`). Carried so a chat can anchor a launch the instant the lane shows
    // it — a chain's later stages leave no receipt in any transcript. `null`, never `''`: an empty
    // stamp names nobody, and a client comparing ids must not be able to match it.
    launched_by: readString(field(spec, 'launched_by')) || null,
    // Whether the launch is the dispatcher's own epic work rather than this stamp's chat's. The
    // stamp is the chat an epic was started from, so it cannot say; the chat's live anchoring on
    // the stamp skips a launch that does (`readStampedLaunchIds`).
    dispatcher_work: isDispatcherWork(files.launchId, spec, dispatcherChainLaunchIds),
    role: readString(field(spec, 'role')),
    agent: readString(field(spec, 'agent')),
    // The task the soul was handed, as its brief's first line. `''` when it could not be read —
    // absent is honest, and the row simply carries no description.
    brief: files.briefLine,
    provider,
    model: modelOf(spec, result, ended, files.servedModel),
    // DeepSeek refused this soul or never answered it: the receipt says why, and nothing ran on
    // Claude instead (the launcher never re-routes a soul).
    blocked: readString(field(result, 'provider_blocked')) !== '',
    cpu_wait:
      state === 'running' && cpuWait !== null && files.launcherAlive && !files.childAlive
        ? { launch: files.launchId, since: cpuWait.since, words: cpuWait.words }
        : null,
    state,
    status,
    cause: readString(field(result, 'cause')),
    started_at: startedAt,
    ended_at: endedAt,
    // The receipt's own figures, and NOTHING while it is out: a live soul's spend is not knowable
    // from this side, and a zero would read as "free" rather than as "not yet".
    //
    // AND ONE HALF OR THE OTHER, NEVER BOTH (operator rule, 2026-09-24): `cost_usd` is PAID dollars
    // — a soul on the operator's Claude subscription recorded 0 there (`plan_runner/costs.py:
    // result_cost`), and a pre-rule receipt that stored dollars reads 0 too where the receipt NAMES
    // Claude (`receiptCostUsd`) — and the tokens are THE SUBSCRIPTION'S, `null` throughout where a
    // vendor billed the soul (`receiptTokens`). So a pin draws `$0.28 DeepSeek` with no tokens or
    // `1.2M in · 48k out` with no `$`, never both, and never `$0.00`.
    // `tokens_in`/`tokens_out` are `null` on a receipt written before the split shipped, which is
    // what tells the pin to say the total alone (`spendParts`, `src/shared/spend.ts`)
    // rather than `0 in · 0 out`.
    duration_s: ended ? readNumberOrNull(field(result, 'duration_s')) : null,
    cost_usd: receiptCostUsd(result, ended),
    ...receiptTokens(result, ended, provider),
  };
}

/**
 * Every launch this lane carries, oldest first.
 *
 * `started_at` ascending is the order the pin strip reads in, and the listing is already sorted by
 * name — which is a timestamp for the ids the launcher mints — so two launches of the same second
 * keep a stable order between ticks rather than swapping places and broadcasting a change that is
 * not one.
 *
 * `keepS` bounds the walk twice: the directory listing skips what nothing has written to since the
 * window opened, and the classification drops what ended before it.
 *
 * `servedModelByLaunchId` is the lane's memory of the model each child's log announced, owned by the
 * composition root: a log is read once per launch, not at every reading, and the walk drops the ids the lane
 * no longer carries. Omitted, no child's log is read.
 *
 * `cpuWaitDir` is the pacer's `cpu-wait/` folder, where a launch that is waiting for the box's CPU keeps its marker
 * (`cpu-wait.transport.ts`); read for a launch that has no receipt yet, and omitted by a caller that asks no such thing.
 *
 * `readCache` is the lane's memory between readings (`launch-read-cache.ts`), owned by the composition root: given,
 * the listing, the chain index and every launch's files come through it, and only what the watch named since the
 * last reading, or what is still out, is read again. Omitted, the reading is a full one: a fixture tree, and the
 * full read the lane runs beside its incremental one, ask for that.
 */
export function snapshotLaunches(
  stateDir: string,
  now: number,
  keepS: number = DEFAULT_ENDED_KEEP_S,
  onLaunchError?: (dir: string, message: string) => void,
  servedModelByLaunchId?: Map<string, string>,
  cpuWaitDir?: string,
  readCache?: LaunchReadCache,
): SoulLaunchSnapshot[] {
  const launches: SoulLaunchSnapshot[] = [];
  // One pass over the dispatcher's chains for the whole walk, not one per launch. It reaches back as
  // far as the launches do: a chain's directory is rewritten at each stage, so it is never older than
  // the newest launch it holds.
  const windowStartMs = (now - keepS) * 1000;
  const dispatcherChainLaunchIds = readCache === undefined
    ? readDispatcherChainLaunchIds(stateDir, windowStartMs)
    : readCache.dispatcherChainLaunchIds(stateDir, windowStartMs);
  const listedLaunchIds = readCache === undefined
    ? listLaunchDirs(stateDir, windowStartMs, isLaunchStillOut)
    : readCache.listLaunchDirs(stateDir, windowStartMs);
  for (const name of listedLaunchIds) {
    const dir = path.join(stateDir, name);
    try {
      const files = readCache === undefined
        ? readLaunchFiles(dir, name, servedModelByLaunchId)
        : readCache.launchFiles(dir, name, servedModelByLaunchId);
      const cpuWait = cpuWaitDir === undefined || files.result !== null ? null : readCpuWaitMarker(cpuWaitDir, name);
      const snapshot = classifyLaunch(files, now, keepS, dispatcherChainLaunchIds, cpuWait);
      if (snapshot !== null) launches.push(snapshot);
    } catch (error) {
      // ONE unreadable launch never costs the others their reading — but it must not vanish in
      // silence either, since a launch missing from both the list and the frame is
      // indistinguishable from one that never existed. The composition root owns the saying of
      // it, so it hands a door down; this only decides that there is something to say.
      onLaunchError?.(dir, error instanceof Error ? error.message : String(error));
    }
  }
  if (servedModelByLaunchId !== undefined) forgetUnlistedLaunches(servedModelByLaunchId, listedLaunchIds);
  readCache?.keepOnly(listedLaunchIds);
  return launches.sort((left, right) => left.started_at - right.started_at);
}

/** Drops every launch id the walk no longer lists, so the lane's memory of served models stays as small as the lane. */
function forgetUnlistedLaunches(servedModelByLaunchId: Map<string, string>, listedLaunchIds: readonly string[]): void {
  const listed = new Set(listedLaunchIds);
  for (const launchId of servedModelByLaunchId.keys()) {
    if (!listed.has(launchId)) servedModelByLaunchId.delete(launchId);
  }
}
