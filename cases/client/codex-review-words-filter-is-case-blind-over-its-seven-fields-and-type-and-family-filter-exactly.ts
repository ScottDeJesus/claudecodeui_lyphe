// Codex review's filters: the words case-blind over the seven fields the page searched, rule type and loss family exactly, the family list the queue's own sorted.
//
// protects: src/modules/proving-views/utils/codexReviewModel.ts, src/modules/proving-views/codex-review/CodexReviewView.tsx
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

runCase(async () => {
  const m = await import(MODEL);
  const A = rule("a", { trigger_category: "Drywall", reason: "Because of the CEILING", evidence: { said: "Operator said tear out" }, payload: { satisfied_by: ["Baseboard Remove"] } });
  const B = rule("b", { rule_type: "quantity", loss_family: "fire", implied_selector: "PAINT walls", source: "mined_x" });
  const C = rule("c", { loss_family: "mold", trigger_condition: "when wet", implied_category: "Insulation", trigger_selector: "R-13" });
  const D = rule("d", { loss_family: null });
  const rules = [A, B, C, D];
  const ids = (words: string, ruleType = "", lossFamily = "") => m.filterRules(rules, { words, ruleType, lossFamily }).map((r: any) => r.id).join(",");
  const want: Array<[string, string, string?, string?]> = [
    ["a,b,c,d", ""], ["a,b,c,d", "   "], ["a", "drywall"], ["a", "DRYWALL"], ["a", "ceiling"], ["a", "tear out"], ["a", "baseboard remove"],
    ["b", "paint"], ["b", "MINED_X"], ["c", "when wet"], ["c", "insulation"], ["c", "r-13"], ["", "no such word anywhere"],
    ["a,c,d", "", "pair"], ["b", "", "", "fire"], ["", "", "pair", "fire"], ["a", "drywall", "pair", "water"],
  ];
  const wrong: string[] = [];
  for (const [ans, w, t, f] of want) { const got = ids(w, t ?? "", f ?? ""); if (got !== ans) wrong.push(`words "${w}" type "${t ?? ""}" family "${f ?? ""}" -> [${got}], want [${ans}]`); }
  const fam = m.lossFamiliesOf([...rules, rule("e", { loss_family: "water" })]).join(",");
  if (fam !== "fire,mold,water") wrong.push("loss families " + fam + ", want fire,mold,water");
  if (wrong.length) return broken(wrong.slice(0, 4).join("; "));
  return held(want.length + " filter cases and the family list answer as the page did");
});
