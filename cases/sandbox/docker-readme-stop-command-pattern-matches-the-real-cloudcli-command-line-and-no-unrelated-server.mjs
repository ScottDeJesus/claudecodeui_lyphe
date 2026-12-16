// protects: docker/README.md, package.json
// writes: none
//
// Every pkill or pgrep pattern docker/README.md tells the user to run is matched, as a regular expression (pgrep -f's own kind),
// against the command line the real server holds, `node <prefix>/<package.json bin> start --port 3001`, and against an unrelated
// `node /srv/app/server/index.js`: it must match the first and not the second. A README that names no such pattern holds.

import fs from "node:fs";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";
import { REPO, realBin } from "../lib/sandbox_rig.mjs";

const WHERE = "docker/README.md";

// The first word after pkill/pgrep and its flags, quotes (escaped ones too) stripped.
function patternOf(line) {
  const at = line.search(/\b(?:pkill|pgrep)\b/);
  if (at < 0) return null;
  const rest = line.slice(at).replace(/^(?:pkill|pgrep)\s+/, "").replace(/\\(["'])/g, "$1");
  const tokens = rest.match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
  const word = tokens.find((t) => !t.startsWith("-"));
  return word ? word.replace(/^["']|["']$/g, "") : null;
}

runCase(async () => {
  const real = "node /usr/lib/node_modules/@cloudcli-ai/cloudcli/" + realBin() + " start --port 3001";
  const other = "node /srv/app/server/index.js";
  const lines = fs.readFileSync(path.join(REPO, WHERE), "utf8").split("\n");
  const wrong = [];
  let judged = 0;
  lines.forEach((line, i) => {
    const pattern = patternOf(line);
    if (pattern === null) return;
    judged++;
    let re;
    try { re = new RegExp(pattern); } catch { wrong.push(WHERE + ":" + (i + 1) + " pattern " + JSON.stringify(pattern) + " is not a regular expression"); return; }
    if (!re.test(real)) wrong.push(WHERE + ":" + (i + 1) + " tells the user to match " + JSON.stringify(pattern) + ", which does not match the real server's command line " + JSON.stringify(real));
    if (re.test(other)) wrong.push(WHERE + ":" + (i + 1) + " pattern " + JSON.stringify(pattern) + " also matches an unrelated node server/index.js");
  });
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held(judged + " pkill/pgrep pattern(s) in " + WHERE + " match the real server's command line and no unrelated server/index.js");
});
