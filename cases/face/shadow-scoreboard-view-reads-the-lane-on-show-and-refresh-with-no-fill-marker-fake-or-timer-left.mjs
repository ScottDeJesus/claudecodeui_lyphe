// protects: src/modules/proving-views/shadow-scoreboard/, src/modules/proving-views/hooks/
// writes: none
// The Shadow scoreboard view as filled → its folder and its hooks are read → no FILL: marker remains, no file but the fake imports scoreboardFake, the view reads api.provingViews.shadowScoreboard.scoreboard and .job through useLaneRead, and nothing in it sets a timer, poll or stream (setInterval, EventSource, WebSocket, refetchInterval).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

// CASE_ROOT lets the same case judge a snapshot of the tree (the state before a change); unset, the repo this case sits in.
const ROOT = process.env.CASE_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MOD = path.join(ROOT, "src/modules/proving-views");
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const textOf = (p) => (fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null);
const listTs = (dir, test = () => true) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.(ts|tsx)$/.test(f) && test(f)).map((f) => path.join(dir, f)) : []);

runCase(async () => {
  const view = listTs(path.join(MOD, "shadow-scoreboard"));
  if (view.length === 0) return broken("no file under src/modules/proving-views/shadow-scoreboard");
  const hooks = listTs(path.join(MOD, "hooks"), (f) => /scoreboard/i.test(f));
  const wrong = [];
  const marked = view.filter((f) => /\bFILL:/.test(textOf(f)));
  if (marked.length > 0) wrong.push("FILL: markers stand in " + marked.map((f) => path.basename(f)).join(", "));
  const all = [...view, ...hooks].map((f) => ({ f, code: stripComments(textOf(f)) }));
  const fakeUsers = all.filter(({ f, code }) => !/scoreboardFake\.ts$/.test(f) && /from\s*['"][^'"]*scoreboardFake['"]/.test(code));
  if (fakeUsers.length > 0) wrong.push("the stand-in is imported by " + fakeUsers.map(({ f }) => path.basename(f)).join(", "));
  const live = all.filter(({ f }) => !/scoreboardFake\.ts$/.test(f)).map(({ code }) => code).join("\n");
  if (!/shadowScoreboard\.scoreboard\(/.test(live)) wrong.push("nothing calls api.provingViews.shadowScoreboard.scoreboard");
  if (!/shadowScoreboard\.job\(/.test(live)) wrong.push("nothing calls api.provingViews.shadowScoreboard.job");
  if (!/\buseLaneRead\b/.test(live)) wrong.push("no read goes through useLaneRead");
  const clocks = live.match(/\bsetInterval\b|\bEventSource\b|new WebSocket\b|\brefetchInterval\b|\buseWebSocket\b/g);
  if (clocks) wrong.push("a timer, poll or stream stands: " + [...new Set(clocks)].join(", "));
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held(view.length + " view files and " + hooks.length + " scoreboard hooks: no marker, no stand-in, both reads through useLaneRead, no timer or stream");
});
