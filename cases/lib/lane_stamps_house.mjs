// lane_stamps_house.mjs — a scratch dispatcher store, rows written straight into its tables, `dispatcher lane-fingerprints` read, and the lane screens walked.
//
//   import { laneHouse, makeStore, insertRow, readStamps, screensDraw } from "../lib/lane_stamps_house.mjs";
//   const house = await laneHouse(t, "lane-stamps");   // a bugHouse: every path is scratch, the live store is never named
//   await makeStore(house);                             // store.connect() in the scratch home: the schema and its counter triggers
//   await insertRow(house, "card_notes");               // one row, every NOT NULL column without a default filled with 0 or "x"
//   const { stamps, ran } = await readStamps(house);    // { board?, rnd, arete, housekeeping } as the verb printed them (strings)
//   const wrong = await screensDraw(["rnd-arete"]);     // null, or the sentence of what did not draw at 1440x900 or 390x844
//
// The verb's answer is read the way it may be written: one JSON object, or lines/words of "<lane> <stamp>" (a colon or an
// equals sign between them is allowed). The case judges which lane MOVED, never what a stamp's number is.

import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";

import { bugHouse, dispatcher } from "./bug_house.mjs";
import { webWalk } from "./web_walk.mjs";

export const LANES = ["rnd", "arete", "housekeeping"];
const HELPER = `
import os, sqlite3, sys
sys.path.insert(0, os.path.expanduser("~/.claude/hooks"))
from dispatcher import store
mode, table = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else "")
if mode == "make":
    store.connect().close(); print("made"); sys.exit(0)
conn = sqlite3.connect(store.db_path())
cols, vals = [], []
for cid, name, typ, notnull, dflt, pk in conn.execute("PRAGMA table_info(%s)" % table).fetchall():
    if pk and typ.upper() == "INTEGER": continue
    if notnull and dflt is None:
        cols.append(name); vals.append(0 if typ.upper().startswith(("INT", "REAL", "NUM")) else "x")
sql = ("INSERT INTO %s (%s) VALUES (%s)" % (table, ",".join(cols), ",".join("?" * len(cols)))) if cols else ("INSERT INTO %s DEFAULT VALUES" % table)
with conn:
    conn.execute(sql, vals)
print("ok")
`;

export const laneHouse = (t, label) => bugHouse(t, label);

function python(house, args) {
  return new Promise((resolve) => {
    execFile("python3", ["-I", "-c", HELPER, ...args], { env: house.env, cwd: house.dir, encoding: "utf8", timeout: 60000 }, (error, stdout, stderr) => {
      resolve({ code: error ? (typeof error.code === "number" ? error.code : null) : 0, out: String(stdout), err: String(stderr) });
    });
  });
}

/** The scratch home's store, made the way every verb makes it: store.connect(). Throws when it cannot. */
export async function makeStore(house) {
  const ran = await python(house, ["make"]);
  if (ran.code !== 0) throw new Error("could not make the scratch store: " + ran.err.trim().split("\n").pop());
}

/** One row into `table` of the scratch store. Throws on a refusal, with SQLite's sentence. */
export async function insertRow(house, table) {
  const ran = await python(house, ["ins", table]);
  if (ran.code !== 0) throw new Error("the scratch store refused a row for " + table + ": " + ran.err.trim().split("\n").pop());
}

/** What `dispatcher lane-fingerprints` printed, as { stamps: { lane: string }, ran }, stamps null when no lane could be read off it. */
export async function readStamps(house) {
  const ran = await dispatcher(house, ["lane-fingerprints"]);
  const stamps = parseStamps(ran.out);
  return { stamps, ran };
}

export function parseStamps(text) {
  const out = {};
  try {
    const json = JSON.parse(text);
    if (json && typeof json === "object") {
      for (const [lane, value] of Object.entries(json)) out[lane] = typeof value === "object" && value !== null ? JSON.stringify(value) : String(value);
      return out;
    }
  } catch { /* not JSON: words follow */ }
  for (const m of text.matchAll(/\b(board|rnd|arete|housekeeping)\b["']?\s*[:=\s]\s*["']?([^\s,;"'}]+)/g)) out[m[1]] = m[2];
  return Object.keys(out).length ? out : null;
}

/** The lanes whose stamp differs between two readings. */
export const moved = (before, after) => ["board", ...LANES].filter((lane) => before[lane] !== undefined && before[lane] !== after[lane]);

const probe = `async ({page}) => {
  await page.waitForTimeout(2500);
  return await page.evaluate(() => ({ probe: 'lane-screen', w: innerWidth, h: innerHeight, path: location.pathname + location.search,
    chars: document.body.innerText.trim().length,
    crashed: /something went wrong|unexpected error|can.t reach the server/i.test(document.body.innerText) }));
}`;

/** Walks the screens at 1440x900 and 390x844: null when each drew, else what did not. */
export async function screensDraw(screens) {
  const steps = screens.flatMap((screen) => [{ open: screen }, { step: "lane-screen-" + screen, run: probe }]);
  const ran = await webWalk(["run", "-"], { input: JSON.stringify({ app: "cloudcli", sizes: ["desktop", "phone"], steps }), timeoutMs: 200000 });
  const seen = [];
  const collect = (value) => {
    if (value === null || typeof value !== "object") return;
    if (value.probe === "lane-screen") { seen.push(value); return; }
    for (const inner of Object.values(value)) collect(inner);
  };
  for (const line of String(ran.stdout).split("\n")) { try { collect(JSON.parse(line)); } catch { continue; } }
  const want = screens.length * 2;
  if (seen.length < want) return { cannotRun: "the walk read " + seen.length + " of " + want + " screens (exit " + ran.status + "): " + (String(ran.stdout) + String(ran.stderr)).trim().split("\n").slice(-2).join(" ").slice(0, 300) };
  const wrong = seen.filter((s) => s.crashed || s.chars < 150).map((s) => s.w + "x" + s.h + " " + s.path + ": " + (s.crashed ? "an error sentence drew" : "only " + s.chars + " characters drew"));
  return wrong.length ? { broken: wrong.join("; ") } : null;
}
