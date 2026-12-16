// protects: rust/kv-tier/src/bin/kvt-window/
// writes: none
// kvt-window's own tests cover what decides whether the window goes on (ssd-context-store phase 9): cargo test --locked --offline
// --bin kvt-window -- --list names at least one test about the results rotation (results.jsonl moved aside to results-run<N>.jsonl,
// the next free N) and at least one about a gate, and cargo test --bin kvt-window then passes. Read-only: builds under rust/kv-tier/target.

import { spawnSync } from "node:child_process";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { PKG, findCargo, lastLine } from "../lib/kv_tier_window.mjs";

runCase(async () => {
  const cargo = findCargo();
  if (!cargo) return cannotRun("no cargo on PATH, in $CARGO_HOME/bin or in $HOME/.cargo/bin");
  const base = ["test", "--locked", "--offline", "--manifest-path", path.join(PKG, "Cargo.toml"), "--bin", "kvt-window"];
  const opts = { cwd: PKG, encoding: "utf8", timeout: 900000, maxBuffer: 64 * 1024 * 1024 };
  const list = spawnSync(cargo, [...base, "--", "--list"], opts);
  if (list.error || list.status !== 0) return broken("cargo test --bin kvt-window -- --list exited " + (list.error?.code || list.status) + ": " + lastLine(list.stderr));
  const names = list.stdout.split("\n").filter((l) => /: test$/.test(l)).map((l) => l.replace(/: test$/, ""));
  const rotation = names.filter((n) => /rotat|aside|results_run|run_n|next_free/i.test(n));
  const gate = names.filter((n) => /gate/i.test(n));
  const wrong = [];
  if (!rotation.length) wrong.push("no test about moving results.jsonl aside to results-run<N> among " + names.length + " tests");
  if (!gate.length) wrong.push("no test about a gate among " + names.length + " tests");
  if (wrong.length) return broken(wrong.join("; ") + " (" + names.join(", ").slice(0, 300) + ")");
  const run = spawnSync(cargo, base, opts);
  if (run.error || run.status !== 0) return broken("cargo test --bin kvt-window exited " + (run.error?.code || run.status) + ": " + lastLine((run.stdout || "") + (run.stderr || "")));
  const summary = (run.stdout.match(/test result: .*/) || ["(no summary)"])[0];
  return held(summary + "; rotation: " + rotation.join(", ") + "; gate: " + gate.join(", "));
});