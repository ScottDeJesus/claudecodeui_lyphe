// protects: src/modules/sidebar/hooks/useSidebarController.ts
// writes: none
//
// The sidebar's one-time migration of the starred-project ids saved on the device (useSidebarController, the effect that
// calls api.migrateLegacyProjectStars) keeps those ids on the device when the server refuses the migration (401, 500,
// success:false), and clears them only when the server answers ok; a refused migration never silently loses the stars.
//
// The effect's body is cut from the controller's source (the useEffect around api.migrateLegacyProjectStars), transpiled
// with the repo's typescript and run in node with the device store, the api (real Response objects) and the refresh ref
// stood in as parameters. A name the effect reads that this case does not supply is CANNOT RUN: a change to how the case
// finds the effect, never to what it checks.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

import { broken, CannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const REL = "src/modules/sidebar/hooks/useSidebarController.ts";
const SOURCE = path.join(REPO, REL);
const IDS = ["/home/athena-case/proj-a", "/home/athena-case/proj-b"];
const tick = () => new Promise((r) => setTimeout(r, 10));
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function readApiJson(response: Response): Promise<any> {
  const data: any = await response.json();
  if (!response.ok || data.success === false) throw new Error(typeof data.error === "string" ? data.error : "Request failed (" + response.status + ")");
  return data;
}

function blockAt(text: string, from: number): string {
  const open = text.indexOf("{", from);
  if (open < 0) return "";
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "{") depth++;
    else if (text[i] === "}") { depth--; if (depth === 0) return text.slice(open + 1, i); }
  }
  return text.slice(open + 1);
}

const PARAMS = ["migrationStartedRef", "readLegacyStarredProjectIds", "clearLegacyStarredProjectIds", "api", "readApiJson", "onRefreshRef", "onRefresh", "console"];

async function scenario(js: string, reply: () => Response) {
  let cleared = false;
  let refreshed = false;
  let sent: unknown = null;
  const errors: unknown[][] = [];
  const quiet = { ...console, error: (...a: unknown[]) => { errors.push(a); }, warn: () => {}, log: () => {}, info: () => {} };
  const api = { migrateLegacyProjectStars: async (ids: string[]) => { sent = ids; return reply(); } };
  const refresh = async () => { refreshed = true; };
  const args: Record<string, any> = {
    migrationStartedRef: { current: false },
    readLegacyStarredProjectIds: () => [...IDS],
    clearLegacyStarredProjectIds: () => { cleared = true; },
    api, readApiJson, onRefreshRef: { current: refresh }, onRefresh: refresh, console: quiet,
  };
  const effect = new Function(...PARAMS, js + "\nreturn __effect;")(...PARAMS.map((n) => args[n]));
  try { await effect(); } catch (e) { errors.push([e]); }
  for (let i = 0; i < 6; i++) await tick();
  for (const e of errors) for (const x of e) if (x instanceof ReferenceError) throw new CannotRun(REL + ": the migration effect reads " + x.message + ", a name this case does not supply");
  return { cleared, refreshed, sent };
}

runCase(async () => {
  let src: string;
  try { src = await readFile(SOURCE, "utf8"); } catch { return broken(REL + " is not on disk"); }
  const call = src.indexOf("migrateLegacyProjectStars(");
  if (call < 0) throw new CannotRun(REL + " no longer calls api.migrateLegacyProjectStars where this case looks for it");
  const eff = src.lastIndexOf("useEffect(", call);
  if (eff < 0) throw new CannotRun(REL + ": no useEffect( before the migrateLegacyProjectStars call");
  const body = blockAt(src, eff);
  const js = ts.transpileModule("async function __effect() {\n" + body + "\n}\n", { fileName: "effect.ts", compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const plans: Array<[string, () => Response, boolean]> = [
    ["migration refused 401", () => answer(401, { error: "Unauthorized" }), false],
    ["migration refused 500", () => answer(500, { error: "boom" }), false],
    ["migration answered 200 success:false", () => answer(200, { success: false, error: "refused" }), false],
    ["migration accepted", () => answer(200, { success: true }), true],
  ];
  const wrong: string[] = [];
  const saw: string[] = [];
  for (const [label, reply, clears] of plans) {
    const r = await scenario(js, reply);
    const line = label + " -> device stars " + (r.cleared ? "cleared" : "kept") + (r.sent ? "" : " (never sent)");
    if (r.cleared !== clears || !r.sent) wrong.push(line + " (want " + (clears ? "cleared" : "kept") + ")");
    else saw.push(line);
  }
  return wrong.length ? broken(REL + ": " + wrong.join("; ")) : held(REL + ": " + saw.join("; "));
});
