// protects: server/shared/dispatcher-command.ts
// writes: none
//
// The dispatcher door (runDispatcherCommand) is the server's steadiest spawner: 'roadmap show --json' about every 18 s.
// A fork made on the caller's own process copies the caller's page tables on its event loop's thread, so the cure starts the
// child from a helper process. The case runs a stand-in dispatcher (a scratch sh script that prints its parent's pid) through
// the door and reads which process forked it: the calling process's pid means the fork happened here. A worker thread of the
// same process forks under the same mm lock and prints the same pid, so it fails too.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { runDispatcherCommand } from "../../server/shared/dispatcher-command.ts";

runCase(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "spawn-parent-case-"));
  try {
    const bin = path.join(dir, "stand-in-dispatcher");
    fs.writeFileSync(bin, "#!/bin/sh\nprintf '{\"ppid\":%s}\\n' \"$PPID\"\n", { mode: 0o755 });
    const result = await runDispatcherCommand(["roadmap", "show", "--json"], { bin, timeoutMs: 15000, env: process.env });
    if (!result.ok) {
      return broken(`server/shared/dispatcher-command.ts: the stand-in did not answer (exit ${result.exit}, ${result.reason ?? "no reason"}): ${String(result.stderr || result.stdout).slice(0, 200)}`);
    }
    let ppid;
    try {
      ppid = Number(JSON.parse(String(result.stdout).trim()).ppid);
    } catch {
      return broken("server/shared/dispatcher-command.ts: the stand-in's answer is not its JSON line: " + String(result.stdout).slice(0, 200));
    }
    if (!Number.isInteger(ppid) || ppid <= 1) return broken(`server/shared/dispatcher-command.ts: the stand-in printed parent pid ${ppid}`);
    if (ppid === process.pid) {
      return broken(`server/shared/dispatcher-command.ts forks the dispatcher from the calling process itself (parent pid ${ppid} is the caller's)`);
    }
    return held(`the stand-in dispatcher's parent is pid ${ppid}, not the calling process (${process.pid})`);
  } finally {
    if (dir.startsWith(path.join(os.tmpdir(), "spawn-parent-case-"))) fs.rmSync(dir, { recursive: true, force: true });
  }
});
