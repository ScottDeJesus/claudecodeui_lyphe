// No file in the rules lane writes a file. Every .ts under server/modules/rules, read as text with its comment
// lines skipped, calls no file-writing fs verb (writeFile, appendFile, rename, chmod, rm, unlink, copyFile, cp,
// createWriteStream, truncate, symlink, or open with a write flag): a shelf write from this lane can only go
// through the memory-intake door's removeFromShelf, which lands it 0444 by rename.
//
// protects: server/modules/rules
// writes: none

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const LANE = fileURLToPath(new URL("../../server/modules/rules/", import.meta.url));
const WRITERS = /\b(writeFileSync|writeFile|appendFileSync|appendFile|renameSync|rename|chmodSync|chmod|rmSync|rm|unlinkSync|unlink|copyFileSync|copyFile|cpSync|createWriteStream|truncateSync|truncate|symlinkSync|symlink)\s*\(/;
const OPEN_FOR_WRITE = /\bopen(Sync)?\s*\([^)]*['"](w|wx|w\+|a|ax|a\+|r\+)['"]/;

function tsFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...tsFiles(full));
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

runCase(async () => {
  if (!fs.existsSync(LANE)) return cannotRun("server/modules/rules is not there");
  const files = tsFiles(LANE);
  if (files.length === 0) return cannotRun("server/modules/rules holds no .ts file");
  for (const file of files) {
    const lines = fs.readFileSync(file, "utf8").split("\n");
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const bare = line.trim();
      if (bare.startsWith("//") || bare.startsWith("*") || bare.startsWith("/*")) continue;
      if (WRITERS.test(line) || OPEN_FOR_WRITE.test(line)) {
        return broken(path.relative(LANE, file) + ":" + (i + 1) + " writes a file itself: " + bare.slice(0, 160));
      }
    }
  }
  return held(files.length + " files under server/modules/rules call no file-writing fs verb: " + files.map((f) => path.relative(LANE, f)).join(", "));
});
