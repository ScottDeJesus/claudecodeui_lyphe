// The dev API's supervisor: it boots the edited server BESIDE the running one and retires the old
// one only once the new one is listening, so a save under server/ never leaves :3011 unanswered.
// The watcher this replaces killed first and booted after, which made every edit a gap and every
// broken edit an outage. A save is HELD while the serving API reports itself busy (Kaylee in a turn, his press,
// her voice, his last words, a chat run), so no builder's edit cuts him off mid-sentence; his own restart and a
// requested reboot are never held. A dead, failed or silent child is booted again, three times in a row at most
// (./heal.mjs). Mechanism, log lines and failure table: ./README.md.
import path from 'node:path';
import process from 'node:process';

import { engineWorkspace } from '../../scripts/engine-freshness.mjs';
import { BOOT_TIMEOUT_MS, spawnServer } from './child.mjs';
import { markDown, markUp } from './down.mjs';
import { ensureEngineBuilt } from './engine.mjs';
import { createHeals, createSilenceWatch, MAX_HEALS, RETRY_DELAY_MS, SILENCE_MS } from './heal.mjs';
import { blockersOf, createSaveHold, describe, parseHoldReport } from './hold.mjs';
import { createNativeHeal } from './native.mjs';
import { watchEngineDir, watchServerDir } from './watch.mjs';

const REPO = path.resolve(import.meta.dirname, '../..');
const WATCH_DIR = path.join(REPO, 'server');
const ENGINE_DIR = engineWorkspace(REPO);

const children = new Set();  // every child spawned and not yet exited, whatever its role
let serving = null;  // the child that answered READY and holds the port
// The serving child that asked for the cycle now running; it is owed an answer if that cycle's boot
// fails. Set by its `reboot`, cleared either by that answer or by the handover it asked for.
let rebootRequester = null;
let pending = null;  // a child still booting; nothing is listening on its behalf yet
let queued = false;  // a reboot request arrived while a boot or a retirement was in flight
let busy = false;    // a cycle owns the children right now
let building = false;  // that cycle is rebuilding the transcript engine before its spawn (./engine.mjs)
let stopping = false;
let carrying = null;  // the saves the running cycle was released for: how many, and when the first settled (the ceiling's clock)
const reportedReasons = new WeakMap();  // child → the reasons it last reported; absent until it reports

const log = (message) => console.log(`[supervisor] ${message}`);

// The settled saves waiting for the serving API to be quiet (./hold.mjs). A save is released into a cycle whose
// successor is stopped, and the saves put back, if the server went busy again while it booted.
const saves = createSaveHold({
    log,
    readReasons: () => (serving === null ? null : reportedReasons.get(serving)),
    // A running cycle owns the children and asks again when it ends.
    canRelease: () => !stopping && !busy,
    release: (carried) => { carrying = carried; requestCycle('save'); },
});

/** Node's own record of how a child ended — no second copy of that fact is kept here. */
const exitReason = (child) => child.signalCode ?? String(child.exitCode);

// The heals of a dead, failed or silent child (./heal.mjs).
const heals = createHeals();
const GIVING_UP = `it died ${MAX_HEALS} times on this code, waiting for the next change`;
let retryTimer = null;  // the one pending retry of a boot that failed with nothing serving
const silenced = new WeakSet();  // children killed for silence: their last SILENCE_MS was hung, not served
const silence = createSilenceWatch({ onSilent: killSilent });
// The rebuild owed a boot that died on an addon built for another Node (./native.mjs).
const nativeHeal = createNativeHeal({ repo: REPO, log });

/**
 * One line for a boot that never became the serving server, and returns the detail it logged.
 * The requester of a reboot that failed is owed the journal's own words, not a second summary of
 * them that could read differently.
 */
function reportFailedBoot(attempt, failure) {
    const kept = serving !== null;
    if (failure.timedOut) {
        const detail = `boot timed out after ${BOOT_TIMEOUT_MS / 1000} s`;
        log(`${detail} — ${kept ? 'previous server kept' : 'no previous server'}`);
        return detail;
    }
    const detail = attempt.firstErrorLine() ?? failure.message;
    if (kept) log(`boot failed — previous server kept: ${detail}`);
    else log(`boot failed — no previous server: ${detail}`);
    return detail;
}

/**
 * A serving child that dies on its own is booted again. A held save goes first, as it always did; otherwise a heal,
 * while the budget lasts (./heal.mjs): three deaths in a row with no stable server between them is a crash loop on
 * this code, and the supervisor then waits for the next change instead of feeding it.
 */
function watchForCrash(attempt, pid) {
    const servingSince = Date.now();
    attempt.child.once('exit', () => {
        // A retirement, or our own shutdown: both already have their line.
        if (stopping || serving !== attempt) return;
        serving = null;
        const reason = exitReason(attempt.child);
        // Nothing is serving, so nothing is left to protect: a save held for it goes now.
        saves.ask();
        // That save's boot, or one already booting or queued, puts code back on the port: no heal is owed. Not `busy`:
        // a cycle that is only retiring this child's predecessor, or stopping a failed boot, brings nothing back.
        if (pending !== null || building || queued) { log(`server pid ${pid} exited (${reason}): a boot is already on its way`); return; }
        const servedMs = Date.now() - servingSince - (silenced.has(attempt) ? SILENCE_MS : 0);
        const heal = heals.next(servedMs);
        if (heal === null) {
            log(`server pid ${pid} exited (${reason}): ${GIVING_UP}`);
            markDown({ repo: REPO, detail: `server pid ${pid} exited (${reason}) after serving`, log });
            return;
        }
        log(`server pid ${pid} exited (${reason}): heal ${heal} of ${MAX_HEALS}, booting it again`);
        requestCycle('immediate');
    });
}

/** A boot that failed with nothing serving is tried once more after RETRY_DELAY_MS, while the heals last. */
function healFailedBoot(detail) {
    const heal = heals.next(0);
    if (heal === null) {
        log(GIVING_UP);
        markDown({ repo: REPO, detail, log });
        return;
    }
    log(`heal ${heal} of ${MAX_HEALS}, booting again in ${RETRY_DELAY_MS / 1000} s`);
    clearRetry();
    retryTimer = setTimeout(() => { retryTimer = null; requestCycle('immediate'); }, RETRY_DELAY_MS);
}

/** The boot died on an addon compiled for another Node: rebuilt for this one, it boots again; a failed rebuild spends a heal. */
async function rebootAfterRebuild(addon, detail) {
    if (await nativeHeal.rebuild(addon)) { requestCycle('immediate'); return; }
    if (serving === null) healFailedBoot(detail);
}

function clearRetry() {
    clearTimeout(retryTimer);
    retryTimer = null;
}

/** The serving child stopped beating: killed through its own handle, so its exit takes the crash rule above. */
function killSilent(attempt) {
    if (stopping || attempt !== serving) return;
    log(`server pid ${attempt.child.pid} silent for ${SILENCE_MS / 1000} s, killing it`);
    silenced.add(attempt);
    attempt.child.kill('SIGKILL');
}

/**
 * Releases a child that booted beside a predecessor and has been holding its sole-server duties.
 * Every caller must have established that the predecessor's process is GONE — while it lived its
 * keepalive hosts were live, and the successor's re-adoption ends those sessions with SIGHUP
 * (host.js:198-204). This is the ONE place the takeover is sent, so "exactly once per handover
 * child" is a property of the call sites and not of a flag.
 */
function handOver(next, pid) {
    next.child.send({ type: 'takeover' }, (error) => {
        // Claimed only once the word has actually landed on a child that is still the serving one.
        // A successor can die inside the retirement window — up to STOP_TIMEOUT_MS of it, while a
        // predecessor refuses SIGTERM — and its own exit handler has already emptied `serving` by
        // then, so the state needs no repair. The LINE would be the whole lie: a journal claiming a
        // completed handover to a dead pid, and a verification grep finding that success sitting
        // beside an unbound port.
        if (error) console.error(`[supervisor] takeover to pid ${pid} failed: ${error.message}`);
        else if (serving === next) log(`handover complete — serving pid ${pid}`);
    });
}

async function retire(previous, next, pid) {
    const oldPid = previous.child.pid;
    silence.drop(previous);
    // Awaited to its exit, never merely signalled: see handOver above for what a live predecessor
    // costs the sessions of a successor that re-adopts too early.
    await previous.stop();
    // The handover answered the request that asked for it, so nothing is owed this child any more.
    if (rebootRequester === previous) rebootRequester = null;
    log(`retired pid ${oldPid} (${exitReason(previous.child)})`);
    handOver(next, pid);
}

/** A child's message: its restart-hold report, or (from the serving one only) a request for its own handover. */
function onChildMessage(attempt, message) {
    silence.heard(attempt, message);
    const reasons = parseHoldReport(message);
    if (reasons !== null) {
        reportedReasons.set(attempt, reasons);
        if (serving === attempt) saves.ask();
        return;
    }
    // A `reboot` from the serving child is the API asking for its own handover, and it is honoured only while the
    // sender still holds the port: a predecessor winding down would otherwise start a cycle nobody asked for,
    // whose answer would land on a dying process.
    if (serving !== attempt || message?.type !== 'reboot') return;
    // The reason is free text on its way into this process's own journal, which is the only
    // receipt this protocol has: a reason that is not a string is not this shape and is ignored
    // whole, and line breaks are flattened so that no reason can ever write a second, forged
    // `[supervisor]` line beneath the request that carried it.
    if (typeof message.reason !== 'string') return;
    log(`reboot requested by pid ${attempt.child.pid}: ${message.reason.replace(/[\r\n]+/g, ' ')}`);
    rebootRequester = attempt;
    requestCycle('immediate');
}

/**
 * A boot of the edited server. `kind` is why: a settled `save` is released only when the serving API is quiet, and
 * its successor is stopped if that API went busy again while it booted; an `immediate` one (the first boot, a
 * requested reboot) never waits.
 */
async function bootOnce(kind) {
    // The engine before the child: a stale one is rebuilt while the previous server serves, and a build that fails
    // still boots the child (./engine.mjs never throws).
    building = true;
    try { await ensureEngineBuilt({ repo: REPO, log }); } finally { building = false; }
    if (stopping) return;

    // Read once, at spawn: this is what the child was TOLD, and the child holds its duties on that
    // word alone. The serving slot can empty underneath a boot (see the crash path below).
    const deferred = serving !== null;
    const attempt = spawnServer({ repo: REPO, handover: deferred });
    children.add(attempt);
    // The code on disk, loaded now, already holds every save settled so far: they wait no more, whichever kind of boot
    // this is. (A reboot request's boot carries the saves held when it was asked for; without this the cycle's end would
    // release them into a second restart straight after the takeover.)
    saves.carry();
    attempt.child.once('exit', () => { children.delete(attempt); silence.drop(attempt); });
    // From spawn, not from READY: the first report a child makes lands right behind its `ready`.
    attempt.child.on('message', (message) => onChildMessage(attempt, message));
    pending = attempt;
    log(`boot: pid ${attempt.child.pid}`);

    let pid = null;
    let failure = null;
    try { pid = await attempt.ready; } catch (error) { failure = error; }

    // Superseded while it booted: the cycle already signalled it and cleared the slot, so all that
    // is left is reaping it — which is what keeps exactly one child here between bursts.
    if (pending !== attempt) { await attempt.stop(); return; }
    pending = null;

    if (failure) {
        // Reported BEFORE the stop, never after: a child wedged enough to need the SIGKILL
        // escalation holds stop() for its full 10 s, and the line explaining a stalled restart
        // must not queue behind the stall it explains.
        if (!stopping) {
            const detail = reportFailedBoot(attempt, failure);
            // An addon built for another Node fails every boot alike: it is rebuilt once and booted again (below),
            // never a heal spent on code that cannot load.
            const addon = failure.timedOut ? null : nativeHeal.owed(attempt.bootOutput());
            if (addon === null && serving === null) healFailedBoot(detail);
            // The child that asked for this cycle is still on the port, and it is owed the answer:
            // the same words the journal just got, so both sides name one failure. Its channel is
            // checked, never `send` — the method outlives the channel (supervised-boot.ts:19-29).
            if (rebootRequester !== null && rebootRequester === serving && rebootRequester.child.connected) {
                const requesterPid = rebootRequester.child.pid;
                rebootRequester.child.send({ type: 'reboot-failed', detail }, (error) => {
                    if (error) console.error(`[supervisor] reboot-failed to pid ${requesterPid} failed: ${error.message}`);
                });
                log(`reboot failed — told pid ${requesterPid}`);
                rebootRequester = null;
            }
            if (addon !== null) await rebootAfterRebuild(addon, detail);
        }
        // The old server is never touched on this path; a hung boot is, or it would linger forever.
        await attempt.stop();
        return;
    }

    // A save's successor is READY, but the serving server may have gone busy while it booted. Two servers must not
    // share the port for as long as that lasts (a conversation can run for an hour), and the successor's duties wait
    // for a takeover that only a retirement sends: so it is stopped and the saves wait again, at their old clock.
    // One more boot, a few seconds, once the server is quiet.
    if (kind === 'save' && serving !== null) {
        const blockers = blockersOf(reportedReasons.get(serving), Date.now() - carrying.since);
        if (blockers.length > 0) {
            log(`pid ${pid} is ready, but the server went busy while it booted — stopping it; the saves wait again on: ${describe(blockers)}`);
            saves.putBack(carrying);
            await attempt.stop();
            return;
        }
    }
    const previous = serving;
    serving = attempt;
    watchForCrash(attempt, pid);
    // A server serves: an open down incident is over, and an addon may be rebuilt again if it ever breaks again.
    markUp(log);
    nativeHeal.clear();
    if (previous) {
        log(`handover: pid ${pid} ready — retiring pid ${previous.child.pid}`);
        await retire(previous, attempt, pid);
        return;
    }
    if (deferred) {
        // The predecessor died on its own while this child booted; its own exit line is already in
        // the log above, and `serving` emptied with it. The duties are owed the moment that process
        // is gone — and it is gone. Without this the API would serve while every keepalive host it
        // was spawned to inherit stayed unadopted, with nothing left alive to send the word.
        handOver(attempt, pid);
        return;
    }
    // A first boot has no predecessor to wait for, so it ran its duties before it listened.
    log(`serving pid ${pid}`);
}

async function cycle(kind) {
    if (busy) return;
    busy = true;
    try {
        do {
            queued = false;
            try {
                await bootOnce(kind);
            } catch (error) {
                // Defect insurance: this process must outlive anything one boot can do to it — and
                // must not leave its child behind. A leaked one still binds the port with
                // reusePort, and the kernel would split live requests between it and its successor.
                if (pending) { void pending.stop(); pending = null; }
                log(`boot aborted: ${error.message}`);
            }
            // Only a reboot request re-queues a cycle, and a reboot request is never held.
            kind = 'immediate';
        } while (queued && !stopping);
    } finally {
        busy = false;
        carrying = null;
        // Saves that settled while this cycle ran have not been asked about yet.
        saves.ask();
    }
}

/** A save settled (the watcher's trailing debounce has passed): it joins the saves waiting for a quiet server. */
function onChange(relativePath) {
    if (stopping) return;
    log(`change: ${relativePath}`);
    // New code earns new heals, and a retry of the old code is moot.
    clearRetry();
    heals.clear();
    saves.add();
}

/**
 * Starts a cycle: the edited server booted beside this one. A released save and a serving child's reboot
 * request want the same thing of this process — the code on disk put on the port — so they share these
 * rules rather than each keeping a copy of them. `kind` is `save` for a release (its successor is stopped if the
 * server went busy again while it booted) and `immediate` for a request, which waits for nothing.
 */
function requestCycle(kind) {
    if (stopping) return;

    if (pending) {
        // The booting child already loaded the previous version of this file, so there is nothing
        // to salvage; leaving it alive would give this process two children racing for one port.
        log('change during boot — restarting boot');
        const superseded = pending;
        pending = null;
        queued = true;
        void superseded.stop();
        return;
    }
    // A retirement is finishing: the running cycle picks it up.
    if (busy) { queued = true; return; }
    void cycle(kind);
}

async function shutdown(signal) {
    if (stopping) return;
    stopping = true;
    log(`stopping (${signal})`);
    closeWatcher();
    closeEngineWatcher();
    saves.close();
    silence.close();
    clearRetry();
    // Every live child, not just the two the state machine names: one may be mid-retirement and
    // reachable only from retire()'s own frame. Awaited, never fired and forgotten — exiting first
    // would orphan a server on the port with its own SIGKILL timer dead alongside this process.
    await Promise.all([...children].map((child) => child.stop()));
    process.exit(0);
}

log(`watching ${WATCH_DIR}`);
const closeWatcher = watchServerDir(WATCH_DIR, onChange);
const closeEngineWatcher = watchEngineDir(ENGINE_DIR, onChange);
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { void shutdown(signal); });
void cycle('immediate');
