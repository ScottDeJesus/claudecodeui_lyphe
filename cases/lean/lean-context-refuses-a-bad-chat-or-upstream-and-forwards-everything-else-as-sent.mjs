// protects: rust/lean-context/src/proxy.rs, rust/lean-context/src/main.rs
// writes: none
//
// A lean-context release binary on a scratch store, a recording loopback upstream (lib/lean_context_rig.mjs) →
//   /health answers 200 {"ok":true,"version":"<rust/lean-context/Cargo.toml's version>"};
//   a chat id outside ^[A-Za-z0-9_-]{1,128}$ (a dot, 129 letters, an encoded slash or dots) answers 400, and an
//   X-Lean-Upstream that is not http://127.0.0.1|localhost|[::1]:<port> (another host, 127.0.0.2, https, a userinfo
//   trick, a lookalike name, a private address) answers 400 naming the header, nothing of either reaching the upstream;
//   a messages POST goes up to /v1/messages?beta=true with X-Lean-Upstream, Keep-Alive and TE left out, its other
//   headers kept, Host the upstream's and a Content-Length that is the forwarded body's, and the reply's headers back;
//   count_tokens keeps its path and query; a GET and a PUT elsewhere go up unchanged, the upstream's 418, its header
//   and its body coming back as sent; a 3 MiB body (past axum's 2 MB default) goes through whole;
//   and a client that hangs up after the first chunk of a stream that never ends closes the upstream request.

import http from "node:http";

import { broken, held, runCase } from "../lib/case.mjs";
import { call, leanBody, leanVersion, postMessages, startLean, startUpstream, userSays } from "../lib/lean_context_rig.mjs";

const CHAT = "case-wire-1";
const HANGUP_WAIT_MS = 5000;
const SMALL = leanBody([userSays("hello")]);
const BIG = leanBody([userSays("a".repeat(3 * 1024 * 1024))]);
const BAD_CHATS = ["bad.id", "a".repeat(129), "a%2Fb", "%2E%2E"];
const BAD_UPSTREAMS = [
  "http://example.com:80", "http://127.0.0.2:9", "https://127.0.0.1:9", "http://127.0.0.1@example.com:80",
  "http://localhost.example.com:80", "http://10.0.0.1:80",
];

/** A POST that hangs up at the first chunk of its reply: {status} once it has, or {why}. */
function hangUpAfterFirstChunk(origin, target, headers, body) {
  return new Promise((resolve) => {
    const request = http.request(origin + target, { method: "POST", headers, agent: false }, (response) => {
      response.once("data", () => { request.destroy(); resolve({ status: response.statusCode }); });
      response.once("end", () => resolve({ status: response.statusCode, why: "the reply ended before it was hung up on" }));
    });
    request.on("error", () => undefined);
    request.end(body);
    setTimeout(() => { request.destroy(); resolve({ why: "no first chunk within " + HANGUP_WAIT_MS + " ms" }); }, HANGUP_WAIT_MS);
  });
}

runCase(async (t) => {
  const up = await startUpstream();
  const lean = await startLean(t, "lean-wire");
  try {
    if (lean.error) return broken(lean.error);
    const wrong = [];
    const lean_ = (extra = {}) => ({ "content-type": "application/json", "x-lean-upstream": up.origin, ...extra });
    const health = await call(lean.origin, "GET", "/health");
    const wantHealth = JSON.stringify({ ok: true, version: leanVersion() });
    if (health.status !== 200 || health.text.trim() !== wantHealth) wrong.push("/health answered " + health.status + " " + JSON.stringify(health.text.slice(0, 120)) + ", not 200 " + wantHealth);

    for (const chat of BAD_CHATS) {
      const reply = await postMessages(lean, chat, SMALL, up.origin);
      if (reply.status !== 400) wrong.push("chat id " + JSON.stringify(chat.slice(0, 24)) + " answered " + reply.status + ", not 400");
    }
    for (const upstream of BAD_UPSTREAMS) {
      const reply = await postMessages(lean, CHAT, SMALL, upstream);
      if (reply.status !== 400 || !/x-lean-upstream/i.test(reply.text)) wrong.push("X-Lean-Upstream " + upstream + " answered " + reply.status + " " + JSON.stringify(reply.text.slice(0, 100)) + ", not a 400 naming the header");
    }
    if (up.seen.length) wrong.push("refused requests reached the upstream: " + up.seen.map((seen) => seen.method + " " + seen.url).join(", "));

    let count = up.seen.length;
    const reached = () => { const fresh = up.seen.length > count ? up.seen.at(-1) : null; count = up.seen.length; return fresh; };
    const sent = await postMessages(lean, CHAT, SMALL, up.origin, { "x-trace": "abc", authorization: "Bearer case", "keep-alive": "timeout=5", te: "trailers" });
    const went = reached();
    if (sent.status !== 200 || !went) wrong.push("a plain messages POST answered " + sent.status + (went ? "" : " and never reached the upstream"));
    else {
      const h = went.headers;
      if (went.url !== "/v1/messages?beta=true") wrong.push("messages went up to " + went.url);
      if ("x-lean-upstream" in h) wrong.push("X-Lean-Upstream went up");
      for (const hop of ["keep-alive", "te"]) if (hop in h) wrong.push("the hop-by-hop " + hop + " header went up");
      if (h["x-trace"] !== "abc" || h.authorization !== "Bearer case" || h["anthropic-version"] !== "2023-06-01") wrong.push("the CLI's headers did not all go up: " + JSON.stringify(h).slice(0, 300));
      if (h.host !== up.origin.slice("http://".length)) wrong.push("Host went up as " + h.host + ", not " + up.origin.slice(7));
      if ("content-length" in h && Number(h["content-length"]) !== went.body.length) wrong.push("Content-Length went up as " + h["content-length"] + " for a " + went.body.length + "-byte body");
      if (went.body.toString("utf8") !== SMALL) wrong.push("a body with no finished turn went up changed");
      if (sent.headers["x-up"] !== "sse" || !/text\/event-stream/.test(sent.headers["content-type"] || "")) wrong.push("the reply's headers did not come back: " + JSON.stringify(sent.headers));
    }

    const counted = await call(lean.origin, "POST", "/c/" + CHAT + "/v1/messages/count_tokens?beta=true", { headers: lean_(), body: SMALL });
    const countedUp = reached();
    if (counted.status !== 200 || counted.text !== '{"input_tokens":42}' || countedUp?.url !== "/v1/messages/count_tokens?beta=true") {
      wrong.push("count_tokens answered " + counted.status + " " + JSON.stringify(counted.text.slice(0, 80)) + " after going up to " + countedUp?.url);
    }

    const other = await call(lean.origin, "GET", "/c/" + CHAT + "/v1/models?x=1", { headers: { "x-lean-upstream": up.origin, "x-trace": "abc" } });
    const otherUp = reached();
    if (other.status !== 418 || other.headers["x-up"] !== "yes" || other.text !== "teapot GET /v1/models?x=1" || otherUp?.method !== "GET" || otherUp?.url !== "/v1/models?x=1" || otherUp?.headers["x-trace"] !== "abc") {
      wrong.push("GET /v1/models?x=1 went up as " + (otherUp ? otherUp.method + " " + otherUp.url : "nothing") + " and answered " + other.status + " " + JSON.stringify(other.text.slice(0, 80)) + ", not the upstream's 418 as sent");
    }
    const raw = Buffer.from("raw bytes ä {not json", "utf8");
    const put = await call(lean.origin, "PUT", "/c/" + CHAT + "/v1/files/abc", { headers: { "x-lean-upstream": up.origin, "content-type": "application/octet-stream" }, body: raw });
    const putUp = reached();
    if (put.status !== 418 || putUp?.method !== "PUT" || putUp?.url !== "/v1/files/abc" || !putUp?.body.equals(raw)) {
      wrong.push("a PUT of raw bytes went up as " + (putUp ? putUp.method + " " + putUp.url + " with " + putUp.body.length + " bytes" : "nothing") + " and answered " + put.status);
    }

    const big = await postMessages(lean, CHAT, BIG, up.origin);
    const bigUp = reached();
    if (big.status !== 200 || !bigUp || bigUp.body.length !== Buffer.byteLength(BIG) || bigUp.body.toString("utf8") !== BIG) {
      wrong.push("a " + Buffer.byteLength(BIG) + "-byte body answered " + big.status + " " + JSON.stringify(big.text.slice(0, 80)) + " and went up as " + (bigUp ? bigUp.body.length + " bytes" : "nothing"));
    }

    const hung = await hangUpAfterFirstChunk(lean.origin, "/c/" + CHAT + "/v1/messages?beta=true&hold=1", lean_(), SMALL);
    const holding = up.seen.find((seen) => seen.url.includes("hold=1"));
    if (hung.why) wrong.push("the endless stream: " + hung.why);
    else if (!holding) wrong.push("the endless stream's request never reached the upstream");
    else {
      const closedAt = await Promise.race([holding.closed, new Promise((resolve) => setTimeout(() => resolve(null), HANGUP_WAIT_MS))]);
      if (!closedAt) wrong.push("the client hung up and the upstream request was still open " + HANGUP_WAIT_MS + " ms later");
    }
    if (wrong.length) return broken(wrong.join("; "));
    return held("health " + wantHealth + "; " + BAD_CHATS.length + " bad chat ids and " + BAD_UPSTREAMS.length + " bad upstreams refused 400 with nothing sent up; messages, count_tokens, a GET, a PUT and a " +
      Buffer.byteLength(BIG) + "-byte body went up as the contract says; a hang-up closed the upstream request");
  } finally {
    if (!lean.error) await lean.stop();
    await up.close();
  }
});
