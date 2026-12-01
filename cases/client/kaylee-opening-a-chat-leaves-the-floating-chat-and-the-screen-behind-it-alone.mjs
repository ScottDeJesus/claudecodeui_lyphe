// protects: src/modules/project-workspace/CompanionHost.tsx, src/modules/companion/context/CompanionContext.tsx, src/modules/chat-host/context/ChatHostContext.tsx
// writes: none
//
// A chat Kaylee opens (her `companion_open` frame for a chat: the chat a send of hers went to, a new chat she started) never
// takes the floating chat or the screen behind it. The scratch chat (no turn sent) is floated over R&D from the rail's last
// chat; the page's socket is then handed the very frame her send produces, addressed to this page (it holds the floor), for
// another chat. The floating chat must stay on its chat (the route holds) and the screen behind must stay R&D: no "Chat is in
// the floating panel" placeholder. Before the cure the open set the Chat tab and moved the route, so the panel switched chats
// and the placeholder took the screen (measured 2026-11-30). No model turn: the frame is the server's own shape.

import { held, broken, cannotRun, runCase } from "../lib/case.mjs";
import { webWalk } from "../lib/web_walk.mjs";

const SID = "d47bf532-baa5-4d29-b38c-af943a9b4573";
const OTHER = "00000000-0000-4000-8000-0000000c0de1";
const LAST_CHAT = { role: "button", name: "Reply with the single word ok.", exact: true };
const PLACEHOLDER = "Chat is in the floating panel";

// Every socket the page opens is kept where the next step can reach it.
const hook = `async ({page}) => { await page.addInitScript(() => {
  const Native = window.WebSocket; window.__sockets = [];
  window.WebSocket = class extends Native { constructor(...a) { super(...a); window.__sockets.push(this); } };
}); return { hooked: true }; }`;

const open = `async ({page}) => { return page.evaluate(async ({ other, placeholder }) => {
  const before = location.pathname;
  const floor = sessionStorage.getItem('companion-client-id');
  const frame = { kind: 'companion_open', target: { kind: 'chat', sessionId: other }, floor, label: 'probe' };
  const live = (window.__sockets || []).filter((s) => s.readyState === 1);
  for (const s of live) s.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(frame) }));
  await new Promise((r) => setTimeout(r, 2500));
  return { probe: 'kaylee-open', before, after: location.pathname, placeholder: document.body.innerText.includes(placeholder), sockets: live.length, floor: Boolean(floor) };
}, ${JSON.stringify({ other: OTHER, placeholder: PLACEHOLDER })}); }`;

const walk = {
  app: "cloudcli",
  sizes: ["desktop"],
  steps: [
    { open: "rnd" }, { step: "hook", run: hook },
    { go: "/session/" + SID }, { wait: 1500 }, { open: "rnd" },
    { click: LAST_CHAT }, { wait: 1500 },
    { step: "open", run: open },
  ],
};

function findReading(value) {
  if (value === null || typeof value !== "object") return null;
  if (value.probe === "kaylee-open") return value;
  for (const inner of Object.values(value)) { const found = findReading(inner); if (found) return found; }
  return null;
}

runCase(async () => {
  const ran = await webWalk(["run", "-"], { input: JSON.stringify(walk), timeoutMs: 170000 });
  let reading = null;
  for (const line of String(ran.stdout).split("\n").reverse()) { try { reading = findReading(JSON.parse(line)); } catch { continue; } if (reading) break; }
  if (!reading) return cannotRun("the walk gave no reading (exit " + ran.status + "): " + (String(ran.stdout) + String(ran.stderr)).trim().split("\n").slice(-2).join(" ").slice(0, 300));
  if (!reading.floor || reading.sockets === 0) return cannotRun("the page held no companion client id or no open socket to hand her frame to");
  if (reading.before !== "/session/" + SID) return cannotRun("the floating chat was not the scratch chat before her open: " + reading.before);
  const wrong = [];
  if (reading.after !== reading.before) wrong.push("her open moved the floating chat from " + reading.before + " to " + reading.after);
  if (reading.placeholder) wrong.push("the screen behind left R&D for the Chat tab's \"" + PLACEHOLDER + "\"");
  if (wrong.length) return broken(wrong.join("; "));
  return held("her open of another chat left the floating chat on " + reading.after + " and R&D behind it");
});
