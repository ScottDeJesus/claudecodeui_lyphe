// profiles_strip.mjs — Edit Agent Chains opened over a census whose `profiles` the case says, nothing written.
//
// Usage (cases/shell/<name>.mjs):
//   const { page, requests, strip, reopen } = await openStrip(t, { profiles: SAVED, problem: null });
//   requests   every write under /api/agent-launch/ the page sent, { method, path, body } (answered here, never run)
//   reopen(next)  the census the page reads becomes `next` ({ profiles?, problem? }, or { absent: true }), the page reloads and the panel opens again
// The census is the running server's, reshaped; `launch-table` never runs.

import { withPage } from "./app.mjs";
import { answerLaunchTable, openAgentChains, openAgents } from "./agents_settings.mjs";

export const STRIP = "[data-agent-profiles]";
export const SAVED = [
  { name: "Day shift", saved_at: "2026-12-14T08:00:00Z", current: false },
  { name: "Night shift", saved_at: "2026-12-15T22:41:07Z", current: false },
  { name: "Weekend", saved_at: "2026-12-13T10:30:00Z", current: false },
];

export function shape(want, real) {
  const { profiles: _a, profiles_problem: _b, ...rest } = real;
  if (want.absent) return rest;
  return { ...rest, profiles: want.profiles ?? [], profiles_problem: want.problem ?? null };
}

export async function openStrip(t, want, { width, height } = {}) {
  const page = await withPage(t);
  if (width) await page.setViewportSize({ width, height });
  const state = { want };
  const { requests } = await answerLaunchTable(page, { census: (real) => shape(state.want, real) });
  await openAgents(page);
  await openAgentChains(page);
  const strip = page.locator(STRIP).first();
  const reopen = async (next) => {
    state.want = next;
    await page.reload({ waitUntil: "domcontentloaded" });
    await openAgents(page);
    await openAgentChains(page);
  };
  return { page, requests, strip, reopen };
}

export const press = (strip, name) => strip.getByRole("button", { name, exact: true });

export async function choose(page, name) {
  await page.locator('.vv-select__trigger[aria-label="Saved profiles"]').first().click({ timeout: 10000 });
  await page.getByRole("listbox", { name: "Saved profiles" }).getByRole("option").filter({ hasText: new RegExp(`^\\s*${name}(\\s+current)?\\s*$`, "i") }).first().click({ timeout: 10000 });
}
