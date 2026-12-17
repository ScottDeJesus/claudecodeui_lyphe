// A screen reached from the app's own navigation is reached from whatever screen the walk stands on: with Settings
// open, a walk that next opens roadmap from the Places menu reaches it, at phone and at desktop, and runs every step.
//
// protects: /home/lyphe/.claude/hooks/web_walk/node/, walk/app.mjs, walk/screens.toml
// writes: none

import fs from "node:fs";

import { api } from "../lib/app.mjs";
import { broken, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";
import { endCase, readWalk, WEB_WALK, webWalk } from "../lib/web_walk.mjs";

const WALK = { app: "cloudcli", sizes: ["phone", "desktop"], timeout_ms: 100000, steps: [{ open: "settings" }, { open: "roadmap" }] };

runCase(async (t) => {
  if (!fs.existsSync(WEB_WALK)) return broken(`${WEB_WALK} is not on disk`);
  await api("/api/user/preferences"); // the server answers, or the case CANNOT RUN
  const out = await scratchDir(t, "walk-settings-then-place");
  const ran = await webWalk(["run", "-", "--out", out], { input: JSON.stringify(WALK), timeoutMs: 110000 });
  const bad = readWalk(ran, "the walk opening settings then roadmap");
  if (bad) return endCase(bad);
  const answer = ran.answer;
  if ((answer.variants ?? []).length !== 2) return broken(`variants ${JSON.stringify(answer.variants)}`);
  return held(`settings then roadmap reached at ${answer.variants.join(" and ")}`);
});
