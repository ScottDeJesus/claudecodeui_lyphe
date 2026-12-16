<!-- docstore export; edit rows with docstore write, never this file -->

## MAN-10800 — The lean-context service — rust/lean-context/: build, environment, routes, the rewrite, texts, store, log line

lean-context is a Rust service, `rust/lean-context/` (package and binary `lean-context`, the second member of the `rust/` workspace), run as the systemd USER unit `cloudcli-lean` on `127.0.0.1:18470`. It is the one place a request body is rewritten and the one owner of the stores. It knows a chat only as the id in the URL: it reads no app database, no transcript and no model name. Once a turn has ended it replaces that turn's heavy tool results, long tool inputs and background agent reports with short stored forms in what the model is sent, and keeps the originals in a per-chat store. Nothing in it calls a model.

## Build and run
- Built by `npm run build:engine` (the same `cargo build --release --locked` as the transcript engine); binary `rust/target/release/lean-context`. No `#[test]`, no `tests/`, no `benches/` (MAN-10329). Dependencies are pinned with `=`: axum 0.8.9, tokio 1.54.2, reqwest 0.13.5 (rustls, stream), rusqlite 0.44.0 (bundled, so SQLite and FTS5 are compiled in), blake3 1.8.9, serde 1.0.229, serde_json 1.0.154 (raw_value), futures-util 0.3.34, libc 0.2.191 (one call: `umask`). `rust/Cargo.lock` is kept.
- The unit template is `deploy/systemd/user/cloudcli-lean.service` (`__REPO__`, `__HOME__`; `Restart=always`, `RestartSec=1`, `RestartPreventExitStatus=2`, `WantedBy=default.target`, no `User=`). `deploy/systemd/install-user.sh cloudcli-lean.service` renders it into `~/.config/systemd/user/` and runs `systemctl --user daemon-reload`; no sudo. Then `systemctl --user enable --now cloudcli-lean`. A change to the service lands with `systemctl --user restart cloudcli-lean`; a build alone does not restart it. A restart drops the replies in flight, which the CLI retries.
- Source files: `main` (start), `config`, `app`, `routes`, `respond`, `proxy`, `reply`, `usage`, `logline`, `scan`, `rewrite`, `compact`, `swap`, `heavy`, `short`, `notice`, `splice`, `store`, `stores`, `fail`, `hash`, and the MCP server's `mcp` (protocol), `tool` (an answer and its arguments), `fetch`, `search` and `recall` (the store reads).

## Environment (read once at start)
- `LEAN_CONTEXT_ADDR`, default `127.0.0.1:18470`. An address that is not loopback ends the start with one line on stderr and exit 2.
- `LEAN_CONTEXT_UPSTREAMS`, comma-separated origins, default `https://api.anthropic.com` (a trailing slash is ignored).
- `LEAN_CONTEXT_STORE_DIR`, default `~/.cloudcli/lean-context`, created 0700. The process runs with umask 077; store files are 0600.
- Constants (`config.rs`): `HEAVY_INPUT_CHARS = 200`, `HEAVY_RESULT_CHARS = 240`, `FETCH_MAX_CHARS = 40_000`, `CHARS_PER_TOKEN = 3`. A character is a Unicode scalar value.

governs: /home/lyphe/.claude/claudecodeui_lyphe/deploy/systemd/install-user.sh, /home/lyphe/.claude/claudecodeui_lyphe/deploy/systemd/user/cloudcli-lean.service, /home/lyphe/.claude/claudecodeui_lyphe/rust/lean-context/

## MAN-10801 — The lean-context service — rust/lean-context/: build, environment, routes, the — Routes
section: The lean-context service — rust/lean-context/: build, environment, routes, the rewrite, texts, store, log line/001 Routes

- The chat id is checked first on every `/c/{chat}` route against `^[A-Za-z0-9_-]{1,128}$` (else 400 `lean-context: bad chat id`); it is the only thing a path is built from.
- `GET /health` -> `{"service":"lean-context","version":"<crate version>","upstreams":[...]}`.
- `POST /c/{chat}/v1/messages` and `/v1/messages/count_tokens` -> rewrite, then forward.
- `POST /c/{chat}/mcp` -> the MCP server (below); any other method on it answers 405 with `Allow: POST`.
- `GET /c/{chat}/stats` -> `{"keys":<rows>,"freed_chars":<sum>,"freed_tokens":<freed_chars / 3, rounded>}`; zeros when the chat has no store (none is made).
- `DELETE /c/{chat}` -> `{"deleted":true|false}`: closes the store and removes `<chat>.db`, `-wal`, `-shm`. From then on, for the life of the process, that chat is forwarded unchanged and opens no store.
- Everything else under `/c/{chat}/` is forwarded unchanged: same method, same path with the `/c/{chat}` prefix removed, same query. Request headers go as sent less the hop-by-hop ones, `host`, `content-length` and every `x-lean-*`; the two rewritten routes also get `accept-encoding: identity`. The reply's status, headers and body stream back as they arrive; no timeout, no size limit, no redirect followed.
- `X-Lean-Upstream` must equal an entry of the list, else 403 `lean-context: upstream not allowed` and nothing is forwarded; with no header the first entry is used.
- Fail open: a body with a content-encoding, a body that is not JSON or has no `messages` array, or any failure of the rewrite or the store forwards the bytes as received, and the log line says `fail=<word>` (`encoding`, `parse`, `no_messages`, `store`, `splice`, `task`).

## The rewrite
One pass reads the body as received into byte spans (`serde_json` raw values: the messages, each message, block, `input` and `content`); short forms are written over those spans and every other byte goes out as it came. Nothing is re-serialized, and a body with no replaced span goes out as the bytes received.
1. A turn starts at a `user` message that holds no `tool_result` block (a plain string counts); every other message belongs to the turn before it. The last turn is current and never touched. With no finished turn the bytes go out as received.
2. Compact, in the most recent finished turn only: each `tool_use` with a `tool_result` in that turn, not named `mcp__lean__*`, not yet in `calls`, whose input holds a string over 200 characters or whose result has text over 240 characters or an image, takes the next key (`meta.next_key`: k1, k2, ..., never reused) and one `calls` row; each notice whose report is over 240 characters takes the next key and a `notices` row. Key and row are one transaction; an existing row for the id or hash wins.
3. Swap, in every finished turn: a call whose id is in `calls` and whose `input` bytes hash (blake3) to the row's `input_hash` gets `short_input_json` over its `input` and the JSON string of `short_result` over its result's `content`; an `mcp__lean__fetch` result that is not an error and opens with a fetch header becomes the pointer (no key, no row); a notice whose text hash is in `notices` has its report replaced by `short_report`; with `X-Lean-Drop-Thinking: 1`, every `thinking` and `redacted_thinking` block of an assistant message is removed whole unless that would leave the content empty.
- A notice is a user text block (or string content) opening `<system-reminder>` then the line `[SYSTEM NOTIFICATION - NOT USER INPUT]` and holding `<task-notification>`; its report is the text between the first `<result>` after that tag and the last `</result>`; its hash is blake3 of the block's decoded text.

governs: /home/lyphe/.claude/claudecodeui_lyphe/deploy/systemd/install-user.sh, /home/lyphe/.claude/claudecodeui_lyphe/deploy/systemd/user/cloudcli-lean.service, /home/lyphe/.claude/claudecodeui_lyphe/rust/lean-context/

## MAN-10802 — The lean-context service — rust/lean-context/: build, environment, routes, the — The texts (L lines, C characters, thousands with a comma; a cut adds nothing)
section: The lean-context service — rust/lean-context/: build, environment, routes, the rewrite, texts, store, log line/002 The texts (L lines, C characters, thousands with a comma; a cut adds nothing)

- result: `[lean kN] ok|error · L lines · C chars · the complete <Tool> result for <arg>=<value>, seen in full when it ran and now kept in this chat's store (fetch kN) · last: "<last non-empty line, max 100>"`. `<arg>` is the first string field present of file_path, path, pattern, command, url, query, prompt, description (its first line, max 80). For `Read` the tail is ` · starts: "<first content line, line number stripped, max 70>"`. Images add ` · I images` after the chars.
- input: `[lean kN · C chars] the complete "<field>" value of the <Tool> call, sent in full as written and now kept in this chat's store (fetch kN) · begins: "<first non-empty line, max 80>"`, for every string value over 200 characters at any depth, replaced in place.
- notice: `[lean kN] agent report · L lines · C chars · read in full when it arrived and now kept in this chat's store (fetch kN) · starts: "<first non-empty line, max 80>"`.
- pointer: `[lean kN] fetched during that turn (lines A–B of T) · the original is still in this chat's store · fetch kN again if you need it`, A, B and T read from `(lines A-B of T):` on line 3 of the fetch answer.

governs: /home/lyphe/.claude/claudecodeui_lyphe/deploy/systemd/install-user.sh, /home/lyphe/.claude/claudecodeui_lyphe/deploy/systemd/user/cloudcli-lean.service, /home/lyphe/.claude/claudecodeui_lyphe/rust/lean-context/

## MAN-10803 — The lean-context service — rust/lean-context/: build, environment, routes, the — The MCP server (`POST /c/{chat}/mcp`)
section: The lean-context service — rust/lean-context/: build, environment, routes, the rewrite, texts, store, log line/003 The MCP server (`POST /c/{chat}/mcp`)

Hand-written, stateless JSON-RPC 2.0: one message per POST, every reply `application/json`, no session, open on loopback. The log line says `route=mcp`; its `bytes_in` is the message and `bytes_out` the reply. A chat with no store, or a deleted one, answers `no such key: kN` and `no keys match`.
- Methods: `initialize` -> `{protocolVersion: <the one asked for>, capabilities: {tools: {}}, serverInfo: {name: "lean", version: <crate version>}, instructions}`; a message with no `id` (a notification) -> 202 with no body; `ping` -> `{}`; `tools/list`; `tools/call`; any other method with an id -> error -32601. A body that is not one JSON object -> 400 with -32700 or -32600; a missing tool name, an unknown tool or `arguments` that is not an object -> -32602; a store that cannot be read -> -32603 (the cause is written on stderr with the chat id).
- Tool answers are `{content: [...]}`; a refusal (`no such key: kN`, a bad argument) is the same with `isError: true`.
- `fetch {key, from_line?, max_lines?}` (`from_line` and `max_lines` whole numbers of 1 or more). The answer is three header lines, then the body lines asked for:
  line 1 `key kN · tool result · tool <Tool>` (a call with no long input value), `key kN · tool call · tool <Tool>` (a call with long input values) or `key kN · agent report`;
  line 2 `call input: <the input as received, each long value shown as "<the value below>", on one line, cut at 2,000 characters>`, or `task: <summary>` for a report;
  line 3 `result (lines A-B of T):`, `call (lines A-B of T):` or `report (lines A-B of T):` (numbers with thousands commas). This is the `(lines A-B of T):` the pointer rule reads.
  The body of a `tool result` is the result text alone, so line N is line N of the result. The body of a `tool call` is each long value under a line `--- value of "<field>" ---`, then `--- result ---`, then the result text; those marker lines are counted. A report's body is its report. `from_line` (default 1) and `max_lines` (default: to the end) pick body lines. A selection past the end answers `(lines 0-0 of T)`.
  The whole answer is cut at FETCH_MAX_CHARS on a line boundary, B being the last whole line returned, and then ends with `[cut at 40,000 characters · fetch kN from_line <B+1> for the rest]`. A line longer than 30,000 characters is read in pieces of 30,000 characters, each its own numbered line (so `(lines A-B of T)` counts pieces), which keeps every character within `from_line`'s reach and every piece under the cap.
  A result's base64 images come back as image blocks after the text when `from_line` is absent; with `from_line` line 3 ends ` · I images not shown (fetch kN without from_line)`. An unknown key is an error result `no such key: kN`.
- `search {query, limit?}` (`limit` 1 to 25, default 10): one line per key whose text holds the query, best first (the FTS5 trigram index over tool, description, input text and result text; the query is matched as a phrase):
  `kN · <Tool> · <arg>=<value> · ok|error · L lines · C chars` (the ` · <arg>=<value>` is left out when the input has none), or `kN · agent report · <summary> · L lines · C chars`. No hit: `no keys match`. A query under three characters is answered by a substring scan over the same text, in key order.

governs: /home/lyphe/.claude/claudecodeui_lyphe/deploy/systemd/install-user.sh, /home/lyphe/.claude/claudecodeui_lyphe/deploy/systemd/user/cloudcli-lean.service, /home/lyphe/.claude/claudecodeui_lyphe/rust/lean-context/

## MAN-10804 — The lean-context service — rust/lean-context/: build, environment, routes, the — Instructions, exact: `Earlier turns of this chat are kept lean. While a turn runs, every tool result
section: The lean-context service — rust/lean-context/: build, environment, routes, the rewrite, texts, store, log line/004 Instructions, exact: `Earlier turns of this chat are kept lean. While a turn runs, every tool result

- Instructions, exact: `Earlier turns of this chat are kept lean. While a turn runs, every tool result and input in it is whole, a fetch result included, exactly as the tool returned it, and your answers in that turn were written from the whole content. Only after a turn ends are its long tool results and long input values moved to this chat's store, with short forms left in their place, so a short form in an earlier turn is not what you saw then and your earlier answers stand. [lean k7] ... stands for a tool result kept in this chat's store, and [lean k7 · N chars] for a long input value kept there. fetch with the key (k7) returns the original call and its result, and from_line and max_lines read part of it; fetch only when you need the content again, not to re-check an earlier answer. search finds keys by words. A [lean k7] line inside a task notification stands for a background agent's report kept in the store the same way.`

## The store (`<dir>/<chat>.db`, SQLite, WAL, FTS5 trigram)
`meta(k, v)` (`next_key`); `calls(key, tool_use_id UNIQUE, input_hash, tool, input_json, result_json, is_error, short_input_json, short_result, freed_chars, created_at)`; `notices(key, text_hash UNIQUE, summary, report, short_report, freed_chars, created_at)`; `thinking(sig_hash, tokens, created_at)`; and `fts(key UNINDEXED, tool, description, input_text, result_text)`, filled in the same transaction as every insert (a notice is indexed as tool `agent report`, description its summary). `input_json` and `result_json` are the bytes as received; `short_input_json` is JSON, `short_result` is the short text itself (the swap writes its JSON string). `freed_chars` is what the short forms took out of that row's original, never below zero.

## The log line (stdout, one per request except `/health`, written when its reply has ended)
`lean chat=<id> route=<messages|count_tokens|mcp|stats|delete|forward> class=<x-claude-code-request-class or -> status=<n> swapped=<n> compacted=<n> notices=<n> pointers=<n> think_dropped=<n> think_freed=<n> bytes_in=<n> bytes_out=<n> in=<n> cache_read=<n> cache_write=<n> out=<n> think=<n> ms=<n>`, plus ` fail=<word>`. `in`, `cache_read`, `cache_write`, `out` and `think` are the reply's own usage, read from a copy of the stream (`message_start` and `message_delta`, or the JSON body), `-` when it carried none. A reply's thinking tokens are divided equally among its thinking blocks, each keyed in `thinking` by the blake3 of its signature; `think_freed` sums the dropped blocks' rows. No header value and no body text is ever logged.

governs: /home/lyphe/.claude/claudecodeui_lyphe/deploy/systemd/install-user.sh, /home/lyphe/.claude/claudecodeui_lyphe/deploy/systemd/user/cloudcli-lean.service, /home/lyphe/.claude/claudecodeui_lyphe/rust/lean-context/
