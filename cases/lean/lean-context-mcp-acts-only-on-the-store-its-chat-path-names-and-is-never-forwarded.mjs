// protects: rust/lean-context/src/mcp.rs, rust/lean-context/src/main.rs, rust/lean-context/src/store.rs
// writes: none
//
// A lean-context release binary over a scratch store folder (lib/lean_context_rig.mjs), chats a and b each with a k1
// of their own (quokkaneedle in a, zebraneedle in b) and a chat with no store → MCP calls at /c/<chat>/mcp
// (lib/lean_mcp.mjs) → each answers from the store its path names only: fetch and search of a's needle through b's
// path, chat a's session included, never return it; the chat with no store answers "no k1 in this chat's store" and
// "no match in this chat's store"; after DELETE /c/a both a new session and a's old one find no k1 and no needle; a
// chat id outside ^[A-Za-z0-9_-]{1,128}$ answers 400 at /mcp; the upstream sees the two messages posts and no /mcp.

import { broken, held, runCase } from "../lib/case.mjs";
import { call, calls, leanBody, postMessages, results, says, startLean, startUpstream, textLines, userSays } from "../lib/lean_context_rig.mjs";
import { brief, describe, INITIALIZE, mcpOpen, mcpPost, NO_MATCH } from "../lib/lean_mcp.mjs";

const A = "case-mcp-chat-a";
const B = "case-mcp-chat-b";
const NONE = "case-mcp-chat-none";
const NO_K1 = "no k1 in this chat's store";
const BAD_IDS = ["bad.id", "%2E%2E", "a".repeat(129)];
const bodyFor = (word, tag) =>
  leanBody([
    userSays("print the " + word + " log"),
    calls(["toolu_" + tag + "1", "Bash", { command: "cat " + word + ".log", description: "Print the " + word + " keeper log" }]),
    results(["toolu_" + tag + "1", textLines(tag, 12, 30) + "\nthe " + word + "needle lives only in this chat"]),
    says("Printed."),
    userSays("and?"),
  ]);
const shows = (answer, word) => answer.raw.includes(word) || answer.text.includes(word);

runCase(async (t) => {
  const up = await startUpstream();
  const lean = await startLean(t, "lean-mcp-chats");
  try {
    if (lean.error) return broken(lean.error);
    for (const [chat, body] of [[A, bodyFor("quokka", "A")], [B, bodyFor("zebra", "B")]]) {
      const sent = await postMessages(lean, chat, body, up.origin);
      if (sent.status !== 200) return broken("the send for " + chat + " answered " + sent.status + " " + JSON.stringify(sent.text.slice(0, 160)));
    }
    const sa = await mcpOpen(lean.origin, A);
    if (!sa.init.message?.result) return broken("initialize at /c/" + A + "/mcp answered " + describe(sa.init));
    const sb = await mcpOpen(lean.origin, B);
    const wrong = [];
    const fa = await sa.tool("fetch", { key: "k1" });
    if (!fa.text.includes("quokkaneedle") || shows(fa, "zebraneedle")) wrong.push("fetch k1 at chat a answered " + brief(fa) + ", not chat a's call alone");
    const fb = await sb.tool("fetch", { key: "k1" });
    if (!fb.text.includes("zebraneedle") || shows(fb, "quokkaneedle")) wrong.push("fetch k1 at chat b answered " + brief(fb) + ", not chat b's call alone");
    const qa = await sa.tool("search", { query: "quokkaneedle" });
    if (!/^k1 · Bash · /.test(qa.text)) wrong.push("search quokkaneedle at chat a answered " + brief(qa) + ", not its k1");
    const qb = await sb.tool("search", { query: "quokkaneedle" });
    if (qb.text.trim() !== NO_MATCH) wrong.push("search quokkaneedle at chat b answered " + brief(qb) + ", not " + NO_MATCH);
    const crossFetch = await sa.tool("fetch", { key: "k1" }, "/c/" + B + "/mcp");
    if (shows(crossFetch, "quokkaneedle")) wrong.push("chat a's session at chat b's path fetched chat a's k1: " + brief(crossFetch));
    const crossSearch = await sa.tool("search", { query: "quokkaneedle" }, "/c/" + B + "/mcp");
    if (/^k\d+ · /m.test(crossSearch.text)) wrong.push("chat a's session at chat b's path found chat a's call: " + brief(crossSearch));
    const sn = await mcpOpen(lean.origin, NONE);
    const fn = await sn.tool("fetch", { key: "k1" });
    if (!fn.isError || !fn.text.includes(NO_K1)) wrong.push("fetch k1 at a chat with no store answered " + brief(fn) + ", not the error result " + NO_K1);
    const qn = await sn.tool("search", { query: "quokkaneedle" });
    if (qn.text.trim() !== NO_MATCH) wrong.push("search at a chat with no store answered " + brief(qn) + ", not " + NO_MATCH);
    for (const id of BAD_IDS) {
      const refused = await mcpPost(lean.origin, "/c/" + id + "/mcp", INITIALIZE);
      if (refused.status !== 400) wrong.push("initialize at /c/" + id.slice(0, 24) + "/mcp answered " + refused.status + ", not 400");
    }
    const gone = await call(lean.origin, "DELETE", "/c/" + A);
    if (gone.status !== 204) wrong.push("DELETE /c/" + A + " answered " + gone.status + ", not 204");
    const old = await sa.tool("fetch", { key: "k1" });
    if (shows(old, "quokkaneedle")) wrong.push("after DELETE /c/" + A + " its old session still fetched k1: " + brief(old));
    const sa2 = await mcpOpen(lean.origin, A);
    const fresh = await sa2.tool("fetch", { key: "k1" });
    if (!fresh.isError || !fresh.text.includes(NO_K1)) wrong.push("after DELETE /c/" + A + " a new session's fetch k1 answered " + brief(fresh) + ", not the error result " + NO_K1);
    const freshSearch = await sa2.tool("search", { query: "quokkaneedle" });
    if (freshSearch.text.trim() !== NO_MATCH) wrong.push("after DELETE /c/" + A + " search quokkaneedle answered " + brief(freshSearch) + ", not " + NO_MATCH);
    const forwarded = up.seen.filter((entry) => entry.url.includes("/mcp"));
    if (forwarded.length) wrong.push("the upstream received " + forwarded.map((entry) => entry.method + " " + entry.url).join(", "));
    if (up.seen.length !== 2) wrong.push("the upstream saw " + up.seen.length + " requests, not the two messages posts");
    const health = await call(lean.origin, "GET", "/health").catch((error) => ({ status: 0, text: error.message }));
    if (health.status !== 200) wrong.push("at the end /health answered " + health.status + ": the service is down");
    if (wrong.length) return broken(wrong.join("; "));
    return held("each chat's fetch and search answered from its own store, chat a's session at chat b's path saw nothing of a; no store: " + NO_K1 +
      " and " + NO_MATCH + "; after the delete no k1 for old and new sessions; 400 for " + BAD_IDS.length + " bad ids; nothing at /mcp reached the upstream");
  } finally {
    if (!lean.error) await lean.stop();
    await up.close();
  }
});