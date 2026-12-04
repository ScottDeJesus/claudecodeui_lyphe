/**
 * A Node version change under the dev API, healed: a native addon compiled for one Node's ABI does not load in
 * another ("Module did not self-register", "NODE_MODULE_VERSION …"), so every boot fails alike until the addon is
 * rebuilt. The supervisor rebuilds the failing package with the Node it runs on — the Node every child runs, since
 * children are spawned with process.execPath (./child.mjs) — then boots again.
 *
 * WHY (2026-12, the operator's other machine): an apt install replaced /usr/bin/node 24 with Ubuntu's 22; at the next
 * restart better-sqlite3 failed every boot, the three heals were spent on code that could not load, and the API
 * stayed down.
 *
 * NEVER NPM: the rebuild runs the package's OWN install script (better-sqlite3's is `prebuild-install || node-gyp
 * rebuild --release`) in the package's folder, with this Node first on PATH and the repo's node_modules/.bin after
 * it — what `npm rebuild` would run, minus npm. The apt swap that changes Node is exactly what takes npm away:
 * NodeSource's nodejs package owns /usr/bin/npm, and Ubuntu's nodejs ships none (Athena, 2026-12-03).
 *
 * ONCE per package until a server serves (clear()): a rebuild that does not cure falls back to the heals.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

// Node's own words for an addon built against another ABI; the first is the one that names no versions.
const ABI_MISMATCH = /did not self-register|NODE_MODULE_VERSION|was compiled against a different Node\.js version/;
const ADDON_PATH = /[^\s'"]*node_modules[\\/][^\s'"]+\.node\b/;
const MODULES = 'node_modules';
const SHELL = '/bin/sh';  // an install script is a shell line, as npm runs it; absolute, so no PATH is needed to find it
const REBUILD_TIMEOUT_MS = 10 * 60_000;  // a compile from source (no prebuilt for this Node) takes minutes, not hours

/**
 * The package whose addon failed for an ABI mismatch — `{ name, dir }`, named from a boot's stderr — or null for any
 * other failure.
 */
export function addonPackageOf(output) {
    if (!ABI_MISMATCH.test(output)) return null;
    const addon = ADDON_PATH.exec(output)?.[0];
    if (!addon) return null;
    const cut = addon.lastIndexOf(MODULES);
    const parts = addon.slice(cut + MODULES.length + 1).split(/[\\/]/);
    const name = parts[0].startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0];
    return { name, dir: path.join(addon.slice(0, cut), MODULES, name) };
}

export function createNativeHeal({ repo, log }) {
    const tried = new Set();
    return {
        /** The package a rebuild is owed for this failed boot, claimed so it is owed once; null when none is. */
        owed(output) {
            const addon = addonPackageOf(output);
            if (addon === null || tried.has(addon.dir)) return null;
            tried.add(addon.dir);
            return addon;
        },
        rebuild: (addon) => rebuildFor(addon, repo, log),
        clear() { tried.clear(); },
    };
}

/** The shell line that builds the package's addon: its install script, else node-gyp for a bare binding.gyp. */
function installCommandOf(dir) {
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    if (typeof manifest.scripts?.install === 'string') return manifest.scripts.install;
    return fs.existsSync(path.join(dir, 'binding.gyp')) ? 'node-gyp rebuild' : null;
}

/** Runs the package's install script for this Node. Answers success. */
async function rebuildFor({ name, dir }, repo, log) {
    let command;
    try {
        command = installCommandOf(dir);
    } catch (error) {
        log(`cannot rebuild ${name}: ${dir}/package.json is unreadable (${error.message}) — the heals take it from here`);
        return false;
    }
    if (command === null) {
        log(`cannot rebuild ${name}: it has no install script and no binding.gyp — the heals take it from here`);
        return false;
    }
    log(`${name} is built for another Node — rebuilding it for ${process.version} (${process.execPath}): ${command}`);
    const binDirs = [path.dirname(process.execPath), path.join(dir, MODULES, '.bin'), path.join(repo, MODULES, '.bin')];
    return new Promise((resolve) => {
        let settled = false;
        const finish = (ok, line) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            log(line);
            resolve(ok);
        };
        const child = spawn(SHELL, ['-c', command], {
            cwd: dir,
            env: { ...process.env, PATH: [...binDirs, process.env.PATH ?? ''].join(path.delimiter) },
            stdio: ['ignore', 'inherit', 'inherit'],
        });
        const timer = setTimeout(() => child.kill('SIGKILL'), REBUILD_TIMEOUT_MS);
        child.once('error', (error) => finish(false, `rebuild of ${name} could not start: ${error.message}`));
        child.once('exit', (code, signal) => finish(code === 0, code === 0
            ? `rebuilt ${name} for ${process.version}, booting again`
            : `rebuild of ${name} failed (${signal ?? code}) — the heals take it from here`));
    });
}
