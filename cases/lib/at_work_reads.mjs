// at_work_reads.mjs — the walk and the page-side reads the At work read-failure cases share (cases/atwork/).
//   walkAtWork(steps)     -> {ran, probes}   the app "cloudcli" walked at 1440x900 and 390x844; probes are every object a step returned that carries `probe`
//   failedWords(text)     -> true when the words say a read could not be had (could not, can't, not read, unavailable, failed)
// Every step that fakes a request also asks the page for that request itself and returns its status as `served`, so a fake that did
// not take ends the case CANNOT RUN, never a false verdict.
import { webWalk } from "./web_walk.mjs";

export const SIZES = ["desktop", "phone"];
export const FAILED_WORDS = "could ?n[o']t|can ?not|can't|unable|not (be )?read|unavailable|failed";
const FAILED = new RegExp(FAILED_WORDS, "i");
export const failedWords = (text) => FAILED.test(String(text ?? ""));

function collect(value, into) {
  if (value === null || typeof value !== "object") return;
  if (typeof value.probe === "string") into.push(value);
  for (const inner of Object.values(value)) collect(inner, into);
}

export async function walkAtWork(steps) {
  const ran = await webWalk(["run", "-"], { input: JSON.stringify({ app: "cloudcli", sizes: SIZES, steps }), timeoutMs: 230000 });
  const probes = [];
  for (const line of String(ran.stdout).split("\n")) { try { collect(JSON.parse(line), probes); } catch { continue; } }
  return { ran, probes };
}

export const tailOf = (ran) => (String(ran.stdout) + String(ran.stderr)).trim().split("\n").slice(-2).join(" ").slice(0, 300);
export const sizeName = (width) => (width < 700 ? "390 wide" : "1440 wide");

// The page-side helpers every probe starts with.
export const PAGE_HEAD = `
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const round = (n) => Math.round(n * 10) / 10;
  const status = (url) => fetch(url).then((r) => r.status, () => 'abort');
  const leaf = (root, re) => [...root.querySelectorAll('*')].find((e) => e.children.length === 0 && re.test(e.textContent || ''));
  const floorTop = () => { const f = document.querySelector('[data-at-work-floor]'); return f ? round(f.getBoundingClientRect().top) : null; };
`;