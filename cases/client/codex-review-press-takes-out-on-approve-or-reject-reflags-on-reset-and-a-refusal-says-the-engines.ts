// Codex review's presses: what a 200 does to the list and to M, and the sentence a refusal says. Every request is answered here; nothing reaches the lane.
//
// protects: src/modules/proving-views/utils/codexReviewModel.ts, src/modules/proving-views/hooks/useCodexCurate.ts, src/shared/api.ts
// writes: none

import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MODEL = path.join(ROOT, "src/modules/proving-views/utils/codexReviewModel.ts");
// The browser globals the client wire reads at import, stood in for under node.
const kept = new Map<string, string>();
const g = globalThis as any;
g.localStorage ??= { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, String(v)), removeItem: (k: string) => void kept.delete(k), clear: () => kept.clear(), key: () => null, length: 0 };
g.window ??= globalThis;

function rule(id: string, extra: Record<string, unknown>) {
  return { id, rule_type: "pair", loss_family: "water", trigger_category: null, trigger_selector: null, trigger_condition: null,
    implied_category: null, implied_selector: null, reason: null, source: "mined", evidence: null, payload: null,
    is_active: false, needs_review: true, rejected: false, ...extra };
}

const sent: Array<{ url: string; method: string; body: string }> = [];
let answer: () => Response = () => new Response("{}");
g.fetch = async (url: unknown, init: any = {}) => { sent.push({ url: String(url), method: String(init.method ?? "GET"), body: String(init.body ?? "") }); return answer(); };
const json = (status: number, body: unknown) => () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

runCase(async () => {
  const m = await import(MODEL);
  const wrong: string[] = [];
  const rules = [rule("a", {}), rule("b", {}), rule("c", {}), rule("d", {})];
  const flags = { rule_id: "c", is_active: false, needs_review: true, rejected: false };
  let o = m.NO_PRESS_OUTCOMES;
  o = m.recordPress(o, "a", "approve", { rule_id: "a", is_active: true, needs_review: false, rejected: false });
  o = m.recordPress(o, "b", "reject", { rule_id: "b", is_active: false, needs_review: false, rejected: true });
  o = m.recordPress(o, "c", "reset", flags);
  const left = m.rulesAfterPresses(rules, o);
  if (left.map((r: any) => r.id).join(",") !== "c,d") wrong.push("after approve a, reject b, reset c the list is " + left.map((r: any) => r.id).join(","));
  const c = left.find((r: any) => r.id === "c");
  if (!c || c.needs_review !== true || c.rejected !== false || c.is_active !== false) wrong.push("reset card does not carry its answer's flags");
  if (10 - o.taken.size !== 8) wrong.push("M from count 10 is " + (10 - o.taken.size) + ", want 8");

  answer = json(200, { rule_id: "x1", is_active: true, needs_review: false, rejected: false });
  const ok = await m.curateRule("x1", "approve");
  const last = sent.at(-1);
  if (ok.kind !== "answered" || ok.answer?.is_active !== true) wrong.push("200 not answered: " + JSON.stringify(ok));
  if (!last || !last.url.endsWith("/api/proving-views/codex-review/curate") || last.method !== "POST") wrong.push("press went to " + JSON.stringify(last && { url: last.url, method: last.method }));
  else { const b = JSON.parse(last.body || "{}"); if (b.rule_id !== "x1" || b.action !== "approve") wrong.push("press body " + last.body); }

  const cases: Array<[string, () => Response, string | null]> = [
    ["404 detail string", json(404, { detail: "codex_curate_not_found" }), "codex_curate_not_found"],
    ["422 detail list", json(422, { detail: [{ msg: "Input should be 'approve', 'reject' or 'reset'" }, { msg: "second" }] }), "Input should be 'approve', 'reject' or 'reset'"],
    ["502 lane error", json(502, { error: "shadow-connector can't be reached" }), "shadow-connector can't be reached"],
    ["404 error and detail", json(404, { error: "upstream said no", detail: "codex_curate_not_found" }), "codex_curate_not_found"],
  ];
  for (const [label, a, said] of cases) {
    answer = a;
    const r = await m.curateRule("x2", "reset");
    if (r.kind !== "refused" || r.said !== said) wrong.push(label + " -> " + JSON.stringify(r));
  }
  answer = () => new Response("<html>bad gateway</html>", { status: 502, headers: { "content-type": "text/html" } });
  const html = await m.curateRule("x3", "reject");
  if (html.kind !== "refused") wrong.push("an HTML 502 was not a refusal: " + JSON.stringify(html));
  if (wrong.length) return broken(wrong.slice(0, 4).join("; "));
  return held("approve/reject take out, reset re-flags, M = count less taken; posted { rule_id, action }; refusals say detail, first msg, lane error");
});
