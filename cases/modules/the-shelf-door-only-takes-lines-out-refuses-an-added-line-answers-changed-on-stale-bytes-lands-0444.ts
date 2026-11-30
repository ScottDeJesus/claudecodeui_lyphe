// The shelf door takes lines out and nothing else. In a scratch HOME holding .claude/RULES.md, removeFromShelf
// refuses (MemoryRefusal) a next equal to the shelf, one that rewords a line and one that duplicates a line, with
// the shelf untouched; it answers changed for a stale expected and for a missing shelf (which it does not create);
// a next that only drops lines lands by rename (a new inode) at mode 444, and a second removal still lands on that
// read-only file. shelfPath follows HOME at each call, which is what keeps every showing off the real shelves.
//
// protects: server/modules/memory-intake/memory-assert.ts, server/modules/memory-intake/memory-plan.ts, server/modules/memory-intake/index.ts
// writes: none

import fs from "node:fs";
import path from "node:path";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { scratchDir } from "../lib/scratch.mjs";

const ASSERT = "../../server/modules/memory-intake/memory-assert.ts";
const PLAN = "../../server/modules/memory-intake/memory-plan.ts";
const SHELF = "# RULES.md\n\n## Rules\n\n- keep this rule\n- take this rule out\n- keep this one too\n";
const STALE = SHELF + "- a rule written since the caller read the shelf\n";
const NEXT = SHELF.replace("- take this rule out\n", "");
const WANT: Record<string, { file: string; anchor: string | null }> = {
  claude: { file: "CLAUDE.md", anchor: null },
  rules: { file: "RULES.md", anchor: "## Rules" },
  requirements: { file: "REQUIREMENTS.md", anchor: "## Requirements" },
};

const modeOf = (p: string) => fs.statSync(p).mode & 0o777;

runCase(async (t: unknown) => {
  const dir = await scratchDir(t, "shelf-door");
  // Set before the lane loads: every shelf path comes from os.homedir(), so the case never reaches a real shelf.
  process.env.HOME = dir;
  process.env.DATABASE_PATH = path.join(dir, "auth.db");
  const plan: any = await import(PLAN);
  const door: any = await import(ASSERT);
  if (typeof door.removeFromShelf !== "function" || typeof door.readShelf !== "function") return broken("memory-assert.ts exports no readShelf and removeFromShelf");
  if (typeof plan.shelfPath !== "function" || !plan.SHELVES) return broken("memory-plan.ts exports no SHELVES and shelfPath");
  for (const [target, want] of Object.entries(WANT)) {
    const got = plan.SHELVES[target];
    if (!got || got.file !== want.file || got.anchor !== want.anchor) return broken("SHELVES." + target + " is " + JSON.stringify(got) + ", not " + JSON.stringify(want));
    const p = plan.shelfPath(target);
    if (p !== path.join(dir, ".claude", want.file)) return broken("shelfPath('" + target + "') answered " + p + ", not the file under the scratch HOME " + dir);
  }
  const shelf = path.join(dir, ".claude", "RULES.md");
  if (door.readShelf("rules").path !== shelf) return cannotRun("readShelf('rules') did not name the scratch shelf, so nothing was sent to the door");
  process.env.HOME = path.join(dir, "elsewhere");
  const moved = plan.shelfPath("rules");
  process.env.HOME = dir;
  if (moved !== path.join(dir, "elsewhere", ".claude", "RULES.md")) return broken("shelfPath did not follow a HOME changed after the module loaded: " + moved);

  const absent = door.readShelf("requirements");
  if (absent.text !== null) return broken("readShelf of an absent REQUIREMENTS.md answered text " + JSON.stringify(absent.text) + ", not null");
  const missing = door.removeFromShelf("requirements", "- a\n- b\n", "- a\n");
  if (missing?.removed !== false || missing?.reason !== "changed") return broken("removing from a missing shelf answered " + JSON.stringify(missing) + ", not changed");
  if (fs.existsSync(absent.path)) return broken("removing from a missing shelf created " + absent.path);

  fs.mkdirSync(path.dirname(shelf), { recursive: true });
  fs.writeFileSync(shelf, SHELF);
  if (door.readShelf("rules").text !== SHELF) return broken("readShelf('rules') answered text other than the shelf's bytes");
  const Refusal = door.MemoryRefusal ?? plan.MemoryRefusal;
  const tries: Array<[string, string]> = [
    ["a next equal to the shelf", SHELF],
    ["a next that rewords a line", SHELF.replace("- take this rule out\n", "- take this rule out, reworded\n")],
    ["a next that duplicates a line", SHELF.replace("- take this rule out\n", "- keep this rule\n")],
  ];
  for (const [label, next] of tries) {
    let answer: unknown;
    try {
      answer = door.removeFromShelf("rules", SHELF, next);
    } catch (error) {
      if (!(error instanceof Refusal)) return broken(label + " threw " + String(error) + ", not a MemoryRefusal");
      if (fs.readFileSync(shelf, "utf8") !== SHELF) return broken(label + " was refused but the shelf changed");
      continue;
    }
    return broken(label + " was not refused: the door answered " + JSON.stringify(answer));
  }
  const stale = door.removeFromShelf("rules", STALE, NEXT);
  if (stale?.removed !== false || stale?.reason !== "changed") return broken("a stale expected answered " + JSON.stringify(stale) + ", not changed");
  if (fs.readFileSync(shelf, "utf8") !== SHELF) return broken("a stale expected changed the shelf");

  const inode = fs.statSync(shelf).ino;
  const done = door.removeFromShelf("rules", SHELF, NEXT);
  if (done?.removed !== true || done?.path !== shelf) return broken("a next that only drops a line answered " + JSON.stringify(done));
  if (fs.readFileSync(shelf, "utf8") !== NEXT) return broken("the shelf after the removal is not the next that was sent");
  if (modeOf(shelf) !== 0o444) return broken("the shelf landed mode " + modeOf(shelf).toString(8) + ", not 444");
  if (fs.statSync(shelf).ino === inode) return broken("the shelf kept its inode: it was written in place, not replaced by rename");
  const again = NEXT.replace("- keep this one too\n", "");
  const second = door.removeFromShelf("rules", NEXT, again);
  if (second?.removed !== true || fs.readFileSync(shelf, "utf8") !== again) return broken("a second removal on the 0444 shelf answered " + JSON.stringify(second));
  const left = fs.readdirSync(path.dirname(shelf)).filter((name) => name !== "RULES.md");
  if (left.length > 0) return broken("the door left " + left.join(", ") + " beside the shelf");
  return held("refused an unchanged, a reworded and a duplicated next (MemoryRefusal, shelf untouched); changed for a stale expected and a missing shelf (not created); two removals landed by rename at 444; shelfPath follows HOME per call");
});
