// protects: src/modules/arete/AreteStation.tsx, src/modules/arete/hooks/useArete.ts, src/modules/rnd/RndPlace.tsx
// writes: none
// THE ROWS SAY WHAT LANDED (arete-station, phase 8: "Bring the R&D place docstore row to the two faces and write the station's
// row"; healed means deleted). An editor of the station or of the R&D place is served, among the first rows the hook gives, a row
// that says the live read (useArete over GET /api/arete) or the two faces, and no row describing the station still describes the
// scaffold's stand-in. Read with docstore govern and docstore get; nothing is written.

import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = new URL("../../", import.meta.url).pathname;
const DOCSTORE = path.join(os.homedir(), ".claude/scripts/docstore");
const ask = (args) => JSON.parse(execFileSync(DOCSTORE, args, { encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "pipe"] }));
const served = (rel) => (ask(["govern", path.join(ROOT, rel), "--touch", "write", "--limit", "5"]).rows ?? []).map((row) => row.token);
const texts = new Map();
const textOf = (token) => {
  if (!texts.has(token)) { const row = ask(["get", token]).row; texts.set(token, row.title + "\n" + row.body); }
  return texts.get(token);
};
const STAND_IN = /areteFake|arete\.fake|\bFILL:/;
const STATION_FILES = ["src/modules/arete/AreteStation.tsx", "src/modules/arete/hooks/useArete.ts"];
const PLACE = "src/modules/rnd/RndPlace.tsx";

runCase(async () => {
  const wrong = [];
  for (const rel of [...STATION_FILES, PLACE]) {
    const tokens = served(rel);
    if (tokens.length === 0) { wrong.push(rel + ": no row is served"); continue; }
    const rows = tokens.map((token) => [token, textOf(token)]);
    const says = rel === PLACE
      ? rows.some(([, text]) => /\bRndPlace\b/.test(text) && /\bRndFoot\b/.test(text) && /\bAreteStation\b/.test(text))
      : rows.some(([, text]) => /\buseArete\b/.test(text) && /\/api\/arete\b/.test(text));
    if (!says) wrong.push(rel + ": none of " + tokens.join(" ") + (rel === PLACE ? " names RndPlace, RndFoot and AreteStation" : " names useArete and GET /api/arete"));
    for (const [token, text] of rows) if (/\bAreteStation\b|\buseArete\b/.test(text) && STAND_IN.test(text)) wrong.push(rel + ": " + token + " still names the stand-in (" + text.match(STAND_IN)[0] + ")");
  }
  if (wrong.length > 0) return broken([...new Set(wrong)].join("; "));
  return held("the station's editors are served a row naming useArete and GET /api/arete, RndPlace's a row naming its two faces, and none names the stand-in");
});
