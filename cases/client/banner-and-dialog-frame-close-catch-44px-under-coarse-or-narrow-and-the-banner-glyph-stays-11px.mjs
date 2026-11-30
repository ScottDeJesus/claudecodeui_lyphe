// protects: src/shared/ui/verve/feedback.css, src/shared/ui/Banner.tsx, src/shared/ui/verve/panels.css
// writes: none
//
// The kit's touch law (data.css's SegmentedControl, controls.css's Switch): under @media (pointer: coarse), (max-width: 767.98px)
// every press catches a finger at 44 by 44 px while what it draws keeps its size. Card "Kit touch targets under 44 px on a phone":
// the Banner's close was a bare 11 px glyph with 2 px padding (about 15 px), and the dialog frame's close got its 44 px only under
// (max-width: 767.98px), so a wide touch screen kept the 36 px one. This case reads the three files as text, comments left out:
//   - Banner.tsx draws its close as a <button> carrying .vv-banner__close and no size, padding or inline style of its own, so
//     every caller's close is the sheet's;
//   - feedback.css, under exactly that trigger (both alternatives, comma-joined), gives .vv-banner__close a 44 px catch: the
//     element itself 44 by 44 (width/min-width and height/min-height), or a ::before/::after with content, position: absolute,
//     no pointer-events: none, the element positioned, and 44 by 44 (or an inset of -15 px or more, or a calc naming 44px);
//     the bare rule's font-size still says 11px and no touch rule changes it;
//   - panels.css, under that same trigger, sizes .vv-dialogframe__close at least 44 by 44, after the bare 36 px rule.
// Nothing is imported or run; a BROKEN line names each file that fails.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { broken, held, runCase } from "../lib/case.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FEEDBACK = "src/shared/ui/verve/feedback.css";
const PANELS = "src/shared/ui/verve/panels.css";
const BANNER = "src/shared/ui/Banner.tsx";

async function text(rel) {
  try {
    return await readFile(path.join(REPO, rel), "utf8");
  } catch {
    return null;
  }
}
const uncomment = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");

function declarations(body) {
  const out = {};
  for (const piece of body.split(";")) {
    const colon = piece.indexOf(":");
    if (colon < 0) continue;
    out[piece.slice(0, colon).trim().toLowerCase()] = piece.slice(colon + 1).trim().replace(/\s*!important$/, "");
  }
  return out;
}

// Every style rule with the @media preludes it sits under and its place in the file.
function rules(css, media = [], out = []) {
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf("{", i);
    if (open < 0) break;
    let head = css.slice(i, open);
    if (head.includes(";")) head = head.slice(head.lastIndexOf(";") + 1);
    head = head.trim();
    let depth = 1;
    let j = open + 1;
    while (j < css.length && depth > 0) {
      if (css[j] === "{") depth += 1;
      else if (css[j] === "}") depth -= 1;
      j += 1;
    }
    const body = css.slice(open + 1, j - 1);
    if (head.startsWith("@media")) rules(body, [...media, head.slice(6).trim()], out);
    else if (/^@(supports|layer|container)/.test(head)) rules(body, media, out);
    else if (!head.startsWith("@")) out.push({ at: out.length, media, selectors: head.split(",").map((s) => s.trim().replace(/\s+/g, " ")), decls: declarations(body) });
    i = j;
  }
  return out;
}

const squash = (s) => s.replace(/\s+/g, "").toLowerCase();
const touchLaw = (prelude) => {
  const alts = prelude.split(",").map(squash);
  return alts.includes("(pointer:coarse)") && alts.includes("(max-width:767.98px)");
};
const underTouch = (rule) => rule.media.length === 1 && touchLaw(rule.media[0]);
const px = (v) => {
  const hit = /^(-?\d+(?:\.\d+)?)px$/.exec(String(v ?? "").trim());
  return hit ? Number(hit[1]) : null;
};
const atLeast44 = (d, a, b) => Math.max(px(d[a]) ?? 0, px(d[b]) ?? 0) >= 44;
const square44 = (d) => atLeast44(d, "width", "min-width") && atLeast44(d, "height", "min-height");
const merge = (list) => Object.assign({}, ...list.map((r) => r.decls));

function bannerTsx(tsx, wrong) {
  if (tsx === null) return wrong.push(BANNER + ": not readable");
  const tag = /<button\b(?:=>|[^>])*?vv-banner__close(?:=>|[^>])*>/.exec(tsx);
  if (!tag) return wrong.push(BANNER + ": no <button> carries .vv-banner__close");
  const cls = /className="([^"]*)"/.exec(tag[0]);
  if (!cls) return wrong.push(BANNER + ": the close's className is not one plain string");
  const sized = cls[1].split(/\s+/).filter((c) => /^(h|w|size|p|px|py|pt|pb|pl|pr|min-h|min-w|max-h|max-w|text)-/.test(c));
  if (sized.length) wrong.push(BANNER + ": the close carries its own size classes " + sized.join(" "));
  if (/\bstyle=/.test(tag[0])) wrong.push(BANNER + ": the close carries an inline style");
}

function feedbackCss(css, wrong) {
  if (css === null) return wrong.push(FEEDBACK + ": not readable");
  const all = rules(uncomment(css));
  const isEl = (s) => /^(\.vv-banner )?\.vv-banner__close$/.test(s);
  const isPseudo = (s) => /^(\.vv-banner )?\.vv-banner__close::?(before|after)$/.test(s);
  const bare = all.filter((r) => r.media.length === 0 && r.selectors.some(isEl));
  const bareD = merge(bare);
  if (!bare.length) return wrong.push(FEEDBACK + ": no bare .vv-banner__close rule");
  if (!/11px/.test(bareD["font-size"] ?? "")) wrong.push(FEEDBACK + ": the bare .vv-banner__close font-size is " + (bareD["font-size"] ?? "unset") + ", not the 11 px glyph");
  const touchEl = all.filter((r) => underTouch(r) && r.selectors.some(isEl));
  const elD = merge(touchEl);
  if (elD["font-size"] && elD["font-size"] !== bareD["font-size"]) wrong.push(FEEDBACK + ": the touch rule changes the close's font-size to " + elD["font-size"]);
  const elementCatch = square44(elD);
  const positioned = /^(relative|absolute|fixed|sticky)$/.test(elD.position ?? bareD.position ?? "");
  const pseudoCatch = ["before", "after"].some((p) => {
    const d = merge(all.filter((r) => (underTouch(r) || r.media.length === 0) && r.selectors.some((s) => isPseudo(s) && s.endsWith(p))));
    const touched = all.some((r) => underTouch(r) && r.selectors.some((s) => isPseudo(s) && s.endsWith(p)));
    if (!touched || d.content === undefined || d.position !== "absolute" || d["pointer-events"] === "none") return false;
    const insetPx = px(d.inset);
    const wide = square44(d) || (insetPx !== null && insetPx <= -15) || /calc\([^)]*44px/.test(d.inset ?? "");
    return wide && positioned;
  });
  if (!elementCatch && !pseudoCatch) {
    wrong.push(FEEDBACK + ": no rule under @media (pointer: coarse), (max-width: 767.98px) gives .vv-banner__close a 44 by 44 px catch (" + (touchEl.length ? "its touch rule declares " + JSON.stringify(elD) : "it has no touch rule at all") + ")");
  }
}

function panelsCss(css, wrong) {
  if (css === null) return wrong.push(PANELS + ": not readable");
  const all = rules(uncomment(css));
  const isClose = (s) => /(^|\s)\.vv-dialogframe__close$/.test(s);
  const bare = all.filter((r) => r.media.length === 0 && r.selectors.some(isClose) && (r.decls.width || r.decls.height));
  const lastBare = bare.length ? Math.max(...bare.map((r) => r.at)) : -1;
  const touch = all.filter((r) => underTouch(r) && r.selectors.some(isClose) && r.at > lastBare && square44(r.decls));
  if (!touch.length) {
    const elsewhere = all.filter((r) => r.media.length && r.selectors.some(isClose) && square44(r.decls)).map((r) => r.media.join(" and "));
    wrong.push(PANELS + ": .vv-dialogframe__close is not 44 by 44 px under @media (pointer: coarse), (max-width: 767.98px)" + (elsewhere.length ? " — its 44 px sits only under @media " + elsewhere.join("; ") : ""));
  }
}

runCase(async () => {
  const wrong = [];
  bannerTsx(await text(BANNER), wrong);
  feedbackCss(await text(FEEDBACK), wrong);
  panelsCss(await text(PANELS), wrong);
  if (wrong.length) return broken(wrong.join("; "));
  return held("Banner.tsx's close is the sheet's .vv-banner__close; it and .vv-dialogframe__close each catch 44 by 44 px under the touch law, and the banner glyph stays 11 px");
});
