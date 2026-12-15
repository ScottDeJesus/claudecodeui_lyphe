// protects: server/modules/settings/cpu-limit.ts, server/shared/types.ts, server/modules/websocket/services/websocket-state.service.ts
// writes: none
// PUT /api/settings/cpu-limit is the one writer of the CPU line in this app, so the line it writes is announced:
// setCpuLimitState writes the flag, then every open socket hears one cpu_limit_changed frame, and the bench and the
// Settings row read the line on it instead of on a 30 s clock. A value refused at the door writes nothing and tells
// nobody. The flag is a scratch file through PACER_CPU_LIMIT_FLAG_PATH (the live flag is never touched); the socket is
// a stand-in in the real registry, removed when the case ends.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const WHERE = "server/modules/settings/cpu-limit.ts";

runCase(async (t: { defer: (cleanup: () => unknown) => void }) => {
  const dir: string = await scratchDir(t, "cpu-limit-hint");
  const flag = path.join(dir, "cpu_limit.flag");
  process.env.PACER_CPU_LIMIT_FLAG_PATH = flag;
  process.env.DATABASE_PATH = path.join(dir, "auth.db");

  const state: any = await import("../../server/modules/websocket/services/websocket-state.service.ts");
  const heard: any[] = [];
  const socket = {
    readyState: state.WS_OPEN_STATE,
    send: (text: string) => {
      try {
        const frame = JSON.parse(text);
        if (frame?.kind === "cpu_limit_changed") heard.push(frame);
      } catch { /* not a frame this case reads */ }
    },
  };
  state.connectedClients.add(socket);
  t.defer(() => state.connectedClients.delete(socket));
  const waitFor = async (enough: () => boolean, ms: number) => {
    const start = Date.now();
    while (!enough() && Date.now() - start < ms) await sleep(25);
    return enough();
  };

  const { setCpuLimitState }: any = await import("../../server/modules/settings/cpu-limit.ts");
  const wrong: string[] = [];
  const first = await setCpuLimitState(42);
  const written = fs.existsSync(flag) ? fs.readFileSync(flag, "utf8") : "(absent)";
  if (written !== "42\n" || first?.percent !== 42) wrong.push(`setCpuLimitState(42) left the flag ${JSON.stringify(written)} and answered ${JSON.stringify(first)}`);
  if (!(await waitFor(() => heard.length >= 1, 3000))) {
    return broken(`${WHERE}: setCpuLimitState(42) wrote the flag but no open socket heard cpu_limit_changed within 3 s${wrong.length ? `; ${wrong.join("; ")}` : ""}`);
  }
  await sleep(300);
  if (heard.length !== 1) wrong.push(`one write sent ${heard.length} cpu_limit_changed frames`);
  const afterFirst = heard.length;

  let refused = false;
  try { await setCpuLimitState(1.5); } catch { refused = true; }
  if (!refused) wrong.push("setCpuLimitState(1.5) was not refused");
  await sleep(1500);
  if (heard.length !== afterFirst) wrong.push(`a refused value sent ${heard.length - afterFirst} cpu_limit_changed frames`);
  if (fs.readFileSync(flag, "utf8") !== "42\n") wrong.push("a refused value changed the flag");

  await setCpuLimitState(null);
  if (!(await waitFor(() => heard.length > afterFirst, 5000))) wrong.push("setCpuLimitState(null) (Off) sent no cpu_limit_changed within 5 s");
  if (fs.readFileSync(flag, "utf8") !== "off\n") wrong.push("setCpuLimitState(null) did not write off");

  if (wrong.length > 0) return broken(`${WHERE}: ${wrong.join("; ")}`);
  return held(`a write of 42 sent one cpu_limit_changed, a refused 1.5 sent none and left the flag, Off sent another (${heard.length} frames in all)`);
});