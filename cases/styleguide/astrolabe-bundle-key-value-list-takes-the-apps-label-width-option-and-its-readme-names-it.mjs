// The style guide's KeyValueList keeps step with the app's (card: field names in the bulletin comparison panel wrap onto two
// lines). The app's KeyValueList gains a label-width option (a prop of KeyValueList.tsx beyond items and className, or a CSS
// variable in astrolabe.css's .ast-kv column), read from disk here; the catalogue's bundle.js KeyValueList, drawn on a bare
// catalogue page (bundle.css, React 18 and bundle.js in its head, lib/astrolabe_catalogue.mjs), must honour the same option:
// with none its label column stays 78px (size-label), with it (168 or '168px' for a prop, '168px' for a variable) its column
// is at least 160 px and holds six bulletin labels of up to fifteen characters on one line, uncut. The component's README
// must name the option. Read at 1440x900 and 390x844 under a made-up origin; every outside request is refused. Nothing is written.
//
// protects: design-system/astrolabe/components/bundle.js, design-system/astrolabe/components/bundle.css, design-system/astrolabe/components/KeyValueList/README.md, src/shared/ui/KeyValueList.tsx, src/shared/ui/verve/astrolabe.css
// writes: none

import fs from "node:fs";
import path from "node:path";

import { withPage } from "../lib/app.mjs";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";
import { REPO, SIZES, missingReact, onCatalogue, readGuide } from "../lib/astrolabe_catalogue.mjs";

const LABELS = ["Deadline type", "Window (hrs)", "Pre-approval?", "Scope predicate", "Trigger event", "Threshold unit"];
const WIDTH = 168;
const WIDE_ENOUGH_PX = 160;
const DEFAULT_PX = "78px";
const README = "astrolabe/components/KeyValueList/README.md";

/** The label-width option the app's KeyValueList offers: its props beyond items and className, and the variables of its column. */
function appOptions() {
  const tsx = fs.readFileSync(path.join(REPO, "src/shared/ui/KeyValueList.tsx"), "utf8");
  const type = tsx.match(/type KeyValueListProps = \{([\s\S]*?)\n\};/);
  const props = type ? [...type[1].matchAll(/^\s*(?:readonly\s+)?([A-Za-z_$][\w$]*)\??\s*:/gm)].map((m) => m[1]).filter((n) => n !== "items" && n !== "className") : [];
  const css = fs.readFileSync(path.join(REPO, "src/shared/ui/verve/astrolabe.css"), "utf8");
  const rule = css.match(/\.ast-kv\s*\{[^}]*?grid-template-columns:\s*([^;]+);/);
  const vars = rule ? [...rule[1].matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]).filter((v) => v !== "--size-label") : [];
  return { props, vars };
}

/** Draws the bundle's KeyValueList with one attempt's option and measures it. Runs in the page. */
const DRAW = async ({ labels, attempt }) => {
  const A = window.Astrolabe;
  if (!A || !A.KeyValueList) return { error: "window.Astrolabe has no KeyValueList" };
  const host = document.getElementById("root");
  host.style.width = "360px";
  const props = { items: labels.map((l) => [l, "value"]) };
  if (attempt.prop) props[attempt.prop] = attempt.value;
  if (attempt.cssVar) props.style = { [attempt.cssVar]: attempt.value };
  const root = window.ReactDOM.createRoot(host);
  try {
    root.render(window.React.createElement(A.KeyValueList, props));
    const end = Date.now() + 5000;
    while (Date.now() < end && !host.querySelector("dl.ast-kv")) await new Promise((r) => setTimeout(r, 50));
    const dl = host.querySelector("dl.ast-kv");
    if (!dl) return { drawn: false };
    const rows = [...dl.querySelectorAll("dt")].map((dt) => {
      const cs = getComputedStyle(dt);
      const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.55;
      return { text: dt.textContent.trim(), wraps: dt.getBoundingClientRect().height > lh * 1.5, cut: dt.scrollWidth > dt.clientWidth + 1 };
    });
    return { drawn: true, column: getComputedStyle(dl).gridTemplateColumns.split(" ")[0], rows };
  } finally {
    root.unmount();
  }
};

runCase(async (t) => {
  const absent = missingReact();
  if (absent) return cannotRun("React 18's UMD build is not at " + absent);
  const fails = [];
  const { props, vars } = appOptions();
  const names = props.concat(vars);
  if (!names.length) fails.push("src/shared/ui/KeyValueList.tsx and astrolabe.css's .ast-kv offer no label-width option, so bundle.js has none to match");
  const readme = readGuide(README);
  if (readme === null) fails.push("design-system/" + README + " is not there");
  else if (names.length && !names.some((n) => readme.includes(n))) fails.push("design-system/" + README + " names none of the app's width options (" + names.join(", ") + ")");
  else if (!names.length && /78\s*px/.test(readme) && !/width/i.test(readme.replace(/78\s*px/g, ""))) fails.push("design-system/" + README + " still describes only the fixed 78px column");
  const attempts = props.flatMap((prop) => [{ prop, value: WIDTH }, { prop, value: WIDTH + "px" }]).concat(vars.map((cssVar) => ({ cssVar, value: WIDTH + "px" })));
  const app = await withPage(t, { viewport: SIZES[0] });
  const seen = new Map();
  for (const size of SIZES) {
    const found = await onCatalogue(app, size, null, async (errors) => {
      const out = [];
      const plain = await app.evaluate(DRAW, { labels: LABELS, attempt: {} });
      if (plain.error) return [plain.error];
      if (!plain.drawn) return ["bundle.js's KeyValueList drew no list"];
      if (plain.column !== DEFAULT_PX) out.push("bundle.js's KeyValueList with no option has a " + plain.column + " label column, not " + DEFAULT_PX);
      if (attempts.length) {
        let works = false;
        for (const attempt of attempts) {
          const m = await app.evaluate(DRAW, { labels: LABELS, attempt });
          if (m.drawn && parseFloat(m.column) >= WIDE_ENOUGH_PX && m.rows.every((r) => !r.wraps && !r.cut)) { works = true; break; }
        }
        if (!works) out.push("bundle.js's KeyValueList ignores the app's width option (" + names.join(", ") + "): its labels still wrap or its column stays under " + WIDE_ENOUGH_PX + "px");
      }
      if (errors.length) out.push("the page threw: " + errors[0]);
      return out;
    });
    for (const fail of found) seen.set(fail, (seen.get(fail) || []).concat([size.width + "x" + size.height]));
  }
  for (const [fail, sizes] of seen) fails.push(sizes.length === SIZES.length ? fail : fail + " (" + sizes.join(",") + ")");
  if (fails.length) return broken(fails.join(" | "));
  return held("bundle.js's KeyValueList keeps 78px with no option and, given the app's option (" + names.join(", ") + "), holds fifteen-character labels on one line in a column of " + WIDE_ENOUGH_PX + "px or more at 1440x900 and 390x844; the README names it");
});
