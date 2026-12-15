#!/usr/bin/env node
// Builds CloudCLI's Rust workspace: the transcript engine (rust/transcript-engine) for the server's door to it
// (server/modules/transcript-engine/), and lean-context (rust/lean-context). Run as `npm run build:engine`, and by the dev supervisor before a boot
// whenever the engine is stale (deploy/dev-supervisor/engine.mjs; the rule is ./engine-freshness.mjs).
// The server runs the binary per call, so a rebuilt engine is live at the next call: no restart.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { engineBinaryPath, engineWorkspace, findCargo } from './engine-freshness.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WORKSPACE = engineWorkspace(REPO_ROOT);
const RUSTUP_INSTALL_LINE =
  "curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --no-modify-path --profile minimal --default-toolchain none";

const cargo = findCargo();
if (!cargo) {
  console.error('[build-engine] cargo was found neither on PATH, nor in $CARGO_HOME/bin, nor in $HOME/.cargo/bin. Install rustup with:');
  console.error(RUSTUP_INSTALL_LINE);
  process.exit(1);
}

const startedAt = new Date();
// Each member of the workspace is built on its own (-p): cargo unifies a shared crate's features across the members
// of one build, and lean-context's serde_json features (preserve_order, arbitrary_precision) would otherwise change
// how transcript-engine orders keys and reads numbers.
const manifest = fs.readFileSync(path.join(WORKSPACE, 'Cargo.toml'), 'utf8');
const members = [...(manifest.match(/^members\s*=\s*\[([^\]]*)\]/m)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((match) => match[1]);
if (members.length === 0) {
  console.error(`[build-engine] no members = [...] list was found in ${path.join(WORKSPACE, 'Cargo.toml')}`);
  process.exit(1);
}
for (const member of members) {
  // The cwd is the workspace so rustup picks the toolchain pinned in rust/rust-toolchain.toml. Cargo's own directory
  // leads PATH so a cargo found off PATH (the dev unit's) finds the rustup proxies beside it.
  const build = spawnSync(
    cargo,
    ['build', '--release', '--locked', '--manifest-path', path.join(WORKSPACE, 'Cargo.toml'), '-p', member],
    { cwd: WORKSPACE, stdio: 'inherit', env: { ...process.env, PATH: [path.dirname(cargo), process.env.PATH].filter(Boolean).join(path.delimiter) } },
  );
  if (build.error) {
    console.error(`[build-engine] ${cargo} could not be run: ${build.error.message}`);
    process.exit(1);
  }
  if (build.status !== 0) process.exit(build.status ?? 1);
}

// Cargo leaves an up-to-date binary untouched, so a change under rust/ that is no input of it (a README) would keep
// the binary older than rust/ forever and send every supervised boot back here. The binary is marked as checked at
// the build's START, so a source saved while cargo ran still reads as newer and is built next time.
const binary = engineBinaryPath(REPO_ROOT);
if (fs.statSync(binary).mtimeMs < startedAt.getTime()) fs.utimesSync(binary, startedAt, startedAt);
