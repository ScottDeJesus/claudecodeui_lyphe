// protects: server/shared/rules-types.ts, src/shared/rules-types.ts, server/shared/types.ts, src/shared/types.ts
// writes: none
// The Rules lane's wire is one contract in two files, mirrored as station-types.ts is: server/shared/rules-types.ts and
// src/shared/rules-types.ts are byte-identical, and the ServerHintKind union of each shared/types.ts mirror lists 'rules_changed',
// the frame the lane sends after a removal and the screen reads again on.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const MIRRORS = ["server/shared/rules-types.ts", "src/shared/rules-types.ts"];
const HINTS = ["server/shared/types.ts", "src/shared/types.ts"];
const KIND = "rules_changed";

function hintKinds(file) {
  const text = fs.readFileSync(path.join(REPO, file), "utf8");
  const start = text.indexOf("export type ServerHintKind =");
  if (start < 0) return null;
  const end = text.indexOf("\nexport ", start + 1);
  const union = text.slice(start, end < 0 ? undefined : end);
  return [...union.matchAll(/^\s*\|\s*'([a-z_]+)'/gm)].map((match) => match[1]);
}

runCase(async () => {
  const missing = MIRRORS.filter((file) => !fs.existsSync(path.join(REPO, file)));
  if (missing.length > 0) return broken("not there: " + missing.join(", "));
  const [server, client] = MIRRORS.map((file) => fs.readFileSync(path.join(REPO, file)));
  if (!server.equals(client)) return broken(MIRRORS.join(" and ") + " differ");
  const wrong = [];
  for (const file of HINTS) {
    const kinds = hintKinds(file);
    if (kinds === null) wrong.push(file + " declares no ServerHintKind");
    else if (!kinds.includes(KIND)) wrong.push(file + "'s ServerHintKind lists " + kinds.join(", ") + " and not " + KIND);
  }
  if (wrong.length > 0) return broken(wrong.join("; "));
  return held(MIRRORS.join(" = ") + " (" + server.length + " bytes); both ServerHintKind unions list " + KIND);
});
