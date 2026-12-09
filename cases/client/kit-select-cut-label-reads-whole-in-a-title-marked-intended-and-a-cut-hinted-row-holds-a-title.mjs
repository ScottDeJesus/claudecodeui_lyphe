// protects: src/shared/ui/Select.tsx
// writes: none
// A LONG CHOSEN LABEL IN THE KIT SELECT CAN BE READ WHOLE (card: long carrier names in the bulletin compare picker get cut off
// with three dots and cannot be read). Bulletin compare's carrier picker is the kit Select; its trigger drew the chosen label in
// a truncate span with no title and no data-cut="intended", and a hinted option row in the open list truncated the same way.
// On the live dev app, at 1440x900 and then 390x844, this case mounts the kit's own Select.tsx (served by Vite, sharing the app's
// React) 272 px wide, twice: one chosen with a long carrier label, one chosen with a long label and hint. It reads each trigger's
// label span, then opens the hinted one and reads every option row. A place cut by an ellipsis or a clip must carry its whole text
// in a title (on itself or up to its trigger / row); the trigger's cut must also sit under data-cut="intended" (pressing it opens
// the list). Each failing place is named: Select.tsx trigger, Select.tsx hinted option row. Nothing is written; the mount is removed.
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { withPage } from "../lib/app.mjs";

const SIZES = [
  { name: "1440x900", width: 1440, height: 900 },
  { name: "390x844", width: 390, height: 844 },
];
const WIDTH = 272;
const HOST = "case-kit-select-cut-host";
const LONG = "Farmers Insurance · #5263-SF-13 (2025 Water Mitigation and Contents Pack-Out Program Bulletin, amended twice) (230)";
const HINTED = { label: "State Farm · #SF-2026-04-WTR-MITIGATION-PROGRAM-BULLETIN-RELEASE", hint: "rules from the March 2026 release, pages 1 to 48 (112)" };
const SHORT = "Allstate (4)";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Mount the kit's Select twice in a fixed 272 px host, through the module URLs Vite serves the app itself. "" when mounted, else why not. */
function mount(page) {
  return page.evaluate(async ({ host, width, long, hinted, short }) => {
    const src = await (await fetch("/src/shared/ui/Select.tsx")).text();
    const m = src.match(/["'](\/node_modules\/\.vite\/deps\/react\.js\?v=[^"']+)["']/);
    if (!m) return "Vite served Select.tsx with no shared react import";
    // react-dom/client's pre-bundled URL is read off the app's own entry, so the mount shares the app's one React.
    let clientUrl = null;
    for (const entry of ["/src/main.tsx", "/src/main.jsx", "/src/index.tsx"]) {
      const text = await fetch(entry).then((r) => (r.ok ? r.text() : ""), () => "");
      const c = text.match(/["'](\/node_modules\/\.vite\/deps\/react-dom[\w.]*client\.js\?v=[^"']+)["']/);
      if (c) { clientUrl = c[1]; break; }
    }
    if (!clientUrl) return "no app entry names react-dom/client's pre-bundled module";
    const [reactMod, clientMod, selectMod] = await Promise.all([import(m[1]), import(clientUrl), import("/src/shared/ui/Select.tsx")]);
    const React = reactMod.default ?? reactMod;
    const createRoot = (clientMod.default ?? clientMod).createRoot;
    const Select = selectMod.Select ?? selectMod.default;
    if (!Select || !createRoot) return "the kit's Select or react-dom's createRoot did not load";
    const el = document.createElement("div");
    el.id = host;
    el.style.cssText = "position:fixed;left:8px;top:8px;z-index:2147483000;width:" + width + "px;display:flex;flex-direction:column;gap:8px;";
    document.body.appendChild(el);
    const options = [{ value: "long", label: long }, { value: "hinted", label: hinted.label, hint: hinted.hint }, { value: "short", label: short }];
    const root = createRoot(el);
    window.__caseKitSelectRoot = root;
    root.render(React.createElement(React.Fragment, null,
      React.createElement(Select, { ariaLabel: "probe long", value: "long", onChange: () => {}, options }),
      React.createElement(Select, { ariaLabel: "probe hinted", value: "hinted", onChange: () => {}, options })));
    return "";
  }, { host: HOST, width: WIDTH, long: LONG, hinted: HINTED, short: SHORT });
}

/** What one text element shows: its text, whether it is cut, the nearest title up to its owner, whether it is marked intended. */
function look(locator, ownerSelector) {
  return locator.evaluate((el, owner) => {
    const norm = (s) => (s ?? "").replace(/\s+/g, " ").trim();
    const cs = getComputedStyle(el);
    const cutPx = Math.max(el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight);
    const stop = el.closest(owner);
    let title = null;
    for (let n = el; n; n = n.parentElement) {
      if (n.hasAttribute("title")) { title = n.getAttribute("title"); break; }
      if (n === stop) break;
    }
    return { text: norm(el.textContent), cutPx, form: cs.textOverflow === "ellipsis" ? "an ellipsis" : "a clip",
      title: title === null ? null : norm(title), intended: Boolean(el.closest('[data-cut="intended"]')) };
  }, ownerSelector);
}

const titleWord = (r) => (r.title === null ? "no title" : r.title === r.text ? "a whole title" : 'a title "' + r.title.slice(0, 40) + '" short of its text');

runCase(async (t) => {
  const fails = [];
  const seen = [];
  for (const size of SIZES) {
    const page = await withPage(t, { viewport: { width: size.width, height: size.height } });
    const why = await mount(page).catch((e) => String(e?.message ?? e).split("\n")[0]);
    if (why) return cannotRun("could not mount the kit Select at " + size.name + ": " + why);
    for (const label of ["probe long", "probe hinted"]) {
      const trigger = page.locator("#" + HOST + ' .vv-select__trigger[aria-label="' + label + '"]').first();
      if (!(await trigger.waitFor({ timeout: 15000 }).then(() => true, () => false))) return cannotRun("the kit Select drew no trigger labelled " + label + " at " + size.name);
      await sleep(200);
      const r = await look(trigger.locator(":scope > span").first(), ".vv-select__trigger");
      if (r.cutPx <= 1) { seen.push(label + " trigger whole at " + size.name); continue; }
      seen.push(label + " trigger cut " + r.cutPx + "px at " + size.name);
      const wrong = [];
      if (r.title !== r.text) wrong.push(titleWord(r));
      if (!r.intended) wrong.push('no data-cut="intended"');
      if (wrong.length) fails.push("Select.tsx trigger (" + label + ") at " + size.name + ": cut " + r.cutPx + " px by " + r.form + " with " + wrong.join(" and "));
    }
    await page.locator("#" + HOST + ' .vv-select__trigger[aria-label="probe hinted"]').first().click();
    const list = page.locator('[role="listbox"]').last();
    if (!(await list.waitFor({ timeout: 10000 }).then(() => true, () => false))) return cannotRun("the hinted Select opened no listbox at " + size.name);
    const rows = list.locator('[role="option"]');
    const n = await rows.count();
    let hintedRows = 0;
    for (let i = 0; i < n; i++) {
      const row = rows.nth(i);
      const span = row.locator(":scope > span").first();
      if ((await span.count()) === 0) continue;
      const r = await look(span, '[role="option"]');
      const isHinted = r.text.includes(HINTED.hint);
      if (isHinted) hintedRows++;
      if (r.cutPx <= 1) { if (isHinted) seen.push("hinted row whole at " + size.name); continue; }
      if (isHinted) seen.push("hinted row cut " + r.cutPx + "px at " + size.name);
      if (r.title !== r.text) fails.push("Select.tsx " + (isHinted ? "hinted " : "") + "option row (" + r.text.slice(0, 30) + "…) at " + size.name + ": cut " + r.cutPx + " px by " + r.form + " with " + titleWord(r));
    }
    if (hintedRows === 0) return cannotRun("the open list drew no hinted option row at " + size.name);
    await page.keyboard.press("Escape");
    await page.evaluate(() => { window.__caseKitSelectRoot?.unmount(); document.getElementById("case-kit-select-cut-host")?.remove(); });
  }
  if (fails.length) return broken("a cut Select text cannot be read whole: " + fails.join("; "));
  return held("every cut place of the kit Select carries its whole text in a title and the trigger's cut is marked intended — " + seen.join(", "));
});
