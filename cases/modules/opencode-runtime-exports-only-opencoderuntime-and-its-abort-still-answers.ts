// protects: server/modules/providers/list/opencode/opencode-runtime.provider.js, server/modules/providers/list/opencode/opencode.provider.ts
// writes: none
//
// The OpenCode runtime reaches the world through opencodeRuntime = { run: spawnOpenCode, abort: abortOpenCodeSession },
// taken by opencode.provider.ts. isOpenCodeSessionActive and getActiveOpenCodeSessions had no caller and spawnOpenCode and
// abortOpenCodeSession no named importer (card b-158 c-1767): the only named export is opencodeRuntime, run and abort are
// functions, abort still answers false for a session it never ran, and the chat app still draws at 1440x900 and 390x844
// with the server that imports this runtime. resolveOpenCodePermissionOptions is exported inline and kept by the card, so
// it is allowed beside opencodeRuntime and never required. Nothing is written.

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { webWalk } from "../lib/web_walk.mjs";

const RUNTIME = new URL("../../server/modules/providers/list/opencode/opencode-runtime.provider.js", import.meta.url);
const WANT = ["opencodeRuntime"];
const KEPT = "resolveOpenCodePermissionOptions"; // an inline export the card keeps; the trimmed block was the four below
const SIZES = [[1440, 900], [390, 844]];

const look = `async ({page}) => { return page.evaluate(() => ({ probe: 'opencode-runtime-page', w: innerWidth, h: innerHeight,
  ready: document.readyState, text: document.body.innerText.trim().length, root: (document.getElementById('root') || document.body).children.length })); }`;

function readings(stdout: string) {
  const found: any[] = [];
  const walkIn = (v: any) => { if (v === null || typeof v !== "object") return; if (v.probe === "opencode-runtime-page") { found.push(v); return; } for (const inner of Object.values(v)) walkIn(inner); };
  for (const line of String(stdout).split("\n")) { try { walkIn(JSON.parse(line)); } catch { continue; } }
  return found;
}

runCase(async () => {
  const mod: Record<string, unknown> = await import(RUNTIME.href);
  const names = Object.keys(mod).filter((k) => k !== "default" && k !== KEPT).sort();
  const wrong: string[] = [];
  if (JSON.stringify(names) !== JSON.stringify(WANT)) wrong.push("the named exports are [" + names.join(", ") + "], not [" + WANT.join(", ") + "]");
  const rt = mod.opencodeRuntime as { run?: unknown; abort?: (id: string) => unknown } | undefined;
  if (!rt || typeof rt.abort !== "function") wrong.push("opencodeRuntime.abort is not a function");
  else {
    if (typeof rt.run !== "function") wrong.push("opencodeRuntime.run is not a function");
    const answered = rt.abort("case-no-such-opencode-session-c1767");
    if (answered !== false) wrong.push("opencodeRuntime.abort of an unknown session answered " + JSON.stringify(answered) + ", not false");
  }
  const seen: string[] = [];
  for (const [w, h] of SIZES) {
    const walk = { app: "cloudcli", sizes: [{ width: w, height: h }], steps: [{ open: "rnd" }, { wait: 1500 }, { step: "look", run: look }] };
    const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), timeoutMs: 150000 });
    const got = readings(ran.stdout).find((r) => r.w === w) ?? readings(ran.stdout)[0];
    if (!got) return cannotRun("the walk at " + w + "x" + h + " gave no reading (exit " + ran.status + "): " + (String(ran.stdout) + String(ran.stderr)).trim().split("\n").slice(-2).join(" ").slice(0, 300));
    if (got.w !== w || got.h !== h) return cannotRun("the walk drew at " + got.w + "x" + got.h + ", not " + w + "x" + h);
    if (got.ready !== "complete" || got.text === 0 || got.root === 0) wrong.push("the app did not draw at " + w + "x" + h + ": " + JSON.stringify(got));
    else seen.push(w + "x" + h);
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held("the only export besides the kept resolveOpenCodePermissionOptions is opencodeRuntime, run and abort are functions, abort of an unknown session answers false, the app drew at " + seen.join(" and "));
});
