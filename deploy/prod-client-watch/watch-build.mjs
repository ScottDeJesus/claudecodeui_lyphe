// The production client's build watcher: runs scripts/prod-client-build.sh when a build input is saved.
//
// The script owns the list of inputs (`--inputs`) and the decision whether anything changed since the
// last build's start; this process only decides WHEN to ask. Each directory input is watched as a tree
// (deploy/tree-watch/tree-watch.mjs); the repo root is watched for every input's name, which covers the
// file inputs and a directory input created or replaced whole. A burst of saves runs the script once,
// QUIET_MS after its last event and never later than MAX_WAIT_MS after its first. The script also runs
// once at this process's start, so whatever landed while it was down is built on the way up; systemd's
// Restart=always is what brings it back. One build at a time: a burst that settles during a build runs
// the script once more when that build ends. SIGTERM stops the watching and exits once a running build
// has ended (the unit's KillMode=mixed sends it to this process alone).
//
// cloudcli-client-prod is a `vite preview` that reads its config, the config's plugins and helpers and the
// Gemini budget relay only at its start (INV-11833), so a fresh bundle alone leaves it on the old config. The
// watcher restarts it: once after a build lands whose burst touched a file the preview reads at start, and once
// on a settled save to the relay, which is no bundle input and starts no build (it waits for a running build).
// What is owed lives in memory, so a watcher that stopped owing one reads it back on the way up: when anything the
// preview reads at start is newer than the preview's own start, the start build ends in a restart.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { createBurst, watchTree } from '../tree-watch/tree-watch.mjs';

const REPO = path.resolve(import.meta.dirname, '../..');
const BUILD_SCRIPT = path.join(REPO, 'scripts/prod-client-build.sh');
// Twenty quiet seconds: a builder's multi-file edit is one build, and :5184 trails a save by ~50 s.
const QUIET_MS = 20_000;
// A stream of saves that never pauses still reaches :5184 every two minutes at most.
const MAX_WAIT_MS = 120_000;
// Editor droppings that are not inputs: vim swap and backup files, Emacs lock and autosave names,
// the temp name an atomic write lands under.
const DROPPING_SUFFIXES = ['~', '.swp', '.tmp'];
const DROPPING_PREFIXES = ['#', '.#'];
const LOG_PREFIX = '[prod-build-watch]';
const PREVIEW_UNIT = 'cloudcli-client-prod';
// What the preview reads only at its start, beside the bundle: a save here needs a restart after its build.
// .env is read by vite.config.js through loadEnv (HOST, SERVER_PORT/PORT for the proxy targets, VITE_ALLOWED_HOSTS).
// `shared` and `vite-plugins` themselves are a directory replaced whole, as the root's watch reports it.
const PREVIEW_START_FILES = new Set(['vite.config.js', 'shared/networkHosts.js', 'package.json', '.env', 'shared', 'vite-plugins']);
const PREVIEW_START_DIRS = ['vite-plugins/'];
// The relay the preview proxies through: read at the preview's start, never by the bundle.
const RELAY = 'server/shared/gemini-budget-relay.ts';
// A relay save needs no build to wait for, so its settle is short.
const RELAY_QUIET_MS = 2_000;
const RELAY_MAX_WAIT_MS = 10_000;

const inputs = readInputs();
const notBundled = readNotBundled();
// A copy of this watcher run over another checkout (the suite's scratch rigs) must never restart the live preview.
const isPreviewOurs = readPreviewServesRepo();
/** The running build's child process, or null. */
let building = null;
/** Why the next build runs, when a change settled during the running one; null otherwise. */
let rerunReason = null;
let isStopping = false;
let exitCode = 0;
/** Whether a save since the running build's start touched what the preview reads at its start. */
let isPreviewStale = false;
/** Whether a relay save settled during a build, so the preview restarts when that build ends. */
let isRelayRestartPending = false;
/** The running preview restart's child process, or null. */
let restarting = null;
let isRestartAgain = false;
/** Directory input name → its tree watch and the inode it was armed on. */
const trees = new Map();
// One settle for every input: a build waits for quiet across all of them, not inside one.
const inputBurst = createBurst({ settleMs: QUIET_MS, maxWaitMs: MAX_WAIT_MS, onSettled: (name) => requestBuild(`change: ${name}`) });
const relayBurst = createBurst({ settleMs: RELAY_QUIET_MS, maxWaitMs: RELAY_MAX_WAIT_MS, onSettled: relaySettled });
// The root's watch is armed before any input is looked at, so a directory input born meanwhile is
// either seen by the look or reported by the watch.
const rootWatcher = watchRoot();
const relayWatcher = watchRelay();
for (const name of inputs) armTreeIfDirectory(name);
if (isPreviewBehindItsInputs()) isPreviewStale = true;
console.log(`${LOG_PREFIX} watching ${trees.size} directory inputs and ${inputs.length} names in ${REPO}`);
requestBuild('start');
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

/**
 * The paths under an input the bundle never reads, as the build script lists them: find -path patterns, where
 * `*` spans directories. Only `*` is spoken; a pattern using more of find's glob is refused at start.
 */
function readNotBundled() {
    const listed = execFileSync(BUILD_SCRIPT, ['--not-bundled'], { cwd: REPO, encoding: 'utf8' });
    return listed.split('\n').filter((pattern) => pattern !== '').map((pattern) => {
        if (/[?[\]\\]/.test(pattern)) throw new Error(`${BUILD_SCRIPT} --not-bundled: unsupported pattern ${pattern}`);
        const literal = pattern.split('*').map((part) => part.replace(/[.+^${}()|]/g, '\\$&'));
        return new RegExp(`^${literal.join('.*')}$`);
    });
}

/** Whether a repo-relative path under an input can reach the bundle. */
function isBundled(repoPath) {
    return !notBundled.some((pattern) => pattern.test(repoPath));
}

/** The build inputs, as the script that builds from them lists them. */
function readInputs() {
    const listed = execFileSync(BUILD_SCRIPT, ['--inputs'], { cwd: REPO, encoding: 'utf8' });
    const names = listed.split('\n').filter((name) => name !== '');
    if (names.length === 0) throw new Error(`${BUILD_SCRIPT} --inputs listed no inputs`);
    return names;
}

/** Whether a path under a directory input is a save worth a build (not an editor's dropping). */
function isInputFile(relativePath) {
    const name = path.basename(relativePath);
    if (DROPPING_PREFIXES.some((prefix) => name.startsWith(prefix))) return false;
    return !DROPPING_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

function watchRoot() {
    const names = new Set(inputs);
    const watch = fs.watch(REPO, (_event, filename) => {
        if (!filename) return;
        const name = filename.toString();
        if (!names.has(name)) return;
        armTreeIfDirectory(name);
        noteInput(name);
    });
    // Without the root's watch a file input's save goes unseen: stop, and let Restart=always arm a fresh one.
    watch.on('error', (error) => {
        console.error(`${LOG_PREFIX} watch error on ${REPO}: ${error.message}`);
        shutdown('root watch lost', 1);
    });
    return watch;
}

/** Hands a save to the shared settle, remembering whether the preview must restart after its build. */
function noteInput(repoPath) {
    if (readsAtPreviewStart(repoPath)) isPreviewStale = true;
    inputBurst.add(repoPath);
}

function readsAtPreviewStart(repoPath) {
    return PREVIEW_START_FILES.has(repoPath) || PREVIEW_START_DIRS.some((dir) => repoPath.startsWith(dir));
}

/** Whether a file the preview reads at its start changed after the preview started (one read, at this process's start). */
function isPreviewBehindItsInputs() {
    if (!isPreviewOurs) return false;
    const startedAtMs = previewStartedAtMs();
    if (startedAtMs === null) return false;
    const files = [...PREVIEW_START_FILES].filter((name) => !name.includes('/') || statOrNull(path.join(REPO, name))?.isFile());
    files.push(RELAY);
    for (const dir of PREVIEW_START_DIRS) {
        const absolute = path.join(REPO, dir);
        if (!statOrNull(absolute)?.isDirectory()) continue;
        for (const entry of fs.readdirSync(absolute, { recursive: true })) {
            const repoPath = path.join(dir, entry.toString());
            if (isBundled(repoPath)) files.push(repoPath);
        }
    }
    const changed = files.find((name) => {
        const stat = statOrNull(path.join(REPO, name));
        return stat?.isFile() && stat.mtimeMs > startedAtMs;
    });
    if (changed) console.log(`${LOG_PREFIX} ${changed} changed after ${PREVIEW_UNIT} started; it restarts after the start build`);
    return changed !== undefined;
}

/**
 * Whether the preview unit serves this checkout. When systemd names the unit's WorkingDirectory and it is not REPO,
 * this process watches someone else's tree and restarts nothing. A unit that names none gives no evidence either
 * way, so the restart (the cure) stays on.
 */
function readPreviewServesRepo() {
    let directory = '';
    try {
        directory = execFileSync('systemctl', ['show', PREVIEW_UNIT, '-p', 'WorkingDirectory', '--value'], { encoding: 'utf8' }).trim();
    } catch (error) {
        console.error(`${LOG_PREFIX} could not read ${PREVIEW_UNIT}'s WorkingDirectory (${error.message}); restarts stay on`);
        return true;
    }
    if (directory === '' || path.resolve(directory) === REPO) return true;
    console.log(`${LOG_PREFIX} ${PREVIEW_UNIT} serves ${directory}, not ${REPO}: this watcher restarts nothing`);
    return false;
}

/** The preview unit's main process start in epoch ms, or null when systemd cannot say (then nothing is owed). */
function previewStartedAtMs() {
    let answer = '';
    try {
        answer = execFileSync('systemctl', ['show', PREVIEW_UNIT, '-p', 'ExecMainStartTimestamp', '--timestamp=unix', '--value'], { encoding: 'utf8' }).trim();
    } catch (error) {
        console.error(`${LOG_PREFIX} could not read ${PREVIEW_UNIT}'s start (${error.message}); no start-up restart`);
        return null;
    }
    const seconds = /^@(\d+)$/.exec(answer);
    if (!seconds) return null;
    return Number(seconds[1]) * 1000;
}

/** Watches the relay's directory (an atomic save replaces the file's inode) for the relay's name. */
function watchRelay() {
    const directory = path.join(REPO, path.dirname(RELAY));
    if (!statOrNull(directory)?.isDirectory()) {
        console.error(`${LOG_PREFIX} ${directory} is not a directory; relay saves will not restart ${PREVIEW_UNIT}`);
        return null;
    }
    const watch = fs.watch(directory, (_event, filename) => {
        if (filename?.toString() === path.basename(RELAY)) relayBurst.add(RELAY);
    });
    // Without it a relay save leaves the preview on the old relay: stop, and let Restart=always arm a fresh one.
    watch.on('error', (error) => {
        console.error(`${LOG_PREFIX} watch error on ${directory}: ${error.message}`);
        shutdown('relay watch lost', 1);
    });
    return watch;
}

function relaySettled() {
    // A restart mid-build would come up beside a half-swapped tree's predecessor; wait for the build to land.
    if (building) {
        isRelayRestartPending = true;
        return;
    }
    restartPreview(`change: ${RELAY}`);
}

/** Restarts the preview unit, one restart at a time; a request during one runs once more after it. */
function restartPreview(reason) {
    if (isStopping || !isPreviewOurs) return;
    if (restarting) {
        isRestartAgain = true;
        return;
    }
    console.log(`${LOG_PREFIX} restarting ${PREVIEW_UNIT} (${reason})`);
    const child = spawn('sudo', ['-n', 'systemctl', 'restart', PREVIEW_UNIT], { stdio: ['ignore', 'inherit', 'inherit'] });
    restarting = child;
    let hasEnded = false;
    const end = (failure) => {
        if (hasEnded) return;
        hasEnded = true;
        restarting = null;
        if (failure !== null) console.error(`${LOG_PREFIX} restart of ${PREVIEW_UNIT} failed (${failure}; ${reason}); it still runs its old config`);
        if (!isRestartAgain) return;
        isRestartAgain = false;
        restartPreview(`${reason}, asked again during the last restart`);
    };
    child.on('error', (error) => end(`could not start sudo: ${error.message}`));
    child.on('exit', (code, signal) => end(code === 0 ? null : (signal ?? `exit ${code}`)));
}

/** (Re)arms the tree watch of a directory input when it is a directory not yet watched on this inode. */
function armTreeIfDirectory(name) {
    if (isStopping) return;
    const absolute = path.join(REPO, name);
    const stat = statOrNull(absolute);
    const armed = trees.get(name);
    if (armed && stat?.isDirectory() && stat.ino === armed.ino) return;
    armed?.close();
    trees.delete(name);
    if (!stat?.isDirectory()) return;
    const close = watchTree(absolute, {
        isWatched: (relativePath) => isInputFile(relativePath) && isBundled(path.join(name, relativePath)),
        // The tree hands each save straight on; the shared settle does the waiting.
        settleMs: 0,
        maxWaitMs: null,
        onChange: (relativePath) => noteInput(path.join(name, relativePath)),
        log: logLine,
    });
    trees.set(name, { ino: stat.ino, close });
}

/** The input's stat, or null when it is not there — the root's watch reports it if it appears. */
function statOrNull(absolute) {
    try {
        return fs.statSync(absolute);
    } catch (error) {
        if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
        throw error;
    }
}

function requestBuild(reason) {
    if (isStopping) return;
    if (building) {
        rerunReason = reason;
        return;
    }
    startBuild(reason);
}

function startBuild(reason) {
    console.log(`${LOG_PREFIX} building (${reason})`);
    // The saves this build answers: a later one lands in the next build and is that build's to restart for.
    const restartsPreview = isPreviewStale;
    isPreviewStale = false;
    const child = spawn(BUILD_SCRIPT, ['--wait-lock'], { cwd: REPO, stdio: ['ignore', 'inherit', 'inherit'] });
    building = child;
    let hasEnded = false;
    const end = (outcome) => {
        if (hasEnded) return;
        hasEnded = true;
        buildEnded(outcome, restartsPreview);
    };
    child.on('error', (error) => end(`could not start: ${error.message}`));
    child.on('exit', (code, signal) => end(code === 0 ? null : (signal ?? `exit ${code}`)));
}

/** `failure` is null for a clean exit, else what went wrong; `restartsPreview` says the build's saves need a restart. */
function buildEnded(failure, restartsPreview) {
    building = null;
    // A failed build leaves the script's stamp untouched, so the next run retries what it missed, restart included.
    if (failure !== null) {
        console.error(`${LOG_PREFIX} build failed (${failure}); the next save retries it`);
        if (restartsPreview) isPreviewStale = true;
    }
    if (isStopping) process.exit(exitCode);
    const isConfigBuilt = failure === null && restartsPreview;
    if (isConfigBuilt || isRelayRestartPending) {
        const why = isConfigBuilt ? 'a build of its config landed' : `change: ${RELAY}, settled during the last build`;
        isRelayRestartPending = false;
        restartPreview(why);
    }
    if (rerunReason === null) return;
    const reason = rerunReason;
    rerunReason = null;
    startBuild(`${reason}, settled during the last build`);
}

function shutdown(reason, code = 0) {
    if (isStopping) return;
    isStopping = true;
    exitCode = code;
    console.log(`${LOG_PREFIX} stopping (${reason})${building ? '; waiting for the running build to end' : ''}`);
    inputBurst.cancel();
    relayBurst.cancel();
    rootWatcher.close();
    relayWatcher?.close();
    for (const { close } of trees.values()) close();
    trees.clear();
    rerunReason = null;
    if (!building) process.exit(exitCode);
}

function logLine(message, kind) {
    const line = `${LOG_PREFIX} ${message}`;
    if (kind === 'error') console.error(line);
    else console.log(line);
}
