// protects: server/modules/kanban-dispatch/kanban-dispatch.module.ts, server/modules/kanban-dispatch/kanban-dispatch.apply.ts, server/shared/dispatcher-command.ts
// writes: none
//
// THE PAIR: a server takes auth.db from DATABASE_PATH and the dispatcher's store from DISPATCHER_HOME, and nothing tied
// the two together. A probe server booted over a COPY of auth.db with the live dispatcher store ran the board-dispatch
// lane (note applier, ticket placer, board-on tell) against the live store: it applied live notes into its copy and
// stamped them applied, so the live board never got them (2026-12-01: six notes on two cards). The lane refuses that
// pair, and says why once.
//
// Three legs, each a child process of this file (a server reads its environment per process): the board-dispatch module
// mounted over a scratch auth.db (lib/board_placing.mjs, its stand-in dispatcher holding one waiting note), with
//   unset       DISPATCHER_HOME unset: the live store by fallback       -> no dispatcher verb, the note not applied, a reason line
//   live-slash  DISPATCHER_HOME the live store's path, a slash after it -> the same
//   scratch     DISPATCHER_HOME a scratch folder                        -> the note applied and stamped, as before
// Nothing reaches the real dispatcher: every verb goes to the stand-in, every write lands in the leg's own database.

import { execFile } from "node:child_process";
import fs from "node:fs";
import { mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { gitFolder, mountBoardDispatch, placingRig, quietJournal } from "../lib/board_placing.mjs";

const MARK = "KD-PAIR-LEG ";
const LINE = "A scratch pair's note reached its own board.";
const WHY = /DISPATCHER_HOME|dispatcher(?:'s)? (?:home|store)/i;
const VERBS = ["card notes", "card applied", "bug pending", "bug placed", "card told"];
const LIVE = path.join(os.homedir(), ".claude", "state", "dispatcher");
const SELF = fileURLToPath(import.meta.url);
const LEG_TIMEOUT_MS = 150000;

const firstLine = (e: any) => String(e?.message ?? e).split("\n")[0];

/** One leg, in this child process: the module mounted over a scratch auth.db with the dispatcher home KD_PAIR_HOME names. */
async function leg(): Promise<void> {
  const cleanups: Array<() => unknown> = [];
  const t = { defer: (f: () => unknown) => { cleanups.push(f); } };
  let out: any = {};
  let stage = "rig";
  try {
    const rig: any = await placingRig(t, "kd-pair", {});
    const which = process.env.KD_PAIR_HOME;
    if (which === "unset") delete process.env.DISPATCHER_HOME;
    else if (which === "live-slash") process.env.DISPATCHER_HOME = LIVE + "/";
    else {
      const own = path.join(rig.folder, "state", "dispatcher");
      await mkdir(own, { recursive: true });
      process.env.DISPATCHER_HOME = own;
    }
    const repo = await gitFolder(path.join(rig.folder, "repo"));
    const heard: string[] = quietJournal(t);
    const { warn, info } = console;
    console.warn = (...a: unknown[]) => { heard.push(a.map(String).join(" ")); };
    console.info = (...a: unknown[]) => { heard.push(a.map(String).join(" ")); };
    t.defer(() => { console.warn = warn; console.info = info; });
    const { kanban } = await rig.open();
    const { kanbanBoardsService: boards, kanbanCardsService: cards } = kanban as any;
    const board = boards.createBoard({ name: "Pair board", repos: [repo] });
    const card = cards.createCard(board.id, { title: "the noted card", status: "active" });
    await rig.addNotes([{ id: 1, board: board.id, card: card.id, title: "the noted card", kind: "text", payload: { changelog: LINE } }]);
    stage = "mount";
    const mounted: any = await mountBoardDispatch(t);
    if (mounted.unmounted) out = { unmounted: mounted.unmounted };
    else {
      await rig.settle({ quietMs: 2500, maxMs: 45000 });
      const whyAtStart = heard.filter((l) => WHY.test(l)).length;
      mounted.poke();
      mounted.poke();
      await rig.settle({ quietMs: 2500, maxMs: 45000 });
      const calls = (await rig.calls()).map((c: any) => (c.argv || []).join(" "));
      out = {
        calls,
        whyAtStart,
        whyAfterPoke: heard.filter((l) => WHY.test(l)).length,
        whyLines: heard.filter((l) => WHY.test(l)).slice(0, 2),
        changelog: cards.getCard(card.id).changelog ?? null,
      };
    }
  } catch (error) {
    out = { error: firstLine(error), stage };
  } finally {
    for (const f of cleanups.reverse()) {
      try { await f(); } catch { /* a cleanup that fails must not hide the answer */ }
    }
  }
  process.stdout.write(MARK + JSON.stringify(out) + "\n");
  process.exit(0);
}

function tsxBin(): string {
  const own = path.join(os.homedir(), ".claude", "scripts", "cloudcli-tsx");
  return fs.existsSync(own) ? own : "cloudcli-tsx";
}

function runLeg(home: string): Promise<{ out: any; tail: string }> {
  return new Promise((resolve) => {
    execFile(tsxBin(), [SELF], { env: { ...process.env, KD_PAIR_LEG: "1", KD_PAIR_HOME: home }, timeout: LEG_TIMEOUT_MS, maxBuffer: 8 << 20 },
      (error, stdout, stderr) => {
        const line = String(stdout).split("\n").reverse().find((l) => l.startsWith(MARK));
        const tail = ((error ? firstLine(error) + " " : "") + String(stderr).trim().split("\n").slice(-3).join(" | ")).slice(0, 300);
        resolve({ out: line ? JSON.parse(line.slice(MARK.length)) : null, tail });
      });
  });
}

if (process.env.KD_PAIR_LEG === "1") {
  void leg();
} else {
  runCase(async () => {
    const homes = ["unset", "live-slash", "scratch"];
    const legs = await Promise.all(homes.map(runLeg));
    for (let i = 0; i < homes.length; i++) {
      const got = legs[i];
      if (!got.out) return cannotRun("the " + homes[i] + " leg printed no answer: " + got.tail);
      if (got.out.error && got.out.stage === "rig") return cannotRun("the " + homes[i] + " leg could not make its scratch board: " + got.out.error);
    }
    const wrong: string[] = [];
    const mismatch = (got: any, places: string, said: string) => {
      if (got.unmounted) { wrong.push(places + ": " + got.unmounted); return; }
      if (got.error) { wrong.push(places + ": with " + said + " the lane threw instead of refusing (a probe server's boot would die): " + got.error); return; }
      const ran = got.calls.filter((c: string) => VERBS.some((v) => c.startsWith(v)));
      if (ran.length > 0) wrong.push(places + ": with " + said + " the lane ran " + ran.slice(0, 4).map((c: string) => "'" + c + "'").join(", "));
      if (got.changelog === LINE) wrong.push(places + ": with " + said + " the waiting note was applied to the scratch board");
      if (got.whyAtStart < 1) wrong.push(places + ": with " + said + " no journal line names DISPATCHER_HOME or the dispatcher home");
      else if (got.whyAfterPoke > got.whyAtStart) wrong.push(places + ": with " + said + " the reason was said again on a store poke (" + got.whyAtStart + " then " + got.whyAfterPoke + " lines)");
    };
    mismatch(legs[0].out, "kanban-dispatch.module.ts/kanban-dispatch.apply.ts", "a scratch DATABASE_PATH and DISPATCHER_HOME unset (the live store)");
    mismatch(legs[1].out, "dispatcher-command.ts/kanban-dispatch.module.ts", "a scratch DATABASE_PATH and DISPATCHER_HOME=" + LIVE + "/");
    const own = legs[2].out;
    if (own.unmounted) wrong.push("kanban-dispatch.module.ts: " + own.unmounted);
    else if (own.error) wrong.push("kanban-dispatch.module.ts/kanban-dispatch.apply.ts: with a scratch pair the lane threw: " + own.error);
    else if (!own.calls.some((c: string) => c.startsWith("card applied 1")) || own.changelog !== LINE)
      wrong.push("kanban-dispatch.module.ts/kanban-dispatch.apply.ts: with a scratch DATABASE_PATH and a scratch DISPATCHER_HOME the waiting note was not applied (calls: " + own.calls.join(", ").slice(0, 200) + "; changelog " + JSON.stringify(own.changelog) + ")");
    if (wrong.length > 0) return broken(wrong.join("; "));
    return held("a scratch auth.db with the live store (unset, and " + LIVE + "/) ran no dispatcher verb and said once: " + String(legs[0].out.whyLines[0]).slice(0, 160) + "; a scratch pair applied and stamped its note");
  });
}
