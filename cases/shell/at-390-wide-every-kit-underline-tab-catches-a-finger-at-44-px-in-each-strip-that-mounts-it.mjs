// protects: src/shared/ui/verve/feedback.css, src/shared/ui/Tabs.tsx, src/modules/api-tab/ApiPanel.tsx, src/modules/affected-areas/FaceStrip.tsx, src/modules/git-panel/GitRepositoriesPanel.tsx, src/modules/settings/tabs/agents-settings/sections/AgentCategoryTabsSection.tsx, src/modules/document-preview/SheetPreview.tsx, src/modules/chat/transcript/shapes/TabbedCode.tsx
// writes: none
//
// Under a finger every tab of the kit's underline Tabs catches a press at least 44 px tall (the touch law, INV-10275), in every
// strip that mounts it, while a desk keeps the drawn strip. MEASURED BY HIT TEST: at the tab's centre x the case walks up and
// down until elementFromPoint lands on something that is neither the tab nor inside it, so a ::before catch counts and one an
// overflow-x scroller clips does not. Two strips are measured where they live (API services, Agent settings); the others need
// a file, a chat or a project to draw, so the live API strip is copied into the wrapper chain each mount file draws around its
// <Tabs variant="underline"> (literal classNames of its ancestor lines; vv-tabs--equal added where the mount passes equal) and
// measured there. Nothing is pressed or written.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { openAgents } from "../lib/agents_settings.mjs";
import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FINGER_PX = 43.5; // 44 px, less the half pixel a layout may round away
const PHONE = { width: 390, height: 844 };
const DESK = { width: 1440, height: 900 };
const API_STRIP = '[role="tablist"][aria-label="API services"]';
const AGENT_STRIP = '[role="tablist"][aria-label="Agent settings"]';
const WAIT_MS = 20000;
const COPIES = [
  ["FaceStrip.tsx", "src/modules/affected-areas/FaceStrip.tsx"],
  ["GitRepositoriesPanel.tsx", "src/modules/git-panel/GitRepositoriesPanel.tsx"],
  ["AgentCategoryTabsSection.tsx", "src/modules/settings/tabs/agents-settings/sections/AgentCategoryTabsSection.tsx"],
  ["SheetPreview.tsx", "src/modules/document-preview/SheetPreview.tsx"],
  ["TabbedCode.tsx", "src/modules/chat/transcript/shapes/TabbedCode.tsx"],
];

/** The literal classNames of the lines that open the ancestors of the file's underline <Tabs>, outermost first; null when none. */
function mountOf(source) {
  const lines = source.split("\n");
  const indent = (s) => s.match(/^\s*/)[0].length;
  let at = -1;
  let element = "";
  for (let i = 0; i < lines.length && at < 0; i += 1) {
    if (!/<Tabs\b/.test(lines[i])) continue;
    const text = lines.slice(i, i + 14).join("\n");
    const end = text.indexOf("/>");
    const body = end >= 0 ? text.slice(0, end) : text;
    if (/variant="underline"/.test(body)) { at = i; element = body; }
  }
  if (at < 0) return null;
  const chain = [];
  let level = indent(lines[at]);
  for (let i = at - 1; i >= 0 && chain.length < 6; i -= 1) {
    const line = lines[i];
    if (!line.trim()) continue;
    if (/^\s*return\s*\(/.test(line) || /^\s*(export\s+)?(default\s+)?function\b/.test(line)) break;
    if (indent(line) < level && /^\s*<[A-Za-z]/.test(line)) {
      level = indent(line);
      let cls = "";
      for (let j = i; j < Math.min(i + 4, at); j += 1) {
        if (j > i && /^\s*</.test(lines[j])) break;
        const m = lines[j].match(/className="([^"]*)"/);
        if (m) { cls = m[1]; break; }
      }
      chain.unshift(cls);
    }
  }
  return { chain, equal: /\bequal\b/.test(element) };
}

async function heightsOf(page, selector) {
  return page.evaluate((sel) => {
    const list = document.querySelector(sel);
    if (!list) return null;
    const tabs = [...list.querySelectorAll('[role="tab"]')].filter((tab) => tab.getClientRects().length > 0);
    return tabs.map((tab) => {
      tab.scrollIntoView({ block: "nearest", inline: "center" });
      const r = tab.getBoundingClientRect();
      const x = r.x + r.width / 2;
      const cy = r.y + r.height / 2;
      const owns = (el) => Boolean(el) && (el === tab || tab.contains(el));
      let up = 0;
      while (up < 60 && owns(document.elementFromPoint(x, cy - up - 1))) up += 1;
      let down = 0;
      while (down < 60 && owns(document.elementFromPoint(x, cy + down + 1))) down += 1;
      return { name: tab.getAttribute("aria-label") || tab.textContent.trim(), hit: owns(document.elementFromPoint(x, cy)) ? up + down + 1 : 0, drawn: Math.round(r.height) };
    });
  }, selector);
}

const shown = (locator) => locator.isVisible().catch(() => false);

/** The API view: the Menu press brings the rail out where it is hidden (a phone's drawer), Insights is picked, its strip turned to Spend. */
async function openApi(page) {
  const menu = page.getByRole("button", { name: "Menu", exact: true }).first();
  const place = page.locator('[data-place-name="insights"]').first();
  await menu.or(place).first().waitFor({ state: "visible", timeout: 30000 }).catch(() => undefined);
  if (!(await shown(place)) && (await shown(menu))) await menu.click();
  await place.waitFor({ state: "visible", timeout: 8000 }).catch(() => undefined);
  if (!(await shown(place))) return false;
  await place.click();
  const faces = page.locator('[data-place-strip="insights"]').first();
  await faces.waitFor({ state: "visible", timeout: WAIT_MS }).catch(() => undefined);
  if (!(await shown(faces))) return false;
  await faces.getByRole("tab", { name: "Spend", exact: false }).first().click({ timeout: WAIT_MS }).catch(() => undefined);
  return page.locator(API_STRIP).first().waitFor({ state: "visible", timeout: WAIT_MS }).then(() => true, () => false);
}

const shortOf = (place, rows) => {
  const short = rows.filter((row) => row.hit < FINGER_PX);
  return short.length === 0 ? null : place + " " + Math.min(...short.map((row) => row.hit)) + "px " + short.length + "/" + rows.length;
};

runCase(async (t) => {
  const fails = [];
  const seen = [];

  const phone = await withPage(t, { viewport: PHONE });
  await openAgents(phone);
  await phone.locator(AGENT_STRIP).first().waitFor({ timeout: WAIT_MS });
  const agents = await heightsOf(phone, AGENT_STRIP);
  if (!agents || agents.length < 2) return broken("AgentCategoryTabsSection.tsx: Settings > Agents at 390x844 draws no Agent settings strip of two or more tabs");
  seen.push(agents);
  const agentShort = shortOf("AgentCategoryTabsSection.tsx live", agents);
  if (agentShort) fails.push(agentShort);

  await phone.reload({ waitUntil: "domcontentloaded" });
  if (!(await openApi(phone))) return cannotRun("the API view's API services strip did not draw at 390x844 through Menu > Insights > Spend — the way in moved, not a finding");
  const api = await heightsOf(phone, API_STRIP);
  if (!api || api.length < 2) return broken("ApiPanel.tsx: the API services strip at 390x844 holds fewer than two tabs");
  seen.push(api);
  const apiShort = shortOf("ApiPanel.tsx live", api);
  if (apiShort) fails.push(apiShort);

  for (const [place, file] of COPIES) {
    const mount = mountOf(fs.readFileSync(path.join(REPO, file), "utf8"));
    if (!mount) { fails.push(place + " mounts no <Tabs variant=\"underline\"> any more"); continue; }
    await phone.evaluate(({ place, mount, strip }) => {
      const source = document.querySelector(strip);
      const host = document.createElement("div");
      host.setAttribute("data-case-copy", place);
      host.style.cssText = "position:fixed;left:0;top:240px;width:100%;z-index:2147483647;background:#fff";
      let at = host;
      for (const cls of mount.chain) {
        const wrapper = document.createElement("div");
        wrapper.className = cls;
        at.appendChild(wrapper);
        at = wrapper;
      }
      const copy = source.cloneNode(true);
      copy.removeAttribute("aria-label");
      if (mount.equal) copy.classList.add("vv-tabs--equal");
      at.appendChild(copy);
      document.body.appendChild(host);
    }, { place, mount, strip: API_STRIP });
    const rows = await heightsOf(phone, '[data-case-copy="' + place + '"] [role="tablist"]');
    await phone.evaluate((p) => document.querySelector('[data-case-copy="' + p + '"]')?.remove(), place);
    if (!rows || rows.length === 0) { fails.push(place + " copy drew no tab"); continue; }
    seen.push(rows);
    const short = shortOf(place, rows);
    if (short) fails.push(short);
  }

  const desk = await withPage(t, { viewport: DESK });
  await openAgents(desk);
  await desk.locator(AGENT_STRIP).first().waitFor({ timeout: WAIT_MS });
  const deskAgents = (await heightsOf(desk, AGENT_STRIP)) ?? [];
  await desk.reload({ waitUntil: "domcontentloaded" });
  if (!(await openApi(desk))) return cannotRun("the API view's API services strip did not draw at 1440x900 — the way in moved, not a finding");
  const deskApi = (await heightsOf(desk, API_STRIP)) ?? [];
  if (deskAgents.length < 2 || deskApi.length < 2) fails.push("at 1440x900 a live strip draws under two tabs (Agent settings " + deskAgents.length + ", API services " + deskApi.length + ")");
  const tall = [...deskAgents, ...deskApi].filter((row) => row.drawn >= 44);
  if (tall.length > 0) fails.push("desk 1440x900 grew: " + tall.map((row) => row.name + " " + row.drawn + " px").slice(0, 4).join(", ") + "");

  if (fails.length > 0) return broken("feedback.css underline tab under 44 px at 390x844: " + fails.join("; "));
  const all = seen.flat();
  return held(all.length + " underline tabs over 7 places at 390x844 catch at least " + Math.min(...all.map((row) => row.hit)) + " px; desk strips drawn " + Math.max(...[...deskAgents, ...deskApi].map((row) => row.drawn)) + " px at most");
});
