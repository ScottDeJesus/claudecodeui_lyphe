import path from 'node:path';

import { dispatchSoulsStateDir } from '@/shared/utils.js';

import { chainsRootBeside, readChainRecord } from './chain-record.transport.js';
import { isDispatcherWork, readDispatcherChainLaunchIds } from './dispatcher-work.service.js';
import { classifyLaunch } from './soul-launch.service.js';
import { laneReadCacheFor } from './launch-read-cache.js';
import { hasLaunchReceipt, listLaunchDirs, readLaunchFiles, readLaunchSpec, type SoulLaunchFiles } from './soul-launch.transport.js';

/**
 * Which conversations have a dispatched soul or chain OUT right now — the half of the sidebar's
 * purple dot that no transcript can answer.
 *
 * A builder or reviewer started through the dispatch door (`plan-runner chain`, `plan-runner soul`)
 * is a separate process. It streams nothing into the chat that launched it, so the chat's own
 * sidechains never show it; the launcher records it instead, in `spec.json`, stamped `launched_by`
 * with the Claude CLI session id whose turn launched it (`solo/launch.py`, from
 * `CLAUDE_CODE_SESSION_ID`). Ownership is read off that stamp and nowhere else — the same rule
 * `session_rails_chains.py` keeps for the rails: a chain belongs to a session iff ONE of its stages
 * was launched from it.
 *
 * THE DISPATCHER'S OWN WORK LIGHTS NOTHING. The stamp names the chat an epic or feature was STARTED
 * from, and the dispatcher stamps every planner outing and every `until_pass` phase-chain stage it
 * launches for the plan with it, so the stamp alone cannot tell the chat's own launch from the
 * dispatcher's: a chat that merely started a feature would show a dot over souls it never launched.
 * Both readings below skip a launch `isDispatcherWork` calls the dispatcher's — the mark on
 * `spec.json`, the `planner` role, or a stage of an `until_pass` chain — the same test the chat's
 * Subagents list applies, so only what a chat launched BY HAND lights it: a soul, or a chain such as
 * an `/inline` one, with the gaps between its stages. The plan's own card shows the dispatcher's work.
 *
 * Two readings, because one alone blinks. A soul is out while the launcher's own classification
 * says `running`. A chain is out while its walker is, and that holds BETWEEN its stages too — the
 * relaunch gap, and the hand-off from builder to review to doc sweep, when no soul is running at
 * all but the work is plainly not over. A chain is owned by every session stamped on ANY of its
 * stages that is not the dispatcher's: the stages the walker launches inherit the stamp of the session
 * that started the chain (measured 2026-10-02, 60 of 60 recent chains carry one stamp throughout), and
 * a stage resumed from another chat can carry that chat's — a chain started with no session to name
 * carries none, and owns nothing.
 *
 * The answer is CLI ids, not app ids: the translation to the conversation the sidebar draws is the
 * app database's, and belongs to the caller. Everything is read off disk with sync calls, like the
 * lane beside it (`snapshotLaunches`), and a record that is missing, torn or half-written is skipped
 * — never thrown.
 */

/**
 * How far back a record may have been written and still be asked about.
 *
 * Six hours, the lane's own keep (`LAUNCH_KEEP_S` in the composition root), and above every cap the
 * launcher puts on a child: one hour for a soul, four for a planner (`solo/record.py:HOUR_S`,
 * `PLANNER_CAP_S`). That ordering is what makes the bound honest — a launch directory's mtime is
 * frozen at its start, so a soul still out is never older than its cap, and RAISING the cap past
 * this window would drop a live soul from the dot mid-run. A chain's directory is rewritten at every
 * stage boundary, so its mtime is at most one stage old; the same window covers it with room to spare.
 */
const RUNNING_WINDOW_S = 6 * 60 * 60;

/** A launcher that has something out: which CLI session launched it, and why it counts. */
export type RunningLauncher = {
  /** The Claude CLI session id stamped `launched_by` — not the app's id for the conversation. */
  cliSessionId: string;
  reason: 'soul' | 'chain';
  /** The launch id (reason `soul`) or chain id (reason `chain`) that makes it true. */
  sourceId: string;
  /**
   * The model the soul runs on: the one its child announced on its log (`servedModel`), else the one its spec asked for, else `''`
   * while neither says. Always `''` for a chain, which is a walker and not a model: its running stage is a soul of its own row.
   */
  model: string;
};

/** What each running soul's log announced as its model, kept across passes so a log is opened once per launch (`readLaunchFiles`). */
const servedModelByLaunchId = new Map<string, string>();

/** The `launched_by` stamp off a parsed spec, or `null` when the launch carries none. */
function launchedBy(spec: unknown): string | null {
  const stamp = spec !== null && typeof spec === 'object' ? (spec as { launched_by?: unknown }).launched_by : undefined;
  return typeof stamp === 'string' && stamp !== '' ? stamp : null;
}

/**
 * Every stamped launch the lane's own classification calls `running`.
 *
 * Measured 2026-10-02: 372 launch directories inside the window, and the full read of each (two
 * pids, a brief) cost 29 ms of a 40 ms pass. Only a launch that names a chat AND has no receipt yet
 * can be a dot, so those two cheap questions go first and the full read is spent on the few that
 * pass — the verdict is still `classifyLaunch`'s, the prefilter only decides who is asked. The
 * dispatcher's own launches are dropped before that read for the same reason: it is an in-memory
 * question, and the launch is not a dot whatever its state.
 */
function listRunningSouls(
  soulsRoot: string,
  nowS: number,
  dispatcherChainLaunchIds: ReadonlySet<string>,
  heldLaunches: readonly SoulLaunchFiles[] | null,
): RunningLauncher[] {
  const running: RunningLauncher[] = [];
  const candidates: ReadonlyArray<{ launchId: string; spec: unknown }> = heldLaunches === null
    ? listUnreceiptedLaunches(soulsRoot, nowS)
    : heldLaunches.filter((files) => files.result === null);
  for (const { launchId, spec } of candidates) {
    try {
      const cliSessionId = launchedBy(spec);
      if (cliSessionId === null || isDispatcherWork(launchId, spec, dispatcherChainLaunchIds)) continue;
      const files = readLaunchFiles(path.join(soulsRoot, launchId), launchId, servedModelByLaunchId);
      if (classifyLaunch(files, nowS, RUNNING_WINDOW_S)?.state === 'running') {
        const asked = spec !== null && typeof spec === 'object' ? (spec as { model?: unknown }).model : undefined;
        running.push({ cliSessionId, reason: 'soul', sourceId: launchId, model: files.servedModel || (typeof asked === 'string' ? asked.trim() : '') });
      }
    } catch {
      // One unreadable launch is a launch not counted this pass — the next pass reads it again.
    }
  }
  return running;
}

/**
 * The launches in the window with no receipt yet, each with its spec, read off disk: what the dot asks when the
 * lane's memory is not there to ask (a hermetic root, or before the lane's first reading). A launch that names no
 * chat is not asked for its receipt.
 */
function listUnreceiptedLaunches(soulsRoot: string, nowS: number): Array<{ launchId: string; spec: unknown }> {
  const launches: Array<{ launchId: string; spec: unknown }> = [];
  for (const launchId of listLaunchDirs(soulsRoot, (nowS - RUNNING_WINDOW_S) * 1000)) {
    try {
      const launchDir = path.join(soulsRoot, launchId);
      const spec = readLaunchSpec(launchDir);
      if (launchedBy(spec) === null || hasLaunchReceipt(launchDir)) continue;
      launches.push({ launchId, spec });
    } catch {
      // One unreadable launch is a launch not counted this pass — the next pass reads it again.
    }
  }
  return launches;
}

/**
 * Every session that launched a stage of a chain whose walker is still walking, by hand.
 *
 * `running` alone is not trusted: a walker killed outright leaves its record at `running` until a
 * reaper settles it, and a dot that stays lit over a corpse is worse than one that blinks. The pid
 * check is the launcher's own (`chain_state.walker_alive`), so a chain counts exactly when the
 * house would call it live.
 *
 * The dispatcher's stages are skipped one by one rather than the chain as a whole, so a chain the
 * dispatcher walks (every stage skipped) owns nobody, while a chain a hand started that has picked
 * up a marked stage still lights the hand's own.
 */
function listRunningChains(
  soulsRoot: string,
  nowS: number,
  dispatcherChainLaunchIds: ReadonlySet<string>,
  heldChainIds: readonly string[] | null,
): RunningLauncher[] {
  const chainsRoot = chainsRootBeside(soulsRoot);
  const running: RunningLauncher[] = [];
  for (const chainId of heldChainIds ?? listLaunchDirs(chainsRoot, (nowS - RUNNING_WINDOW_S) * 1000)) {
    try {
      const chain = readChainRecord(chainsRoot, chainId);
      if (chain === null || chain.status !== 'running' || !chain.walkerAlive) continue;

      const owners = new Set<string>();
      for (const launchId of chain.launchIds) {
        const spec = readLaunchSpec(path.join(soulsRoot, launchId));
        if (isDispatcherWork(launchId, spec, dispatcherChainLaunchIds)) continue;
        const owner = launchedBy(spec);
        if (owner !== null) owners.add(owner);
      }
      for (const cliSessionId of owners) {
        running.push({ cliSessionId, reason: 'chain', sourceId: chainId, model: '' });
      }
    } catch {
      // One unreadable chain is a chain not counted this pass — the next pass reads it again.
    }
  }
  return running;
}

/**
 * The launchers with a soul or a chain out right now, one row per reason: a session with a running
 * builder inside a running chain appears twice, and the caller folds that to one dot.
 *
 * Consumed by the providers module's `session-subagent-runs.service.ts`, which maps each CLI id to
 * the conversation it belongs to and unions the result with what the chat's own sidechains show.
 * `nowS` is epoch SECONDS, the launcher's clock; `soulsRoot` defaults to the lane's own root and is
 * a parameter so a hermetic tree can be read in its place.
 *
 * The dispatcher's chains are indexed ONCE per call and the index serves both readings, over the same
 * window the two listings use: a chain's directory is rewritten at every stage, so a window that
 * reaches a launch reaches the chain that holds it.
 *
 * When `soulsRoot` is the running lane's own root, the window's launches, chains and chain index come from the lane's
 * memory (`launch-read-cache.ts`, {@link laneReadCacheFor}) and only the launches it holds with no receipt are read
 * again; any other root is walked whole.
 */
export function listRunningLaunchers(
  nowS: number = Date.now() / 1000,
  soulsRoot: string = dispatchSoulsStateDir(),
): RunningLauncher[] {
  const windowStartMs = (nowS - RUNNING_WINDOW_S) * 1000;
  const laneCache = laneReadCacheFor(soulsRoot);
  const dispatcherChainLaunchIds = laneCache?.heldDispatcherChainLaunchIds(windowStartMs)
    ?? readDispatcherChainLaunchIds(soulsRoot, windowStartMs);
  return [
    ...listRunningSouls(soulsRoot, nowS, dispatcherChainLaunchIds, laneCache?.heldLaunches(windowStartMs) ?? null),
    ...listRunningChains(soulsRoot, nowS, dispatcherChainLaunchIds, laneCache?.heldChainIds(windowStartMs) ?? null),
  ];
}
