// protects: server/modules/agent/agent.routes.ts
// writes: none
// agent.routes.ts is read from disk. Every argument handed to .json(, .send( or .write( (res.json, res.status().json, the
// SSE writer's send, res.write) is cut out by balanced parentheses and searched for a raw error.message / error.stderr
// that is not only tested (.includes, .match, …), or for a variable the file copies from one. An argument that names
// AppError (a declared error's own sentence) is not judged. Held: none carries one. Broken names each line.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const AGENT = path.join(ROOT, "server/modules/agent/agent.routes.ts");
const RAW = /\b(?:error|err|e)\??\.(?:message|stderr)\b(?!\s*\??\.\s*(?:includes|match|test|startsWith|endsWith|toLowerCase|indexOf|search)\b)/;

runCase(async () => {
  let src;
  try { src = readFileSync(AGENT, "utf8"); } catch (e) { return cannotRun("agent.routes.ts would not read: " + String(e.message).split("\n")[0]); }
  const copies = new Set();
  for (const m of src.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*[^;\n]*\b(?:error|err|e)\??\.(?:message|stderr)\b/g)) copies.add(m[1]);
  const copyRes = [...copies].map((v) => [v, new RegExp(`(?<![.\\w])${v}\\b(?!\\s*:)`)]);
  const hits = [];
  let spans = 0;
  for (const m of src.matchAll(/\.(json|send|write)\s*\(/g)) {
    const open = m.index + m[0].length;
    let depth = 1, i = open;
    while (i < src.length && depth > 0 && i - open < 4000) {
      const ch = src[i];
      if (ch === "(") depth++;
      else if (ch === ")") depth--;
      i++;
    }
    const span = src.slice(open, i - 1);
    if (!span.trim()) continue;
    spans++;
    if (/AppError/.test(span)) continue;
    const line = src.slice(0, m.index).split("\n").length;
    if (RAW.test(span)) { hits.push(`line ${line} .${m[1]}( carries ${span.match(RAW)[0]}`); continue; }
    const copy = copyRes.find(([, re]) => re.test(span));
    if (copy) hits.push(`line ${line} .${m[1]}( carries ${copy[0]}, a copy of the raw error text`);
  }
  if (!spans) return cannotRun("no .json(/.send(/.write( argument found in agent.routes.ts");
  if (hits.length) return broken(`agent.routes.ts sends the raw error text in ${hits.length} answers: ${hits.join("; ")}`);
  return held(`agent.routes.ts: ${spans} answer arguments read, none carries a raw error.message or error.stderr`);
});
