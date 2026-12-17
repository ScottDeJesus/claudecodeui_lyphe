// protects: docstore cloudcli row 'kv-tier — the SSD context store and the tiered llama.cpp build', rust/kv-tier/MANUAL.md
// writes: none
// The tier's manual row (ssd-context-store phase 4's docs): docstore search kv-tier finds the row titled 'kv-tier — the SSD context
// store and the tiered llama.cpp build', and its body carries a build section (a heading naming the build) that names
// deploy/llama-tier/build.sh, the pin 1d6ca271, ~/.cache/llama-tier, the patches folder, GGML_VULKAN and the install at
// /opt/llama.cpp-b13396-kvtier. Read through the docstore verbs, never written.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const TITLE = "kv-tier — the SSD context store and the tiered llama.cpp build";
const HOME = process.env.HOME || os.homedir();
const DOCSTORE = [path.join(HOME, ".claude/scripts/docstore"), "docstore"].find((p) => !p.includes("/") || fs.existsSync(p));

function ask(args) {
  const r = spawnSync(DOCSTORE, args, { encoding: "utf8", timeout: 60000, maxBuffer: 32 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error("docstore " + args.join(" ") + " exited " + (r.error?.code || r.status) + ": " + String(r.stderr || "").trim().split("\n").pop());
  return JSON.parse(r.stdout);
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
  const lines = body.split("\n");
  const at = lines.findIndex((l) => /^#+\s/.test(l) && /build/i.test(l) && !/SSD context store/i.test(l));
  if (at < 0) return broken(hit.token + " has no build heading");
  const level = lines[at].match(/^#+/)[0].length;
  let end = lines.findIndex((l, i) => i > at && /^#+\s/.test(l) && l.match(/^#+/)[0].length <= level);
  if (end < 0) end = lines.length;
  const part = lines.slice(at, end).join("\n");
  const wrong = [];
  for (const word of ["deploy/llama-tier/build.sh", "1d6ca271", ".cache/llama-tier", "patches", "GGML_VULKAN", "/opt/llama.cpp-b13396-kvtier"])
    if (!part.includes(word)) wrong.push("its build section never names " + word);
  if (wrong.length) return broken(wrong.join("; "));
  return held(hit.token + " carries " + JSON.stringify(lines[at].trim()) + " naming build.sh, the pin, the clone, the patches, GGML_VULKAN and the install");
});
