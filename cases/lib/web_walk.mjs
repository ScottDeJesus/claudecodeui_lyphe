// web_walk.mjs — the house's web-walk command for a case that walks an app through it, and the one reading of what it answers.
//   webWalk(args, {input?, env?, timeoutMs?}) -> {error, status, stdout, stderr, answer, limitMs}
//   readWalk(ran, doing) -> null | {verdict: "broken"|"cannotRun", why, notReached}
//   endCase(reading)     -> the verdict a case returns for a reading
// error is set only when the command did not end (a timeout, a spawn failure); status is its exit code; answer is stdout's
// last line as JSON, or null. It runs the command without blocking the event loop: spawnSync held the loop for a whole
// walk, so a signed-in door's kept-alive socket the server closed meanwhile was reused dead on the next request
// (UND_ERR_SOCKET). The caller's WEB_WALK_* variables are dropped unless env names them again.
//
// readWalk is how a browser case judges the answer of `web-walk run` (card c-2812). A walk that never reached its screen, found the
// app down or signed out, or ran out of time measured nothing, so it is no verdict on the promise: the reading is cannotRun, with the
// Playwright `Timeout NNNms exceeded` line in its why when there was one, which is what lets the runner look at the case again at half
// width. A step that really failed, a walk that answered no JSON or an answer that is not ok is broken. null is a walk that held.
// notReached marks a cannotRun that a second walk could change (a screen not reached, an app that did not answer); a walk that already
// spent its whole time limit, or a command killed at its limit, is cannotRun without it: a second one would outrun the case's budget, and
// the runner's half-width second look is the retry. A case that reads geometry adds its own cannotRun without it too.
import { execFile } from "node:child_process";

import { broken, cannotRun } from "./case.mjs";

export const WEB_WALK = "/home/lyphe/.claude/scripts/web-walk";
const DROPPED = ["WEB_WALK_OUT", "WEB_WALK_PICTURE_BYTES", "WEB_WALK_APPS"];
const DEFAULT_LIMIT_MS = 110000;
const WAITED_OUT = /Timeout \d+ms exceeded/;
const WALK_LIMIT = /timeout_ms of (\d+) ms/;
const FAULTS_BEFORE_THE_WALK = ["app-down", "sign-in"];
const SAW_PART = 220;

export function webWalk(args, { input, env = {}, timeoutMs = DEFAULT_LIMIT_MS } = {}) {
  const base = { ...process.env };
  for (const key of DROPPED) delete base[key];
  return new Promise((resolve) => {
    const child = execFile(WEB_WALK, args, { encoding: "utf8", env: { ...base, ...env }, timeout: timeoutMs, maxBuffer: 64 << 20 }, (error, stdout, stderr) => {
      const ended = !error || typeof error.code === "number";
      resolve({ error: ended ? null : error, status: ended ? (error?.code ?? 0) : null, stdout, stderr, answer: lastJson(stdout), limitMs: timeoutMs });
    });
    child.stdin.end(input ?? "");
  });
}

/** What a case says about the answer of one webWalk: null when the walk held, else the reading its case ends with (see the header). */
export function readWalk(ran, doing) {
  if (ran.error) {
    if (!ran.error.killed) return judged("web-walk run did not end: " + ran.error.message);
    return outOfTime("web-walk run did not end: Timeout " + ran.limitMs + "ms exceeded (" + doing + ")");
  }
  const answer = ran.answer;
  if (!answer) return judged("web-walk run answered no JSON (exit " + ran.status + "): " + lastLine(ran.stderr || ran.stdout));
  const fault = faultOf(answer);
  if (fault && FAULTS_BEFORE_THE_WALK.includes(fault.kind)) return readFault(fault, doing);
  const failed = Array.isArray(answer.failed) ? answer.failed : [];
  const real = failed.find((step) => !isReachFailure(step));
  if (real) return judged(doing + " failed: " + stepLine(real)); // measured, so it outranks a late fault beside it
  if (fault) return readFault(fault, doing);
  if (failed.length) return notReached(doing + " did not reach its screen: " + stepLine(failed[0]));
  if (answer.ok !== true) return judged(doing + " failed: " + String(answer.summary || "").slice(0, 300));
  return null;
}

export function endCase(reading) {
  return reading.verdict === "cannotRun" ? cannotRun(reading.why) : broken(reading.why);
}

function readFault(fault, doing) {
  const said = fault.kind + ": " + fault.why.slice(0, 240);
  if (FAULTS_BEFORE_THE_WALK.includes(fault.kind)) return notReached("the dev app could not be opened: " + said);
  const late = waitedOutLine(fault.why);
  if (late) return outOfTime(doing + " ran out of time: " + late.slice(0, 260));
  return judged(doing + " hit a walk fault " + said);
}

// A Playwright timeout names itself; the walk's own limit (`the walk passed its timeout_ms of N ms`) does not, so it is worded as one.
function waitedOutLine(text) {
  if (WAITED_OUT.test(text)) return text;
  const limit = WALK_LIMIT.exec(text);
  return limit ? "Timeout " + limit[1] + "ms exceeded: " + text : null;
}

const isReachFailure = (step) => step.kind === "screen" || waitedOutLine(String(step.why || "")) !== null;
const stepLine = (step) => step.variant + " step " + step.step + ": " + String(step.why || "").slice(0, SAW_PART);
const judged = (why) => ({ verdict: "broken", why, notReached: false });
const notReached = (why) => ({ verdict: "cannotRun", why, notReached: true });
const outOfTime = (why) => ({ verdict: "cannotRun", why, notReached: false });

function faultOf(answer) {
  const fault = answer.fault;
  if (!fault) return null;
  if (typeof fault === "string") return { kind: fault, why: String(answer.summary || fault) };
  return { kind: String(fault.kind ?? "unknown"), why: String(fault.why ?? answer.summary ?? "") };
}

function lastLine(text) {
  return (String(text || "").trim().split("\n").filter(Boolean).pop() || "").slice(0, 300);
}

function lastJson(text) {
  const last = text.split("\n").map((line) => line.trim()).filter(Boolean).pop();
  try {
    return last === undefined ? null : JSON.parse(last);
  } catch {
    return null;
  }
}
