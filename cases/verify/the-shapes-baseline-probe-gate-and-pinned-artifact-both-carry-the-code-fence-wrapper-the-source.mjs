// protects: .verify/probe-shapes-baseline.mjs, .verify/artifacts/shapes-elements-baseline.html, src/modules/chat/transcript/shapes/code/CodeFence.tsx
// writes: none
// THE BASELINE PROBE'S FENCE GATE AND ITS PINNED ARTIFACT CARRY THE WRAPPER CodeFence.tsx DRAWS NOW (card c-2757: data-code-fence and shadow-xs moved the wrapper, the probe read DOM CHANGED at offset 1883 on an untouched document).
// Read from disk, no browser: the wrapper opening is taken from FenceBlock in CodeFence.tsx and written as the DOM serialises it (className -> class).
// The gate of probe-shapes-baseline.mjs ("both fences rendered through the highlighter") must match that opening, and the artifact must hold it exactly twice
// (the baseline document draws two fences). Each failing place is named: the probe's gate, or the pinned artifact.
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import fs from "node:fs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe/";
const SOURCE = ROOT + "src/modules/chat/transcript/shapes/code/CodeFence.tsx";
const PROBE = ROOT + ".verify/probe-shapes-baseline.mjs";
const ARTIFACT = ROOT + ".verify/artifacts/shapes-elements-baseline.html";
const FENCES_IN_DOCUMENT = 2;
const GATE_LABEL = "both fences rendered through the highlighter";

const occurrences = (text, needle) => text.split(needle).length - 1;

runCase(async () => {
  for (const file of [SOURCE, PROBE, ARTIFACT]) if (!fs.existsSync(file)) return cannotRun(file + " is not on this box");
  const source = fs.readFileSync(SOURCE, "utf8");
  const opening = source.match(/<div ((?:data-[a-z-]+=\"\" )*)className="([^"]*bg-muted\/50[^"]*)">/);
  if (!opening) return broken("CodeFence.tsx draws no fence wrapper div carrying bg-muted/50 any more");
  const wrapper = "<div " + opening[1] + 'class="' + opening[2] + '">';

  const fails = [];

  const probe = fs.readFileSync(PROBE, "utf8");
  const gateLine = probe.split("\n").find((line) => line.includes(GATE_LABEL));
  const literal = gateLine?.match(/countOf\(\/((?:[^/\\]|\\.)+)\/g\)/);
  if (!literal) {
    fails.push('probe-shapes-baseline.mjs has no countOf(/…/g) gate "' + GATE_LABEL + '"');
  } else if (!new RegExp(literal[1], "g").test(wrapper)) {
    fails.push("probe-shapes-baseline.mjs gate /" + literal[1] + "/ matches 0 of the wrapper CodeFence.tsx draws (" + wrapper.slice(-70) + ")");
  }

  const artifact = fs.readFileSync(ARTIFACT, "utf8");
  const held_ = occurrences(artifact, wrapper);
  if (held_ !== FENCES_IN_DOCUMENT) {
    const stale = occurrences(artifact, '<div class="group my-3 overflow-hidden rounded-xl border border-border bg-muted/50');
    fails.push("shapes-elements-baseline.html holds the current wrapper " + held_ + " times, not " + FENCES_IN_DOCUMENT + " (" + stale + " older wrappers without data-code-fence/current class)");
  }

  if (fails.length) return broken(fails.join("; "));
  return held("the probe's fence gate matches the wrapper CodeFence.tsx draws and the pinned artifact holds it " + held_ + " times");
});
