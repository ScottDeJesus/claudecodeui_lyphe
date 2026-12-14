// launchCredential (server/modules/accounts/account-door.ts) closes its FIFO's read end when it gives
// up — on a door that cannot be spawned (error, then close) and on a door that hangs past
// DOOR_TIMEOUT_MS (SIGKILL, then close). Node still emits the child's 'close' afterwards, and the fd
// number it gave back may already belong to something else. This case hands that number straight to a
// file of its own (16 bytes) the instant the read end is closed, waits for the child's close, and then
// reads the file: all 16 bytes must still be there, and no readSync may have touched the number.
//
// The doors are a path that does not exist and a scratch shell stub that sleeps, both under the case's
// scratch folder, named through CLAUDE_ACCOUNT_BIN. The real account door is never run.
//
// protects: server/modules/accounts/account-door.ts
// writes: none

import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const OTHER_BYTES = "OTHER-FILE-BYTES"; // 16
const CLOSE_SETTLE_MS = 1500; // the child's close follows its error or its SIGKILL within this
const FILLER_MAX = 4096;

type Watch = { armed: boolean; readFds: Set<number>; reused: number | null; touched: string[]; failure: string | null };

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const { launchCredential } = await import("../../server/modules/accounts/account-door.ts");
  const folder: string = await scratchDir(t, "credential-fd");
  const otherFile = path.join(folder, "other.txt");
  fs.writeFileSync(otherFile, OTHER_BYTES);
  const hangingDoor = path.join(folder, "hanging-door.sh");
  fs.writeFileSync(hangingDoor, "#!/bin/sh\nexec sleep 30\n", { mode: 0o755 });

  const real = { openSync: fs.openSync, closeSync: fs.closeSync, readSync: fs.readSync };
  const savedBin = process.env.CLAUDE_ACCOUNT_BIN;
  t.defer(() => {
    Object.assign(fs, real);
    if (savedBin === undefined) delete process.env.CLAUDE_ACCOUNT_BIN;
    else process.env.CLAUDE_ACCOUNT_BIN = savedBin;
  });

  let watch: Watch;
  // The module's `fs` is this same object: patching its properties is what the module calls.
  (fs as any).openSync = (p: fs.PathLike, flags?: any, mode?: any) => {
    const fd = real.openSync(p, flags, mode);
    const write = typeof flags === "number" && (flags & fs.constants.O_WRONLY) !== 0;
    if (watch?.armed && /claude-account-[^/]*\/token$/.test(String(p)) && !write) watch.readFds.add(fd);
    return fd;
  };
  (fs as any).closeSync = (fd: number) => {
    real.closeSync(fd);
    if (!watch?.armed || !watch.readFds.has(fd) || watch.reused !== null) return;
    // Hand the freed number to a file of our own, as the server's next open would.
    const fillers: number[] = [];
    try {
      for (let i = 0; i < FILLER_MAX; i++) {
        const got = real.openSync(otherFile, fs.constants.O_RDONLY);
        if (got === fd) { watch.reused = got; break; }
        fillers.push(got);
        if (got > fd) { real.closeSync(got); fillers.pop(); watch.failure = `fd ${fd} was not the next free number`; break; }
      }
    } finally {
      for (const f of fillers) real.closeSync(f);
    }
  };
  (fs as any).readSync = (fd: number, ...rest: any[]) => {
    if (watch?.armed && watch.reused === fd) watch.touched.push(`readSync(${fd})`);
    return (real.readSync as any)(fd, ...rest);
  };

  const failed: string[] = [];
  const paths: Array<[string, string]> = [
    ["spawn error (missing door)", path.join(folder, "no-such-door")],
    ["timeout (door hangs, SIGKILL)", hangingDoor],
  ];
  for (const [label, bin] of paths) {
    watch = { armed: true, readFds: new Set(), reused: null, touched: [], failure: null };
    process.env.CLAUDE_ACCOUNT_BIN = bin;
    await launchCredential();
    await new Promise((r) => setTimeout(r, CLOSE_SETTLE_MS));
    watch.armed = false;
    if (watch.failure || watch.reused === null) {
      return cannotRun(`${label}: could not hand the read fd's number to another file (${watch.failure ?? "the read end was never closed"})`);
    }
    const buffer = Buffer.alloc(64);
    const left = real.readSync(watch.reused, buffer, 0, buffer.length, null);
    real.closeSync(watch.reused);
    if (left !== OTHER_BYTES.length || watch.touched.length > 0) {
      failed.push(`${label}: launchCredential read fd ${watch.reused} after closing it (${watch.touched.join(", ") || "no readSync seen"}); the file that took the number had ${left} of ${OTHER_BYTES.length} bytes left`);
    }
  }

  if (failed.length > 0) return broken(`server/modules/accounts/account-door.ts launchCredential: ${failed.join("; ")}`);
  return held("on a missing door and on a door killed at the timeout, the read fd's reused number was never read and the other file kept its 16 bytes");
});