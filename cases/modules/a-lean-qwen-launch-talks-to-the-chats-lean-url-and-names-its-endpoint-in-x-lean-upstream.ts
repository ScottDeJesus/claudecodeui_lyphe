// protects: server/modules/self-hosted/qwen-colab-endpoint.ts, server/modules/self-hosted/lean-context.ts
// writes: none
// The Lean launch's env (lean-context-mode, interface D): a Qwen chat with its Lean flag on talks to the lean-context
// service at <LEAN_CONTEXT_URL>/c/<chat id> in place of its endpoint, and names that endpoint in one X-Lean-Upstream line
// of ANTHROPIC_CUSTOM_HEADERS, after the lines the plain Qwen launch carries; nothing else of the launch changes. Imported
// with LEAN_CONTEXT_URL unset, so the default http://127.0.0.1:8099 is what is judged. Nothing started, nothing written.
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ENDPOINT = path.join(ROOT, "server/modules/self-hosted/qwen-colab-endpoint.ts");
const LEAN = path.join(ROOT, "server/modules/self-hosted/lean-context.ts");
const CHAT = "case-lean-launch_0123";
const LEAN_URL = "http://127.0.0.1:8099";
const KEPT_LINE = "X-Case-Kept: one";
const TOUCHED = new Set(["ANTHROPIC_BASE_URL", "ANTHROPIC_CUSTOM_HEADERS"]);
const UPSTREAM_LINE = /^X-Lean-Upstream:/i;

const firstLine = (e: any) => String(e?.message ?? e).split("\n")[0].slice(0, 200);
const linesOf = (v: unknown) => String(v ?? "").split("\n").filter(Boolean);

runCase(async () => {
  delete process.env.LEAN_CONTEXT_URL;
  if (!existsSync(ENDPOINT)) return cannotRun("qwen-colab-endpoint.ts is not on disk");
  let endpoint: any;
  try { endpoint = await import(pathToFileURL(ENDPOINT).href); }
  catch (e) { return cannotRun("qwen-colab-endpoint.ts would not load: " + firstLine(e)); }
  if (typeof endpoint.qwenColabLaunchEnv !== "function") return cannotRun("qwen-colab-endpoint.ts exports no qwenColabLaunchEnv");
  const wrong: string[] = [];
  const upstream = endpoint.qwenColabBaseUrl();
  const effort = endpoint.QWEN_COLAB_DEFAULT_EFFORT;
  const given = () => ({ PATH: process.env.PATH ?? "/usr/bin", ANTHROPIC_CUSTOM_HEADERS: KEPT_LINE });
  const want = `${LEAN_URL}/c/${CHAT}`;

  const plain = endpoint.qwenColabLaunchEnv(given(), effort);
  const plainLines = linesOf(plain.ANTHROPIC_CUSTOM_HEADERS);
  if (plain.ANTHROPIC_BASE_URL !== upstream) wrong.push(`a launch without lean has ANTHROPIC_BASE_URL ${JSON.stringify(plain.ANTHROPIC_BASE_URL)}, not ${upstream}`);
  if (plainLines.some((l) => UPSTREAM_LINE.test(l))) wrong.push("a launch without lean carries an X-Lean-Upstream line");

  let lean: any = null;
  try { lean = endpoint.qwenColabLaunchEnv(given(), effort, { chatId: CHAT }); }
  catch (e) { wrong.push("qwenColabLaunchEnv with lean threw: " + firstLine(e)); }
  if (lean) {
    if (lean.ANTHROPIC_BASE_URL !== want) wrong.push(`the Lean launch's ANTHROPIC_BASE_URL is ${JSON.stringify(lean.ANTHROPIC_BASE_URL)}, not ${want}`);
    const leanLines = linesOf(lean.ANTHROPIC_CUSTOM_HEADERS);
    const dropped = plainLines.filter((l) => !leanLines.includes(l));
    if (dropped.length) wrong.push("the Lean launch dropped header line(s) the plain Qwen launch carries: " + JSON.stringify(dropped));
    const upstreamLines = leanLines.filter((l) => UPSTREAM_LINE.test(l));
    if (upstreamLines.length !== 1 || upstreamLines[0] !== `X-Lean-Upstream: ${upstream}`) {
      wrong.push(`the Lean launch's upstream line(s) read ${JSON.stringify(upstreamLines)}, not one X-Lean-Upstream: ${upstream}`);
    }
    const extra = leanLines.filter((l) => !plainLines.includes(l) && !UPSTREAM_LINE.test(l));
    if (extra.length) wrong.push("the Lean launch's headers gained line(s) beyond the upstream one: " + JSON.stringify(extra));
    const keys = new Set([...Object.keys(plain), ...Object.keys(lean)]);
    const differ = [...keys].filter((k) => !TOUCHED.has(k) && plain[k] !== lean[k]);
    if (differ.length) wrong.push("the Lean launch differs from the plain Qwen launch beyond its address and headers in " + differ.join(", "));
    if (typeof endpoint.isQwenColabLaunch === "function" && !endpoint.isQwenColabLaunch(lean)) {
      wrong.push("isQwenColabLaunch does not read the Lean launch as a Qwen one, so the endpoint's own pre-flight would skip it");
    }
  }

  if (!existsSync(LEAN)) wrong.push("lean-context.ts is not on disk");
  else {
    let mod: any;
    try { mod = await import(pathToFileURL(LEAN).href); }
    catch (e) { return cannotRun("lean-context.ts would not load: " + firstLine(e)); }
    if (mod.LEAN_CONTEXT_URL !== LEAN_URL) wrong.push(`LEAN_CONTEXT_URL defaults to ${JSON.stringify(mod.LEAN_CONTEXT_URL)}, not ${LEAN_URL}`);
    let base: unknown;
    try { base = mod.leanBaseUrl(CHAT); } catch (e) { base = "threw " + firstLine(e); }
    if (base !== want) wrong.push(`leanBaseUrl answered ${JSON.stringify(base)}, not ${want}`);
    let mcp: any;
    try { mcp = mod.leanMcpServer(CHAT); } catch (e) { mcp = "threw " + firstLine(e); }
    if (mcp?.type !== "http" || mcp?.url !== `${want}/mcp`) wrong.push(`leanMcpServer answered ${JSON.stringify(mcp)}, not type http at ${want}/mcp`);
    const tools = JSON.stringify([...(mod.LEAN_TOOL_NAMES ?? [])]);
    if (tools !== JSON.stringify(["mcp__lean__fetch", "mcp__lean__search"])) wrong.push("LEAN_TOOL_NAMES reads " + tools);
  }
  if (wrong.length) return broken(wrong.join("; "));
  return held(`a Lean launch talks to ${want} with X-Lean-Upstream: ${upstream} after the ${plainLines.length} line(s) the plain launch carries, and differs from it in nothing else; leanMcpServer and LEAN_TOOL_NAMES are the contract's`);
});