// protects: src/modules/proving-views/utils/bulletinCompareModel.ts
// writes: none
// Bulletin compare's model (src/modules/proving-views/utils/bulletinCompareModel.ts) imported under node -> confidences, fields, pages, verdicts and carriers are asked of it -> confidence null is none, at or above 0.9 high, at or above 0.7 mid, else low, a rounded percent; FIELD_ROWS is state.js's fifteen keys in order with its six accents; empty is a dash, loss_types joined, an empty scope_predicate {}, booleans Yes/No, confidence a percent; the PDF page is source_page above 0 else 1; an unknown verdict word is unnamed (drawn raw); an option reads carrier · number (count).

import path from "node:path";
import { fileURLToPath } from "node:url";
import { broken, held, runCase } from "../lib/case.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const MODEL = path.join(ROOT, "src/modules/proving-views/utils/bulletinCompareModel.ts");
const FIELDS = ["subject", "stage", "deadline_type", "trigger_event", "notification_window_hours", "window_time_basis", "is_cadence", "cadence_period", "threshold_value", "threshold_unit", "requires_pre_approval", "loss_types", "scope_predicate", "confidence", "source_page"];
const ACCENTS = ["deadline_type", "notification_window_hours", "window_time_basis", "threshold_value", "threshold_unit", "confidence"];

function rule(extra: Record<string, unknown>): any {
  const blank: Record<string, unknown> = { id: "r1", needs_review: false };
  for (const key of FIELDS) blank[key] = null;
  return { ...blank, ...extra };
}

runCase(async () => {
  let m: any;
  try { m = await import(MODEL); } catch (error) { return broken("the model will not load: " + String((error as Error).message).split("\n")[0]); }
  const wrong: string[] = [];
  const eq = (label: string, got: unknown, want: unknown) => { if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(label + " -> " + JSON.stringify(got) + ", want " + JSON.stringify(want)); };
  const bands: Array<[number | null, string]> = [[null, "none"], [1, "high"], [0.9, "high"], [0.8999, "mid"], [0.7, "mid"], [0.6999, "low"], [0, "low"]];
  for (const [c, b] of bands) eq("band of " + c, m.confidenceBand(c), b);
  eq("percent of 0.876", m.percentOf(0.876), 88);
  eq("percent of 0.904", m.percentOf(0.904), 90);
  eq("FIELD_ROWS keys", m.FIELD_ROWS.map((r: any) => r.key), FIELDS);
  eq("FIELD_ROWS accents", m.FIELD_ROWS.filter((r: any) => r.accent).map((r: any) => r.key), ACCENTS);
  const shown = (key: string, value: unknown) => { const v = m.fieldValue(key, rule({ [key]: value })); return v.kind === "flag" ? (v.yes ? "Yes" : "No") : v.text; };
  eq("empty subject", shown("subject", ""), "—");
  eq("null stage", shown("stage", null), "—");
  eq("loss_types []", shown("loss_types", []), "—");
  eq("loss_types two", shown("loss_types", ["water", "fire"]), "water, fire");
  eq("scope {}", shown("scope_predicate", {}), "{}");
  if (!/"zip"/.test(String(shown("scope_predicate", { zip: "02134" })))) wrong.push("a scope with a key is not shown with it");
  eq("cadence true", shown("is_cadence", true), "Yes");
  eq("pre-approval false", shown("requires_pre_approval", false), "No");
  eq("confidence 0.93", shown("confidence", 0.93), "93%");
  eq("window 24", shown("notification_window_hours", 24), "24");
  const pages: Array<[number | null, number]> = [[3, 3], [0, 1], [null, 1], [-2, 1]];
  for (const [p, n] of pages) eq("page of source_page " + p, m.sourcePageOf(rule({ source_page: p })), n);
  eq("option", m.carrierOptionLabel({ bulletin_id: "b", carrier_name: "Farmers", bulletin_number: "FA-2026-03", rule_count: 230 }), "Farmers · FA-2026-03 (230)");
  eq("rule total", m.ruleTotal([{ rule_count: 230 }, { rule_count: 12 }]), 242);
  eq("need review", m.needsReviewCount([rule({ needs_review: true }), rule({}), rule({ needs_review: true })]), 2);
  for (const w of ["confirmed", "corrected", "duplicate", "not_on_page", "unsettled"]) eq("verdict " + w, m.verdictLook(w).known, w);
  eq("unknown verdict word", m.verdictLook("withdrawn").known, null);
  const at = (verdict: string, live: boolean, id: string | null) => m.standingOf({ verdict, list_rule_live: live, list_rule_id: id, quote: null, reason: null, doubt: null, checked_at: null });
  eq("live unsettled", at("unsettled", true, "x"), "strict");
  eq("live confirmed", at("confirmed", true, "x"), "settled");
  eq("listed, stopped", at("corrected", false, "x"), "stopped");
  eq("unlisted unsettled", at("unsettled", false, null), "none");
  eq("unlisted confirmed", at("confirmed", false, null), null);
  if (wrong.length) return broken(wrong.slice(0, 4).join("; "));
  return held("bands, percents, fifteen fields and six accents, value rules, pages, option, counts, verdicts and standings answer as state.js and verdict.js did");
});
