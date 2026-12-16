// accounts_names.mjs — the walk the Accounts panel's "whole sign-in address" cases share (cases/cutmarks/).
//   walkAccounts() -> {probes, why}   the app "cloudcli" walked at 1440x900 and 390x844 with GET /api/accounts answered with three accounts and one
//     candidate (a live identity the store does not hold) whose sign-in addresses are each far wider than the panel's name box; two accounts begin with
//     the same word, so what tells them apart is at the tail. Every probe is {probe:"accts", width, have, items:[{surface, text, raw, off}]}: one item per
//     visible element whose own text is one of those addresses. surface: "row" (AccountRowView's name) or "candidate" (CandidateRow's name). raw is how many
//     px its own box or an ancestor's clip hides (overflow hidden or clip, an ellipsis, a line clamp) — a title or data-cut mark is NOT read into it;
//     off is how far it runs past the screen's edge.
//   cutsOf(probe, surface) -> the BROKEN phrases for that surface: cut by a clip, or past the screen's edge.
import { webWalk } from "./web_walk.mjs";

export const PLACES = {
  row: "src/modules/accounts/ClaudeAccountRowViews.tsx AccountRowView (an account row's name beside its rings)",
  candidate: "src/modules/accounts/ClaudeAccountRowViews.tsx CandidateRow (a live identity's name beside its ring)",
};
export const ROWS = [
  { slug: "quillonalpha", email: "quillon.harbour.alpha.signin@example-tenant-mail.test", week: 0.36, fable: 0.61 },
  { slug: "quillonbeta", email: "quillon.harbour.beta.signin@example-tenant-mail.test", week: 0.12, fable: null },
  { slug: "wexfordops", email: "wexford.platform.team.operations@example-tenant-mail.test", week: 0.5, fable: 0.2 },
];
export const CANDIDATE = { slug: "zephyrcand", digest: "abcd1234", email: "zephyr.candidate.waiting.for.setup.signin@example-tenant-mail.test" };

const NOW = Math.floor(Date.now() / 1000);
const account = (r, i) => ({
  slug: r.slug, email: r.email, digest: "dig0000" + i, token: "saved", expires_at: NOW + 27 * 86400, chosen: i === 0, live: false, in_use: i === 0, wall: null,
  reading: { week: r.week, week_resets: NOW + 4 * 86400, at: NOW - 60, source: "stream", ...(r.fable === null ? {} : { fable: r.fable, fable_resets: NOW + 4 * 86400 }) },
  idle_hold: null, pace: { week: { projected: r.week, ceiling: 0.95 } }, room: true, why: "",
});
const PICTURE = {
  reachable: true, accounts: ROWS.map(account), candidates: [CANDIDATE], auto: false, held: false,
  chosen: { slug: ROWS[0].slug, digest: "dig00000", at: NOW - 3600, by: "operator", why: "picked by hand" }, last_switch: null,
};

// Runs in the page. Everything it needs is inside it.
async function measure(arg) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const round = (n) => Math.round(n * 10) / 10;
  const own = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").replace(/\s+/g, " ").trim();
  const visible = (e) => { const b = e.getBoundingClientRect(); const cs = getComputedStyle(e); return b.width > 0 && b.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
  const clips = (cs) => (/^(hidden|clip)$/.test(cs.overflowX) ? 1 : 0) | (/^(hidden|clip)$/.test(cs.overflowY) ? 2 : 0);
  const rawCut = (e) => {
    let worst = 0;
    const mine = getComputedStyle(e);
    if (clips(mine) & 1 && e.scrollWidth - e.clientWidth > 1) worst = Math.max(worst, e.scrollWidth - e.clientWidth);
    if (clips(mine) & 2 && e.scrollHeight - e.clientHeight > 1) worst = Math.max(worst, e.scrollHeight - e.clientHeight);
    const r = e.getBoundingClientRect();
    for (let a = e.parentElement; a && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a);
      const b = a.getBoundingClientRect();
      if (clips(cs) & 1) worst = Math.max(worst, r.right - b.right, b.left - r.left);
      if (/^(auto|scroll)$/.test(cs.overflowY)) break;
      if (clips(cs) & 2) worst = Math.max(worst, r.bottom - b.bottom, b.top - r.top);
    }
    return worst > 1 ? round(worst) : 0;
  };
  const read = () => {
    const items = [];
    for (const e of document.body.querySelectorAll("*")) {
      const t = own(e);
      if (!t || !arg.names.includes(t) || !visible(e)) continue;
      const surface = e.closest("[data-account-candidate]") ? "candidate" : e.closest("[data-account-slug]") ? "row" : null;
      if (surface === null) continue;
      const r = e.getBoundingClientRect();
      items.push({ surface, text: t, raw: rawCut(e), off: Math.max(0, round(Math.max(r.right - innerWidth, -r.left))) });
    }
    return items;
  };
  const have = (items) => items.filter((i) => i.surface === "row").length >= arg.rows && items.filter((i) => i.surface === "candidate").length >= 1;
  let items = read();
  for (let i = 0; i < 60 && !have(items); i += 1) { await sleep(100); items = read(); }
  await sleep(300);
  items = read();
  return { probe: "accts", width: innerWidth, have: have(items), items };
}

// The accounts provider reads the picture once at the workspace's mount, before any fake is in place: the app's own "accounts changed" event
// (useClaudeAccounts' ACCOUNTS_CHANGED_EVENT) makes it read again, through the fake.
const POKE = "async ({page}) => page.evaluate(() => { window.dispatchEvent(new Event('cloudcli:accounts-changed')); return { poked: true }; })";

export async function walkAccounts() {
  const names = [...ROWS.map((r) => r.email), CANDIDATE.email];
  const stepCode = "async ({page}) => page.evaluate(" + measure.toString() + ", { names: " + JSON.stringify(names) + ", rows: " + ROWS.length + " })";
  const steps = [{ fake: "/api/accounts", answer: 200, body: PICTURE }, { open: "accounts" }, { step: "poke", run: POKE }, { wait: 800 }, { step: "accts", run: stepCode }];
  const ran = await webWalk(["run", "-"], { input: JSON.stringify({ app: "cloudcli", sizes: ["desktop", "phone"], steps }), timeoutMs: 230000 });
  const probes = [];
  const collect = (v) => { if (v === null || typeof v !== "object") return; if (v.probe === "accts") probes.push(v); for (const x of Object.values(v)) collect(x); };
  for (const line of String(ran.stdout).split("\n")) { try { collect(JSON.parse(line)); } catch { continue; } }
  if (probes.length >= 2 && probes.every((p) => p.have)) return { probes, why: null };
  const got = probes.map((p) => p.width + "px have=" + p.have + " items=" + p.items.length).join("; ");
  const tail = String(ran.stderr || ran.stdout).trim().split("\n").slice(-3).join(" | ").slice(0, 300);
  return { probes, why: "the faked accounts did not show (saw " + (got || "no readings") + "; exit " + ran.status + "): " + tail };
}

export function cutsOf(probe, surface) {
  const out = [];
  for (const i of probe.items.filter((x) => x.surface === surface)) {
    const cut = i.raw > 0;
    if (cut || i.off > 1) out.push(probe.width + ": \"" + i.text + "\" is " + (cut ? "cut by " + i.raw + " px" : "past the screen edge by " + i.off + " px") + " (" + PLACES[surface] + ")");
  }
  return out;
}
