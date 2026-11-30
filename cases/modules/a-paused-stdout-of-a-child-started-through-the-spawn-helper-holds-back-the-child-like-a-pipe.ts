// protects: server/shared/spawn-helper/remote-child.ts, server/shared/spawn-helper/helper-process.js, server/shared/spawn-helper/helper-link.ts
// writes: none
//
// A native child's stdout is a pipe: a caller that pauses it stops reading, the pipe fills (64 KiB) and the child blocks.
// The transcript engine's line queue (engine-process.ts createLineQueue) pauses its stdout for exactly that. A child started
// through the spawn helper must keep that: the case starts head writing 50 MB of zeros, pauses its stdout at once, waits
// 1.5 s and reads how much unread output the caller holds. More than 1 MiB means the helper kept reading and relaying, so a
// paused reader grows the server's own memory without bound.

import { broken, held, runCase } from "../lib/case.mjs";
import { spawnViaHelper } from "../../server/shared/spawn-helper/index.ts";

const LIMIT = 1024 * 1024;

runCase(async () => {
  const child = spawnViaHelper("head", ["-c", "50000000", "/dev/zero"], { stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.pause();
  const closed = new Promise((resolve) => child.on("close", resolve));
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const unread = child.stdout.readableLength;
  child.kill("SIGKILL");
  child.stdout.resume();
  await Promise.race([closed, new Promise((resolve) => setTimeout(resolve, 5000))]);
  if (unread > LIMIT) {
    return broken(`server/shared/spawn-helper/remote-child.ts: a paused stdout still took ${unread} bytes in 1.5 s (a pipe stops at 65536)`);
  }
  return held(`a paused stdout held ${unread} bytes unread after 1.5 s, at most ${LIMIT}`);
});
