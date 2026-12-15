<!-- docstore export; edit rows with docstore write, never this file -->

## MAN-744 — lean-context — the Lean chats' wire to the model server: routes, the rewrite, short forms, store, log, unit

The service on the wire between a Lean chat's CLI and the model server. It keeps a chat's finished turns lean: each
finished tool call worth keeping is recorded once in the chat's store, and from then on it travels to the model as a
stored short form. The CLI's transcript is never read or written. The app still draws every Bash call in full.
Every short form is made by rule. Nothing here calls a model.

## Command

    lean-context serve --listen 127.0.0.1:8099 --store-dir /home/lyphe/.cloudcli/lean

Built by `npm run build:engine` (scripts/build-engine.mjs builds each workspace member on its own, `--locked`, so this
crate's serde_json features never reach transcript-engine). Runs as the unit `cloudcli-lean`.

## Routes

| Route | Answer |
|---|---|
| `POST /c/{chat}/v1/messages`, `POST /c/{chat}/v1/messages/count_tokens` | body rewritten (below), sent to the same path and query upstream (`?beta=true` kept) |
| any other method or path under `/c/{chat}/` | forwarded unchanged |
| `/c/{chat}/mcp` | MCP over streamable HTTP, server `lean`: the tools `fetch` and `search` on that chat's store (below) |
| `DELETE /c/{chat}` | drops the chat's MCP service and its sessions, closes the store, unlinks `{chat}.sqlite`, `-wal`, `-shm`; 204, also when there was no store |
| `GET /health` | 200 `{"ok":true,"version":"<crate version>"}` |

- `{chat}` must match `^[A-Za-z0-9_-]{1,128}$`, else 400. It is the only thing a store path is built from.
- The upstream is the request header `X-Lean-Upstream: http://<host>:<port>`. The host must be `127.0.0.1`, `localhost`
  or `[::1]`, else 400 naming the header. The header is not forwarded.
- Bodies up to 64 MiB are accepted.
- Request headers go up except Host, Content-Length, X-Lean-Upstream, the hop-by-hop ones and those Connection names.
  The reply's status, headers (less hop-by-hop) and body stream back as received.
- No connect, first-byte, idle or total timeout anywhere (operator, 2026-12-12). A CLI hang-up drops the reply stream,
  and the upstream request with it.

## The rewrite

- JSON is read with serde_json `preserve_order` + `arbitrary_precision`, so what the rewrite does not touch goes up in
  its order and form. A body with nothing swapped goes up as the exact bytes received. A body serde_json cannot read
  goes up unchanged.
- Turns: a turn starts at a user message whose content holds no `tool_result` block (string content holds none). The
  last turn is current and passes untouched; every turn before it is finished.
- Compaction: the most recent finished turn only, and only its calls the record does not hold (by `tool_use_id`). It
  runs in one SQLite transaction under that chat's lock. A call is recorded when its input holds a string over 200
  characters, its result text is over 240 characters, or its result holds an image. Any other call stays as it is and
  gets no key.
- Swap, in finished turns: a `tool_use` whose id the record holds and whose input hash matches gets the stored short
  input, when there is one. The hash is blake3 of the input's compact JSON as received. The `tool_result` with that
  `tool_use_id` gets the stored short result as its content, when there is one; `is_error` stays.

## Short forms (src/shortform.rs)

- Short input: the input with every string over 200 characters replaced by `[lean k7 · 4,213 chars]`. When the call has
  no usable description, a space and the string's first non-empty line, cut to 80 characters, follow. A usable
  description is the input's `description` or `intent`: at least 12 characters and 3 words, and not only the tool's
  name (compared on lowercase letters and digits; for `mcp__x__y` the name is `y`). Null when no string was over 200.
- Short result: `[lean k7] <status> · <n> lines · <chars> chars`, then `· 1 image` / `· N images` when it holds
  images, then `· last: "<last non-empty line, at most 100 characters>"`. When the status is not ok, `· first: "<first
  line>"` comes instead: the first non-empty line, cut to 100 characters (for `exit N`, the `Exit code N` line).
  Status: `exit N` when the text begins `Exit code N`, `error` when `is_error`, else `ok`. Null when the result is at
  most 240 characters and holds no image.
- Keys: `k1`, `k2` ... per chat, from `meta.next_key`, never reused.

## Store (src/store.rs)

`{store-dir}` is mode 700; one file per chat, `{chat}.sqlite`, mode 600, WAL (SQLite gives `-wal` and `-shm` the
file's mode).

- `meta(k TEXT PRIMARY KEY, v TEXT NOT NULL)`: `schema` = 1, `next_key`.
- `calls(key, tool_use_id UNIQUE, input_hash, tool, input_json, result_json, is_error, short_input_json, short_result,
  created_at)`. `short_input_json` and `short_result` are null where that half passes as it is.
- `calls_fts USING fts5(key UNINDEXED, tool, description, input_text, result_text, tokenize='trigram')`. The calls of
  `mcp__lean__fetch` and `mcp__lean__search` are recorded but not indexed, so search never returns a copy.
- A store opens on its chat's first messages request, or on a tool's read when its file exists (a read never creates
  one), and stays open, its record in memory, until the chat's delete.

## The tools (src/mcp.rs, src/mcp/fetch.rs, src/mcp/search.rs)

`/c/{chat}/mcp` is MCP over streamable HTTP on rmcp (stateful: `initialize` answers an `Mcp-Session-Id`, and the client
sends `notifications/initialized` before its first request), server `lean`. Each chat gets its own service on its first
MCP request, so every request acts on that chat's store; `DELETE /c/{chat}` drops it with its sessions. A session never
expires idle and its stream sends no keep-alive ping. The CLI names the tools `mcp__lean__fetch` and
`mcp__lean__search`. Both only read, and only a store that exists.

- `fetch {key, from_line?, max_lines?}` (integers >= 1): a header line `k7 · <tool> · <usable description, or ->`,
  then `input:` and the original input as indented JSON, then `result (<status>, <n> lines; lines a-b shown):` and the
  original text in that window, each line with its own ending (`no lines shown` for an empty text). One answer's text
  is at most 40,000 characters: the header's description is cut at 200, the input's JSON at 20,000 with a note; the
  window stops before a line that would pass the bound
  (`lines a-b shown; the 40000-character bound stopped it before line N`), and a first line that passes it alone shows
  its start (`lines a-a shown, line a cut after K of its M characters`). Images come back as MCP image content; an image
  that is not a base64 source is named in a text block. An unknown key is the error result `no k7 in this chat's store`;
  a `from_line` past the last line is an error result.
- `search {query, limit?}` (1-25, default 10): one line per hit, best first by bm25,
  `k7 · <tool> · <description, or the short input's first line> · <short result> · ...<snippet, at most 160 chars>...`.
  The query is its whitespace-separated words of 3 or more characters, each quoted, joined with AND; none is an error
  result, and no hit answers `no match in this chat's store`. A result short enough to travel as itself stands in for
  the short result, on one line.
- The instructions the CLI puts before the model say: earlier turns are kept lean; `[lean k7] ...` stands for a result
  kept in this chat's store and `[lean k7 · N chars]` for a long input value kept there; fetch with the key returns the
  original call and result, and from_line and max_lines read part of it; search finds keys by words.
- The status and usable-description rules are shortform.rs's, called from there; the reads are the store's
  (`src/store/reads.rs`, a child of store.rs).

## Log

One line per messages request (count_tokens included) on stdout, which is the journal:

    lean chat=<chat> swapped=<n> compacted=<m> bytes=<in>-><out> input_tokens=<n> cache_read=<n> prompt_n=<n>

The last three are read from the reply as it streams past (message_start usage, message_delta timings; a JSON reply's
usage). A figure the reply did not give prints `-`. A request the CLI hangs up on, during the rewrite or before the
upstream answers, still prints its line (once the rewrite finishes), its usage `-`. A store failure prints one stderr line and the body goes up as received.

## Unit

`deploy/systemd/cloudcli-lean.service` (User, ExecStart above, Restart=always, `LimitNOFILE=65536`, WantedBy=multi-user.target).
why LimitNOFILE: an open store holds three files; 1024 stops Lean past ~340 chats.

    deploy/systemd/install.sh cloudcli-lean.service && sudo systemctl enable --now cloudcli-lean
    npm run build:engine && sudo systemctl restart cloudcli-lean     # a new binary goes live
    journalctl -u cloudcli-lean -o cat | grep 'lean chat='

## Modules

`main.rs` command and router · `proxy.rs` forwarding, reply tee, log · `turns.rs` split, compaction, swap ·
`shortform.rs` the rules · `store.rs` SQLite and the in-memory record · `store/reads.rs` the tools' reads · `mcp.rs`
the lean MCP server · `mcp/fetch.rs`, `mcp/search.rs` its two tools.

governs: /home/lyphe/.claude/claudecodeui_lyphe/deploy/systemd/cloudcli-lean.service, /home/lyphe/.claude/claudecodeui_lyphe/rust/lean-context/, /home/lyphe/.claude/claudecodeui_lyphe/scripts/build-engine.mjs
