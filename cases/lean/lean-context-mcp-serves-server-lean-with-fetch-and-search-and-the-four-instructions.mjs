// protects: rust/lean-context/src/mcp.rs, rust/lean-context/src/main.rs, rust/lean-context/Cargo.toml
// writes: none
//
// A lean-context release binary over a scratch store folder (lib/lean_context_rig.mjs) → initialize, then tools/list,
// as JSON-RPC to POST /c/<chat>/mcp (lib/lean_mcp.mjs) → initialize answers 200 with an Mcp-Session-Id header,
// serverInfo name lean, a tools capability and instructions saying earlier turns are kept lean, what [lean k7] and
// [lean k7 · N chars] stand for, that fetch with the key returns the original call and result with from_line and
// max_lines reading part of it, and that search finds keys by words; tools/list lists exactly fetch (key: string,
// required; from_line, max_lines: integers, optional) and search (query: string, required; limit: integer, optional).

import { broken, held, runCase } from "../lib/case.mjs";
import { startLean } from "../lib/lean_context_rig.mjs";
import { describe, mcpOpen } from "../lib/lean_mcp.mjs";

const CHAT = "case-mcp-list";
// What the instructions must say (interface C), each a pattern loose enough for any wording that says it.
const SAYS = [
  ["that earlier turns are kept lean", /earlier turns?/i],
  ["what [lean k7] stands for", /\[lean k\w*\]/],
  ["what [lean k7 · N chars] stands for", /\[lean k\w*\s*·\s*[^\]\n]*chars\]/],
  ["that fetch takes the key", /\bfetch\b/],
  ["that from_line reads part of it", /\bfrom_line\b/],
  ["that max_lines reads part of it", /\bmax_lines\b/],
  ["that search finds keys by words", /\bsearch\b[\s\S]{0,160}\bwords?\b/i],
  ["that the calls are kept in this chat's store", /\bstore\b/i],
];
const FETCH_ARGS = [["key", "string", true], ["from_line", "integer", false], ["max_lines", "integer", false]];
const SEARCH_ARGS = [["query", "string", true], ["limit", "integer", false]];

const typesOf = (schema) => [schema?.type].flat().filter(Boolean);
const takes = (schema, kind) =>
  typesOf(schema).includes(kind) || [...(schema?.anyOf ?? []), ...(schema?.oneOf ?? [])].some((branch) => typesOf(branch).includes(kind));

/** What a tool's input schema gets wrong against the design's arguments, each [name, kind, required]. */
function argumentsWrong(tool, wanted) {
  const schema = tool.inputSchema ?? {};
  const properties = schema.properties ?? {};
  const required = schema.required ?? [];
  const wrong = [];
  for (const [name, kind, needed] of wanted) {
    if (!takes(properties[name], kind)) wrong.push(tool.name + "." + name + " is " + JSON.stringify(properties[name] ?? null).slice(0, 100) + ", not " + kind);
    if (needed !== required.includes(name)) wrong.push(tool.name + "." + name + (needed ? " is not required" : " is required"));
  }
  const beyond = Object.keys(properties).filter((name) => !wanted.some(([known]) => known === name));
  if (beyond.length) wrong.push(tool.name + " takes " + beyond.join(", ") + " beyond the design's arguments");
  return wrong;
}

runCase(async (t) => {
  const lean = await startLean(t, "lean-mcp-list");
  try {
    if (lean.error) return broken(lean.error);
    const session = await mcpOpen(lean.origin, CHAT);
    const result = session.init.message?.result;
    if (session.init.status !== 200 || !result) return broken("initialize at /c/" + CHAT + "/mcp answered " + describe(session.init));
    const wrong = [];
    if (!session.sessionId) wrong.push("initialize returned no Mcp-Session-Id header");
    if (result.serverInfo?.name !== "lean") wrong.push("serverInfo.name is " + JSON.stringify(result.serverInfo?.name ?? null) + ", not lean");
    if (!result.capabilities?.tools) wrong.push("the capabilities announce no tools: " + JSON.stringify(result.capabilities ?? null));
    const instructions = String(result.instructions ?? "");
    const unsaid = SAYS.filter(([, pattern]) => !pattern.test(instructions)).map(([what]) => what);
    if (unsaid.length) wrong.push("the instructions do not say " + unsaid.join("; ") + " (they read " + JSON.stringify(instructions.slice(0, 300)) + ")");
    if (session.initialized && session.initialized.status >= 300) wrong.push("notifications/initialized answered " + describe(session.initialized));
    const listed = await session.rpc("tools/list", {});
    const tools = listed.message?.result?.tools;
    if (!Array.isArray(tools)) return broken([...wrong, "tools/list answered " + describe(listed)].join("; "));
    const names = tools.map((tool) => tool.name).sort();
    if (names.join(",") !== "fetch,search") wrong.push("tools/list lists [" + names.join(", ") + "], not fetch and search");
    for (const tool of tools) {
      if (tool.name === "fetch") wrong.push(...argumentsWrong(tool, FETCH_ARGS));
      if (tool.name === "search") wrong.push(...argumentsWrong(tool, SEARCH_ARGS));
      if (!String(tool.description ?? "").trim()) wrong.push(tool.name + " carries no description");
    }
    if (wrong.length) return broken(wrong.join("; "));
    return held("initialize: server lean, an Mcp-Session-Id, protocol " + session.version + ", instructions saying all " + SAYS.length +
      " things; tools/list: fetch(key, from_line?, max_lines?) and search(query, limit?)");
  } finally {
    if (!lean.error) await lean.stop();
  }
});