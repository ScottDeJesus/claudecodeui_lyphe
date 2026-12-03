/**
 * The dev API's down state, and the one repair it earns.
 *
 * When the heals are spent (./heal.mjs) nothing serves the port, and the supervisor still stays up: its watcher is how
 * a cure boots (a save under server/), and an exit would only have Restart=always boot the same failure again — the
 * unit never latches failed, by design (../systemd/cloudcli-server-dev.service). So giving up is made visible instead:
 *   - DOWN_FILE, written when the heals run out and removed by the next server that serves: what a health check reads
 *     (`test -e`, or its JSON: since, detail, node, repo);
 *   - ONE repair chain, launched through the house's self-repair door (~/.claude/scripts/dev_api_repair.py, which
 *     walks heal_reflex_launch's chain) with the failure's first error line.
 * ONCE PER INCIDENT PER SUPERVISOR: the down file is created exclusively and names the supervisor that claimed it. A
 * later supervisor on the same failure launches again only when that claimant is gone: the repair ran in its cgroup,
 * and the unit's control-group teardown ended both (reclaimIncident). The incident ends when a server serves.
 *
 * Operator, 2026-11-18: "instead of alerting me, can we just launch an inline build to fix it when it happens again?"
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

// Overridable so a scratch supervisor keeps its incident apart from the live one's.
const STATE_DIR = process.env.CLOUDCLI_SUPERVISOR_STATE || path.join(os.homedir(), '.claude', 'state', 'dev-supervisor');
export const DOWN_FILE = path.join(STATE_DIR, 'down.json');
const REPAIR_LOG = path.join(STATE_DIR, 'repair.log');
const LAUNCHER = path.join(os.homedir(), '.claude', 'scripts', 'dev_api_repair.py');
// The proof's seam: the launcher writes its brief and records the chain it would start, and starts none.
const DRY_RUN = process.env.CLOUDCLI_REPAIR_DRY_RUN === '1';

/** The heals are spent and nothing serves: record the incident, and launch its repair if this is its first word. */
export function markDown({ repo, detail, log }) {
    const record = {
        since: new Date().toISOString(),
        detail: detail ?? 'the boot printed no error line',
        node: process.version,
        supervisorPid: process.pid,
        repo,
    };
    try {
        fs.mkdirSync(STATE_DIR, { recursive: true });
        fs.writeFileSync(DOWN_FILE, `${JSON.stringify(record)}\n`, { flag: 'wx' });
    } catch (error) {
        if (error.code === 'EEXIST') {
            reclaimIncident(record, log);
            return;
        }
        log(`DOWN — the API is not serving, and ${DOWN_FILE} could not be written (${error.message}): no repair launched`);
        return;
    }
    log(`DOWN — the API is not serving (${DOWN_FILE}): ${record.detail}`);
    launchRepair(record, log);
}

/** A server serves: the incident, if one was open, is over. */
export function markUp(log) {
    try {
        fs.unlinkSync(DOWN_FILE);
    } catch (error) {
        if (error.code !== 'ENOENT') log(`${DOWN_FILE} could not be removed: ${error.message}`);
        return;
    }
    log(`UP — serving again, ${DOWN_FILE} removed`);
}

/**
 * The down file was already there. A claim whose supervisor still lives already has its repair; a claim whose
 * supervisor is gone lost its repair with it (KillMode=control-group), so it is taken over, its `since` kept, and the
 * repair launched again. Without this a restart during the repair left the API down with nothing repairing it.
 */
function reclaimIncident(record, log) {
    let claim;
    try {
        claim = JSON.parse(fs.readFileSync(DOWN_FILE, 'utf8'));
    } catch (error) {
        claim = { since: `an unreadable claim (${error.message})` };
    }
    if (isSupervisor(claim.supervisorPid)) {
        log(`DOWN — the API is not serving; the incident since ${claim.since} already has its repair (${DOWN_FILE})`);
        return;
    }
    const taken = { ...record, since: claim.since ?? record.since };
    try {
        const draft = `${DOWN_FILE}.${process.pid}.tmp`;
        fs.writeFileSync(draft, `${JSON.stringify(taken)}\n`);
        fs.renameSync(draft, DOWN_FILE);
    } catch (error) {
        log(`DOWN — the API is not serving, and the incident could not be taken over (${error.message}): no repair launched`);
        return;
    }
    log(`DOWN — still not serving since ${taken.since}; its repair ended with supervisor pid ${claim.supervisorPid ?? '?'}, launching it again: ${taken.detail}`);
    launchRepair(taken, log);
}

/** Whether a dev supervisor still runs as this pid. Unreadable for another reason counts as alive: no second repair. */
function isSupervisor(pid) {
    if (!Number.isInteger(pid) || pid <= 1) return false;
    try {
        return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes('supervisor.mjs');
    } catch (error) {
        return error.code !== 'ENOENT';
    }
}

function launchRepair(record, log) {
    const args = ['--repo', record.repo, '--detail', record.detail, '--node', record.node, '--state', STATE_DIR];
    if (DRY_RUN) args.push('--dry-run');
    const launcher = spawn(LAUNCHER, args, { detached: true, stdio: 'ignore' });
    launcher.once('error', (error) => log(`the repair could not be launched (${LAUNCHER}): ${error.message}`));
    launcher.once('spawn', () => log(`repair requested${DRY_RUN ? ' (dry run)' : ''} — its answer lands in ${REPAIR_LOG}`));
    launcher.once('exit', (code) => { if (code !== 0) log(`the repair launcher exited ${code}: see ${REPAIR_LOG}`); });
    launcher.unref();
}
