// The transcript engine kept built for the API this supervisor boots. Before each spawn a stale engine (the rule is
// scripts/engine-freshness.mjs) is rebuilt by the one build everyone runs, scripts/build-engine.mjs. Fail open: a
// missing cargo or a failed build is ONE journal line and the boot goes on, because an API without its engine (its
// chats answer TRANSCRIPT_ENGINE_UNAVAILABLE) still serves everything else, and an API that never starts serves nothing.
import { spawn } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';

import { engineStaleness, findCargo } from '../../scripts/engine-freshness.mjs';

/** A cold build is ~13 s here; a fresh box's first one also fetches the pinned toolchain. Past this it is stopped. */
export const ENGINE_BUILD_TIMEOUT_MS = 300_000;
const BUILD_COMMAND = '`npm run build:engine`';
/** Enough of cargo's stderr to hold its error; the whole of a long failure is the hand run's to show. */
const STDERR_TAIL_CHARS = 16_384;

/** Rebuilds the engine under `repo` when it is stale; resolves once it is fresh or the failure is logged. Never throws. */
export async function ensureEngineBuilt({ repo, log }) {
    // An engine the unit points elsewhere is not this checkout's to build.
    if (process.env.TRANSCRIPT_ENGINE_BIN?.trim()) return;
    let staleness;
    try {
        staleness = engineStaleness(repo);
    } catch (error) {
        log(`engine check failed (${error.message}) — booting anyway; run ${BUILD_COMMAND}`);
        return;
    }
    if (staleness === null) return;
    if (findCargo() === null) {
        log(`engine stale (${staleness}) but cargo is not installed — booting without a rebuild; install rustup, then run ${BUILD_COMMAND}`);
        return;
    }
    log(`engine stale (${staleness}) — building it`);
    const startedAt = Date.now();
    const failure = await runBuild(repo);
    const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
    if (failure === null) log(`engine built in ${seconds} s`);
    else log(`engine build failed after ${seconds} s (${failure}) — booting anyway; run ${BUILD_COMMAND} to see why`);
}

/** Runs the build script; resolves null on success, else its cause on one line, and never later than the bound. */
function runBuild(repo) {
    return new Promise((resolve) => {
        // Its own process group, so the bound reaches cargo too: cargo inherits the stderr pipe read here, and a wrapper
        // killed alone left cargo holding that pipe, and the boot, until it ended by itself (measured: 15 s past a 2 s bound).
        const build = spawn(process.execPath, [path.join(repo, 'scripts', 'build-engine.mjs')], { cwd: repo, detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
        let stderrTail = '';
        build.stderr.setEncoding('utf8');
        build.stderr.on('data', (chunk) => { stderrTail = (stderrTail + chunk).slice(-STDERR_TAIL_CHARS); });
        const timer = setTimeout(() => {
            const stopFailure = stopBuildGroup(build.pid);
            // The boot goes on now, not when the group has wound down: the bound is the boot's. A straggler is the
            // unit's cgroup's to reap at the next stop.
            const stopped = stopFailure === null ? 'stopped' : `not stopped (${stopFailure})`;
            resolve(`timed out after ${ENGINE_BUILD_TIMEOUT_MS / 1000} s, ${stopped}: ${firstErrorLine(stderrTail)}`);
        }, ENGINE_BUILD_TIMEOUT_MS);
        build.once('error', (error) => { clearTimeout(timer); resolve(`it could not be run: ${error.message}`); });
        build.once('close', (code, signal) => {
            clearTimeout(timer);
            if (code === 0) { resolve(null); return; }
            resolve(`${signal ? `killed by ${signal}` : `exit ${code}`}: ${firstErrorLine(stderrTail)}`);
        });
    });
}

/** SIGTERM to the build's whole group; null once sent (or the group is already gone), else why it could not be. */
function stopBuildGroup(pid) {
    // -pid names the group, so the pid must be the child's own: never 0 or 1, whose negatives reach far more than it.
    if (!Number.isInteger(pid) || pid <= 1) return `no usable pid (${pid})`;
    try {
        process.kill(-pid, 'SIGTERM');
        return null;
    } catch (error) {
        return error.code === 'ESRCH' ? null : error.message;
    }
}

/** Cargo's first `error` line, else the last line it wrote: the cause, on one line. */
function firstErrorLine(stderr) {
    const lines = stderr.split('\n').map((line) => line.trim()).filter(Boolean);
    return lines.find((line) => line.startsWith('error')) ?? lines.at(-1) ?? 'nothing on stderr';
}
