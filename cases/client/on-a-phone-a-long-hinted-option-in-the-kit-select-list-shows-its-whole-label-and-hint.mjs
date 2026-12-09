// protects: src/shared/ui/Select.tsx
// writes: none
// ON A PHONE A LONG HINTED OPTION IN THE KIT SELECT'S LIST CAN BE READ (card: long carrier names in the bulletin compare picker
// get cut off and cannot be read; Athena's round-1 finding). The hinted option row (Select.tsx, the li's span) is truncated with
// an ellipsis; a title reads it whole only under a mouse, and a phone shows no title, so on a touch screen the rest of the
// label and hint is never shown, and web-walk's cutoff check counts the row on a phone. On the live dev app at 390x844 this
// case loads the kit's own Select.tsx 272 px wide with a long chosen label and a long hinted option, opens it, and reads the
// hinted row: it holds when the whole text is drawn with no cut. Nothing is written; what it loaded is removed.
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { withPage } from "../lib/app.mjs";

const WIDTH = 272;
const HOST = "case-kit-select-cut-host";
const LONG = "Farmers Insurance · #5263-SF-13 (2025 Water Mitigation and Contents Pack-Out Program Bulletin, amended twice) (230)";
const HINTED = { label: "State Farm · #SF-2026-04-WTR-MITIGATION-PROGRAM-BULLETIN-RELEASE", hint: "rules from the March 2026 release, pages 1 to 48 (112)" };
const SHORT = "Allstate (4)";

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


runCase(async (t) => {
  const page = await withPage(t, { viewport: { width: 390, height: 844 } });
  const why = await mount(page).catch((e) => String(e?.message ?? e).split("\n")[0]);
  if (why) return cannotRun("could not mount the kit Select at 390x844: " + why);
  const trigger = page.locator("#" + HOST + ' .vv-select__trigger[aria-label="probe long"]').first();
  if (!(await trigger.waitFor({ timeout: 15000 }).then(() => true, () => false))) return cannotRun("the kit Select drew no trigger at 390x844");
  await trigger.click();
  const list = page.locator('[role="listbox"][aria-label="probe long"]').first();
  if (!(await list.waitFor({ timeout: 10000 }).then(() => true, () => false))) return cannotRun("the Select opened no listbox at 390x844");
  const rows = await list.locator('[role="option"] > span').evaluateAll((spans) => spans.map((s) => ({
    text: s.textContent.replace(/\s+/g, " ").trim(), cut: Math.max(s.scrollWidth - s.clientWidth, s.scrollHeight - s.clientHeight),
    ellipsis: getComputedStyle(s).textOverflow === "ellipsis" })));
  await page.evaluate(() => { window.__caseKitSelectRoot?.unmount(); document.getElementById("case-kit-select-cut-host")?.remove(); });
  const row = rows.find((r) => r.text.includes(HINTED.hint));
  if (!row) return cannotRun("the open list drew no hinted option row at 390x844");
  if (row.cut > 1) return broken("Select.tsx hinted option row at 390x844: cut " + row.cut + " px by " + (row.ellipsis ? "an ellipsis" : "a clip") + ", its label and hint shown only in a title a touch screen never shows");
  return held("the hinted option row draws its whole label and hint at 390x844 (" + row.text.length + " characters, no cut)");
});
