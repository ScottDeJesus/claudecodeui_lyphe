// What both runners of the transcript engine's build share: `npm run build:engine` (./build-engine.mjs) and the dev
// supervisor, which builds it before a boot whenever it is stale (deploy/dev-supervisor/engine.mjs). One cargo lookup,
// one rule for "stale", one place that knows where the binary lands.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ENGINE_NAME = 'transcript-engine';
/** The build's own output under the workspace: never a source, never a reason to rebuild, never watched. */
export const ENGINE_TARGET_DIRECTORY = 'target';

export function engineWorkspace(repo) {
  return path.join(repo, 'rust');
}

/** The binary the server runs by default (server/modules/transcript-engine/engine-process.ts#engineBinaryPath). */
export function engineBinaryPath(repo) {
  return path.join(engineWorkspace(repo), ENGINE_TARGET_DIRECTORY, 'release', ENGINE_NAME);
}

/**
 * Why the engine under `repo` needs building, in a few words, or null when it is fresh or there is no workspace to
 * build. Stale: no binary, or a source under rust/ (outside rust/target/) modified after it. A source is any file
 * but an editor's dropping (isEngineSourceName, the watcher's rule too), so a swap file beside a source reruns nothing.
 * A deletion alone is not seen; what named the deleted file (a mod.rs, a Cargo.toml) changes with it. Throws only what
 * the walk cannot read.
 */
export function engineStaleness(repo) {
  const workspace = engineWorkspace(repo);
  if (!fs.existsSync(path.join(workspace, 'Cargo.toml'))) return null;
  const binary = engineBinaryPath(repo);
  let builtAtMs;
  try {
    builtAtMs = fs.statSync(binary).mtimeMs;
  } catch (error) {
    if (error.code === 'ENOENT') return `no binary at ${path.relative(repo, binary)}`;
    throw error;
  }
  const newer = findSourceNewerThan(workspace, builtAtMs, true);
  return newer === null ? null : `${path.relative(repo, newer)} is newer than the binary`;
}

/** Cargo on PATH, else in $CARGO_HOME/bin, else in $HOME/.cargo/bin (the dev unit's PATH has none of rustup's). */
export function findCargo() {
  const onPath = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean).map((directory) => path.join(directory, 'cargo'));
  const cargoHome = process.env.CARGO_HOME ? [path.join(process.env.CARGO_HOME, 'bin', 'cargo')] : [];
  const home = path.join(process.env.HOME || os.homedir(), '.cargo', 'bin', 'cargo');
  return [...onPath, ...cargoHome, home].find(isExecutable) ?? null;
}

/** Editor droppings, not sources: dotfiles (a vim swap), Emacs locks, backups and an atomic write's temp name. */
const DROPPING_SUFFIXES = ['~', '.swp', '.tmp'];

/** Whether a file of this name under rust/ is an input of the engine's build, for the stale rule and the watcher alike. */
export function isEngineSourceName(name) {
  if (!name || name.startsWith('.') || name.startsWith('#')) return false;
  return !DROPPING_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

function findSourceNewerThan(directory, sinceMs, isWorkspaceRoot) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (isWorkspaceRoot && entry.name === ENGINE_TARGET_DIRECTORY) continue;
      const found = findSourceNewerThan(absolute, sinceMs, false);
      if (found !== null) return found;
      continue;
    }
    if (entry.isFile() && isEngineSourceName(entry.name) && fs.statSync(absolute).mtimeMs > sinceMs) return absolute;
  }
  return null;
}

function isExecutable(filePath) {
  try {
    fs.accessSync(filePath, fs.constants.X_OK);
    return fs.statSync(filePath).isFile();
  } catch {
    return false; // missing or not executable: try the next place
  }
}
