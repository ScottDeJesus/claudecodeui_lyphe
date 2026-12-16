// protects: src/shared/ui/verve/tokens.css
// writes: none
// Promise: both themes carry Solder's eight tokens at the design's values, in the blocks that carry plasma's family, so the
// instrument's readPalette (which finds a material's inks by the family's names) and the charts find Solder by day and by night.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCase, held, broken, CannotRun } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ROOT = REPO;

const DAY = {
  "--solder": "#1a4d20", "--solder-tint": "rgba(26,77,32,0.12)", "--solder-ground": "#eaf0e9",
  "--solder-signal-a": "#a85a2a", "--solder-signal-b": "#4f8f1f", "--solder-signal-loop": "#1f3324",
  "--solder-signal-halo": "#2f8f5a", "--chart-solder": "#508137",
};
const NIGHT = {
  "--solder": "#a7e79d", "--solder-tint": "rgba(167,231,157,0.14)", "--solder-ground": "#060a07",
  "--solder-signal-a": "#e8935a", "--solder-signal-b": "#c8f58a", "--solder-signal-loop": "#e4f5e0",
  "--solder-signal-halo": "#22a35b", "--chart-solder": "#508b3c",
};

const norm = (v) => v.replace(/\s+/g, "").toLowerCase();

// Every innermost `selector { declarations }` block, its custom properties as a map.
function blocks(css) {
  const out = [];
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const props = new Map();
    for (const decl of m[2].split(";")) {
      const at = decl.indexOf(":");
      if (at < 0) continue;
      const name = decl.slice(0, at).trim();
      if (name.startsWith("--")) props.set(name, norm(decl.slice(at + 1)));
    }
    out.push({ selector: m[1].trim().split("\n").pop().trim(), props });
  }
  return out;
}

await runCase(async () => {
  const file = path.join(ROOT, "src/shared/ui/verve/tokens.css");
  if (!fs.existsSync(file)) throw new CannotRun(`${file} is not there`);
  const themed = blocks(fs.readFileSync(file, "utf8")).filter((b) => b.props.has("--plasma"));
  if (themed.length < 2) throw new CannotRun(`tokens.css has ${themed.length} block(s) carrying --plasma, not a day and a night`);
  const day = themed.find((b) => b.props.get("--plasma") === "#5b3fc4") ?? themed[0];
  const night = themed.find((b) => b.props.get("--plasma") === "#b9a2ff") ?? themed[themed.length - 1];
  const wrong = [];
  for (const [label, block, want] of [["day", day, DAY], ["night", night, NIGHT]]) {
    for (const [name, value] of Object.entries(want)) {
      const got = block.props.get(name);
      if (got !== norm(value)) wrong.push(`${label} (${block.selector}) ${name}: ${got ?? "absent"} (want ${value})`);
    }
  }
  if (wrong.length) return broken(`tokens.css: ${wrong.length} of 16 solder tokens wrong — ${wrong.slice(0, 6).join("; ")}`);
  return held(`tokens.css: the 8 solder tokens at the design's values in the day block (${day.selector}) and the night block (${night.selector})`);
});
