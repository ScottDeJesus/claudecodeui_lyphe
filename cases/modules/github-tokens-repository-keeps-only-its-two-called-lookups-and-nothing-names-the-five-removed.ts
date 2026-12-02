// protects: server/modules/database/repositories/github-tokens.ts, server/modules/agent/agent.module.ts, server/modules/agent/agent.routes.ts, server/modules/projects/services/project-clone.service.ts
// writes: none
//
// githubTokensDb carried seven methods; only getActiveGithubToken (agent.module.ts, agent.routes.ts) and getGithubTokenById
// (project-clone.service.ts) had callers, and tokens are written and listed through credentialsDb and the credentials routes
// (card b-158-c-1782). This case holds the cut: the repository's source names none of createGithubToken, getGithubTokens,
// updateGithubToken, deleteGithubToken, toggleGithubToken, the "Legacy alias" comment, the "Backward-compatible" header or the
// CredentialPublicRow / CreateCredentialResult imports; the loaded githubTokensDb's keys are exactly getActiveGithubToken and
// getGithubTokenById; no file under server/, src/, shared/, scripts/, .verify/ or bin/ names the five; the three callers
// still call the two kept lookups. The signed-in app is opened at 1440x900 and then 390x844 and must draw its frame at each.
// GITHUB_TOKENS_FILE reads another copy of the repository's source (the runtime import is always the live one). Nothing is written.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";
import { withPage } from "../lib/app.mjs";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const LIVE = path.join(REPO, "server/modules/database/repositories/github-tokens.ts");
const FILE = process.env.GITHUB_TOKENS_FILE || LIVE;
const GONE = ["createGithubToken", "getGithubTokens", "updateGithubToken", "deleteGithubToken", "toggleGithubToken"];
const KEPT = ["getActiveGithubToken", "getGithubTokenById"];
const CALLS: Array<[string, string]> = [["server/modules/agent/agent.module.ts","getActiveGithubToken"],["server/modules/agent/agent.routes.ts","getActiveGithubToken"],["server/modules/projects/services/project-clone.service.ts","getGithubTokenById"]];
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const SKIP = /node_modules|(^|\/)dist(\/|$)|\.git\//;
const walk = (root: string) => fs.existsSync(root) ? (fs.readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.(ts|tsx|js|mjs|cjs|sh|py)$/.test(f) && !SKIP.test(f)).map((f) => path.join(root, f)) : [];
const word = (n: string) => new RegExp("\\b" + n + "\\b");

runCase(async (t: any) => {
  if (!fs.existsSync(FILE)) return broken(FILE + ": the repository is gone");
  const wrong: string[] = [];
  const raw = fs.readFileSync(FILE, "utf8");
  const named = GONE.filter((n) => word(n).test(raw));
  if (named.length) wrong.push("github-tokens.ts still names " + named.join(","));
  if (/Legacy alias/i.test(raw)) wrong.push("github-tokens.ts still carries the Legacy alias comment");
  if (/Backward-compatible/i.test(raw)) wrong.push("github-tokens.ts's header still says Backward-compatible helper layer");
  for (const ty of ["CredentialPublicRow", "CreateCredentialResult"]) if (word(ty).test(raw)) wrong.push("github-tokens.ts still names " + ty);
  for (const k of KEPT) if (!new RegExp("\\b" + k + "\\s*\\(").test(raw)) wrong.push("github-tokens.ts no longer declares " + k);
  const mod = await import(pathToFileURL(LIVE).href);
  const keys = Object.keys(mod.githubTokensDb || {}).sort();
  if (keys.join() !== KEPT.join()) wrong.push("the loaded githubTokensDb holds {" + keys.join(",") + "} (want {" + KEPT.join(",") + "})");
  for (const dir of ["server", "src", "shared", "scripts", ".verify", "bin"]) {
    for (const f of walk(path.join(REPO, dir))) {
      if (f === LIVE) continue;
      const hit = GONE.filter((n) => word(n).test(fs.readFileSync(f, "utf8")));
      if (hit.length) wrong.push(path.relative(REPO, f) + " names " + hit.join(","));
    }
  }
  for (const [rel, fn] of CALLS) {
    const at = path.join(REPO, rel);
    if (!fs.existsSync(at)) { wrong.push(rel + " is gone"); continue; }
    if (!new RegExp("githubTokensDb\\s*\\.\\s*" + fn + "\\s*\\(").test(fs.readFileSync(at, "utf8"))) wrong.push(rel + " no longer calls githubTokensDb." + fn);
  }
  const page = await withPage(t, { viewport: SIZES[0] });
  for (const viewport of SIZES) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(400);
    const drawn = await page.evaluate(() => (document.querySelector("#root")?.childElementCount || 0) + ":" + document.body.innerText.trim().length);
    const [kids, text] = drawn.split(":").map(Number);
    if (!kids || !text) wrong.push("at " + viewport.width + "x" + viewport.height + " the signed-in app draws no frame (" + drawn + ")");
  }
  if (wrong.length) return broken(wrong.join("; ").slice(0, 390));
  return held("githubTokensDb holds getActiveGithubToken and getGithubTokenById alone; github-tokens.ts names none of the five removed methods, the legacy alias, the backward-compatible header or the two unused types; nothing else names the five; the three callers still call the kept lookups; the app draws at 1440x900 and 390x844");
});
