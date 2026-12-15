// lean_mcp.mjs — the lean MCP server at /c/{chat}/mcp (rust/lean-context/src/mcp.rs) as a case speaks to it: JSON-RPC
// over streamable HTTP, each answer read from a JSON body or from the SSE stream its POST opens, and that stream
// dropped once the answer has come, so a stream the server keeps open never holds a case.
//
//   import { mcpOpen, mcpPost, describe, brief, INITIALIZE, NO_MATCH } from "../lib/lean_mcp.mjs";
//   const s = await mcpOpen(lean.origin, chat);        // initialize, then notifications/initialized when it answered
//   s.init                                             // {status, headers, message, raw, problem} of the initialize POST
//   s.sessionId, s.version                             // the Mcp-Session-Id it returned (null: none), the protocol it chose
//   await s.rpc("tools/list", {})                      // {status, headers, message, raw, problem}
//   await s.tool("fetch", { key: "k1" }, target?)      // the same plus {result, isError, rpcError, text, images};
//                                                      // target sends it, with this session's headers, to another path
//   describe(answer), brief(answer)                    // one line for a verdict

import http from "node:http";

export const PROTOCOL = "2025-06-18";
export const NO_MATCH = "no match in this chat's store";
export const INITIALIZE = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: "lyphecli-case", version: "1.0.0" } },
};
const ANSWER_MS = 20000;
const RAW_SHOWN = 200;

/** The JSON-RPC messages an SSE text carries: each event's data lines joined and parsed; what does not parse is skipped. */
export function sseMessages(raw) {
  const messages = [];
  for (const event of raw.split(/\r?\n\r?\n/)) {
    const data = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).replace(/^ /, ""))
      .join("\n");
    if (!data.trim()) continue;
    try {
      messages.push(JSON.parse(data));
    } catch {
      // an event still arriving, or a priming event with no JSON
    }
  }
  return messages.flat();
}

const answering = (messages, id) =>
  messages.find((message) => message && message.id === id && ("result" in message || "error" in message)) ?? null;

/** One POST of a JSON-RPC message: {status, headers, message (the answer to its id, else null), raw, problem}. */
export function mcpPost(origin, target, message, headers = {}) {
  return new Promise((resolve) => {
    const { hostname, port } = new URL(origin);
    const body = JSON.stringify(message);
    let settled = false;
    let raw = "";
    let status = 0;
    let replyHeaders = {};
    let request = null;
    let timer = null;
    const settle = (answer, problem = null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ status, headers: replyHeaders, message: answer, raw, problem });
      request?.destroy();
    };
    timer = setTimeout(() => settle(null, "no answer within " + ANSWER_MS + " ms"), ANSWER_MS);
    request = http.request(
      {
        hostname,
        port,
        path: target,
        method: "POST",
        agent: false,
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "content-length": Buffer.byteLength(body),
          ...headers,
        },
      },
      (response) => {
        status = response.statusCode;
        replyHeaders = response.headers;
        const streamed = String(response.headers["content-type"] || "").includes("text/event-stream");
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          raw += chunk;
          if (streamed && message.id !== undefined) {
            const found = answering(sseMessages(raw), message.id);
            if (found) settle(found);
          }
        });
        response.on("end", () => {
          if (streamed) return settle(answering(sseMessages(raw), message.id));
          let parsed = null;
          try {
            parsed = raw.trim() ? JSON.parse(raw) : null;
          } catch {
            parsed = null;
          }
          return settle(answering([parsed].flat(), message.id));
        });
        response.on("error", (error) => settle(null, error.message));
      },
    );
    request.on("error", (error) => settle(null, error.code || error.message));
    request.end(body);
  });
}

/** initialize at /c/<chat>/mcp, then notifications/initialized when it answered; rpc and tool carry the session's headers. */
export async function mcpOpen(origin, chat, target = "/c/" + chat + "/mcp") {
  let next = 2;
  const init = await mcpPost(origin, target, INITIALIZE);
  const sessionId = init.headers["mcp-session-id"] ?? null;
  const version = init.message?.result?.protocolVersion ?? PROTOCOL;
  const headers = { "mcp-protocol-version": version, ...(sessionId ? { "mcp-session-id": sessionId } : {}) };
  const initialized = init.message?.result
    ? await mcpPost(origin, target, { jsonrpc: "2.0", method: "notifications/initialized" }, headers)
    : null;
  const rpc = (method, params, at = target) => mcpPost(origin, at, { jsonrpc: "2.0", id: next++, method, params }, headers);
  const tool = async (name, args, at = target) => {
    const answer = await rpc("tools/call", { name, arguments: args }, at);
    const result = answer.message?.result ?? null;
    const content = Array.isArray(result?.content) ? result.content : [];
    return {
      ...answer,
      result,
      isError: result?.isError === true,
      rpcError: answer.message?.error ?? null,
      text: content.filter((part) => part.type === "text").map((part) => String(part.text)).join("\n"),
      images: content.filter((part) => part.type === "image"),
    };
  };
  return { init, initialized, sessionId, version, headers, rpc, tool };
}

/** One line for a verdict: the HTTP status and what went wrong, the JSON-RPC error, or the start of the raw body. */
export function describe(answer) {
  if (answer.problem) return "HTTP " + answer.status + " (" + answer.problem + ")";
  if (answer.message?.error) return "HTTP " + answer.status + " JSON-RPC error " + JSON.stringify(answer.message.error).slice(0, RAW_SHOWN);
  return "HTTP " + answer.status + " " + JSON.stringify(answer.raw.slice(0, RAW_SHOWN));
}

/** A tool answer in a few words: its text when it has one (marked when it is an error result), else describe. */
export const brief = (answer) =>
  answer.text ? (answer.isError ? "the error result " : "") + JSON.stringify(answer.text.slice(0, 160)) : describe(answer);