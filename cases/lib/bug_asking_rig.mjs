// bug_asking_rig.mjs — the open bug card that waits on an answer, on the made-up board (lib/kanban_board.mjs), at the two sizes.
//   SIZES, ASKED, DESC     the sizes, the question's words, a filed description long enough to fill its 240 px cap
//   openWith(t, size, answered)  the card opened with one question, answered or not -> {opening, ...}
//   measure(opening)       the plate's visible window, the question's text, the name and the description field, as numbers
// Nothing reaches the server: a board write is answered {} by lib/kanban_board.mjs.
import { SIZES, openLong } from "./bug_title_rig.mjs";
import { CARDS } from "./kanban_board.mjs";

export { SIZES };
const AT = "2026-11-18T12:00:00.000Z";
export const ASKED = "Keep the old hint?";
export const DESC = [
  "You would see the hint name its repo path where it means an absolute one, and the sweep refuse the path you gave it.",
  "For the fixer, as filed: the hint is drawn from the card's repo field, which holds a relative path, while the sweep checks for a path that starts with a slash.",
  "Steps: open the Bugs board, press the card, read the hint under the title, then press Sweep and read the refusal. The two paths differ by their first segment.",
  "What I expected: the hint says the same path the sweep accepts. What happened instead: the hint says a path the sweep then refuses, every time, on every board.",
].join("\n\n");

const question = (d, answered) => ({
  id: d.id + "-q1", cardId: d.id, text: ASKED, options: ["Keep it", "Drop it"], multi: false, otherOn: false,
  answered, selected: answered ? ["Keep it"] : [], other: "", sortOrder: 0, createdAt: AT, answeredAt: answered ? AT : null,
});

export const openWith = (t, size, answered) =>
  openLong(t, size, (d) => ({ ...d, title: CARDS.regress.title, description: DESC, questions: [question(d, answered)] }));

export const measure = (opening) => opening.evaluate((plate, [asked, desc]) => {
  const top = plate.getBoundingClientRect().top + plate.clientTop;
  const bottom = Math.min(top + plate.clientHeight, innerHeight);
  const box = (r) => ({ top: Math.round(r.top), bottom: Math.round(r.bottom) });
  const sec = plate.querySelector("[data-drawer-questions]");
  let q = null;
  if (sec) {
    const w = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n && !q; n = w.nextNode()) {
      if (!n.nodeValue.includes(asked)) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      q = box(r.getBoundingClientRect());
    }
  }
  const field = [...plate.querySelectorAll("textarea")].find((x) => x.value === desc);
  const name = plate.querySelector("[data-bug-title]");
  const s = field ? getComputedStyle(field) : null;
  return {
    win: { top: Math.round(top), bottom: Math.round(bottom) }, scrollTop: plate.scrollTop,
    sec: sec ? box(sec.getBoundingClientRect()) : null, q, name: name ? box(name.getBoundingClientRect()) : null,
    desc: field ? { h: Math.round(field.getBoundingClientRect().height), ch: field.clientHeight, sh: field.scrollHeight, maxH: s.maxHeight, oy: s.overflowY } : null,
  };
}, [ASKED, DESC]);