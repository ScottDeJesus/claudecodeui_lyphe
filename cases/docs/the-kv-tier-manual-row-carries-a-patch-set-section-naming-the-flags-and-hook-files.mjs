// protects: docstore cloudcli row 'kv-tier — the SSD context store and the tiered llama.cpp build'
// writes: none
// The tier's manual row (ssd-context-store phase 6's docs): docstore search kv-tier finds the row titled 'kv-tier — the SSD context
// store and the tiered llama.cpp build', and its body carries a patch-set section (a heading naming the patch set) that names the
// three flags (--kv-tier-dir with LLAMA_ARG_KV_TIER_DIR, --kv-tier-pool-mib, --kv-tier-lookahead), the hook files src/llama-kv-tier
// and the CMake option LLAMA_KV_TIER. Read through the docstore verbs, never written.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const TITLE = "kv-tier — the SSD context store and the tiered llama.cpp build";
const HOME = process.env.HOME || os.homedir();
const DOCSTORE = [path.join(HOME, ".claude/scripts/docstore"), "docstore"].find((p) => !p.includes("/") || fs.existsSync(p));
const WORDS = ["--kv-tier-dir", "LLAMA_ARG_KV_TIER_DIR", "--kv-tier-pool-mib", "--kv-tier-lookahead", "src/llama-kv-tier", "LLAMA_KV_TIER"];

function ask(args) {
  const r = spawnSync(DOCSTORE, args, { encoding: "utf8", timeout: 30000 });
  try { return JSON.parse(r.stdout || "{}"); } catch { return {}; }
}

// docstore cuts a row over its ceiling into pieces (parts); the section a case looks for may sit in a piece, so the row's text is its
// body followed by each part's body, in the order the row lists them. A piece's body starts after its heading, which the piece keeps in
// its title (the parent's title, " — ", then the heading), so the heading goes back in front of the body as a "# " line.
function familyBody(token) {
  const row = ask(["get", token]).row || {};
  const prefix = String(row.title || "") + " — ";
  const parts = (row.parts || []).map((p) => {
    const heading = String(p.title || "").startsWith(prefix) ? String(p.title).slice(prefix.length) : "";
    return (heading ? "# " + heading + "\n\n" : "") + String((ask(["get", p.token]).row || {}).body || "");
  });
  return [String(row.body || ""), ...parts].join("\n");
}

runCase(async () => {
  const rows = ask(["search", "kv-tier"]).rows || [];
  const hit = rows.find((r) => r.title === TITLE);
  if (!hit) return broken("docstore search kv-tier finds no row titled " + JSON.stringify(TITLE));
  const body = familyBody(hit.token);
  const at = body.search(/^#+[^\n]*patch[- ]?set/im);
  if (at < 0) return broken(hit.token + " has no heading naming the patch set");
  const rest = body.slice(at);
  const next = rest.slice(1).search(/^#{1,2} /m);
  const part = next < 0 ? rest : rest.slice(0, next + 1);
  const wrong = WORDS.filter((w) => !part.includes(w)).map((w) => "its patch-set section never names " + w);
  if (wrong.length) return broken(wrong.join("; "));
  return held(hit.token + "'s patch-set section names the three flags, the hook files and LLAMA_KV_TIER");
});
