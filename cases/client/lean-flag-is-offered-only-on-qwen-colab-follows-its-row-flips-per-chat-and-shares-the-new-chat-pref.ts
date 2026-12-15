// protects: src/modules/chat/hooks/useChatLeanContext.ts, src/shared/hooks/useLeanContextNewChatPreference.ts, src/shared/userSettings.ts
// writes: none
//
// The chat's Lean flag as the composer holds it (lean-context-mode, phase 5: "leanContextAvailable is true only when the chat's
// model is qwen-colab ... a click flips the chat's flag in the composer's state"; "For a new chat, the chip and the switch show
// one value"). useChatLeanContext offers Lean only where the chat runs on the local row (provider claude, model qwen-colab); an
// open chat reads the flag its row records and a click flips it for that chat alone, never the preference; a chat not yet
// started reads and writes the leanContextNewChat preference, the one useLeanContextNewChatPreference hands the new-session
// switch, so a click on either is what the other shows; a chat minted from it keeps the choice its first send carried before
// its row is read back; and a chat off the local row reads Lean off whatever the preference says.
//
// The hooks' own code runs: each is called through a stand-in React dispatcher that keeps one component's useState slots
// across renders (no DOM, no renderer), and the preference store's browser globals (localStorage, window, document, fetch)
// are stubbed in this process before it loads. Nothing leaves the process.

import React from "react";

import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

type Lean = {
  leanContext: boolean;
  toggleLeanContext: () => void;
  leanContextAvailable: boolean;
  adoptNewChatLeanContext: (sessionId: string) => void;
};
type NewChatPreference = { enabled: boolean; setEnabled: (next: boolean) => void };
type Slot = { get: () => unknown; set: (dispatcher: unknown) => void };
type Dispatcher = Record<string, (...args: any[]) => unknown>;

const LOCAL_MODEL = "qwen-colab";

function stubBrowser(sent: string[]): void {
  const kept = new Map<string, string>();
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, String(value)),
    removeItem: (key: string) => void kept.delete(key),
    clear: () => kept.clear(),
    key: (index: number) => [...kept.keys()][index] ?? null,
    get length() {
      return kept.size;
    },
  };
  const doc: any = new EventTarget();
  doc.visibilityState = "visible";
  doc.hidden = false;
  const win: any = new EventTarget();
  Object.assign(win, { localStorage: storage, document: doc, location: new URL("http://127.0.0.1:5183/"), setTimeout, clearTimeout });
  Object.assign(globalThis as any, { window: win, document: doc, localStorage: storage, location: win.location });
  (globalThis as any).fetch = async (url: unknown, init: RequestInit = {}) => {
    sent.push(`${(init.method ?? "GET").toUpperCase()} ${String(url)} ${typeof init.body === "string" ? init.body : ""}`);
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  };
}

// Where React reads the hook dispatcher at each hook call: ReactCurrentDispatcher.current in React 18, H in React 19.
function dispatcherSlot(): Slot | null {
  const internals = React as any;
  const v18 = internals.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED?.ReactCurrentDispatcher;
  if (v18) return { get: () => v18.current, set: (d) => { v18.current = d; } };
  const v19 = internals.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  if (v19) return { get: () => v19.H, set: (d) => { v19.H = d; } };
  return null;
}

// One mounted component: each call renders the hook again over the same state slots, as React re-renders it.
function mount(slot: Slot) {
  const slots: unknown[] = [];
  let at = 0;
  const keep = (make: () => unknown): number => {
    const index = at++;
    if (!(index in slots)) slots[index] = make();
    return index;
  };
  const dispatcher: Dispatcher = {
    useState: (initial: unknown) => {
      const index = keep(() => (typeof initial === "function" ? (initial as () => unknown)() : initial));
      const set = (next: unknown) => {
        slots[index] = typeof next === "function" ? (next as (held: unknown) => unknown)(slots[index]) : next;
      };
      return [slots[index], set];
    },
    useRef: (initial: unknown) => slots[keep(() => ({ current: initial }))],
    useCallback: (callback: unknown) => {
      at++;
      return callback;
    },
    useMemo: (make: () => unknown) => {
      at++;
      return make();
    },
    useEffect: () => void at++,
    useLayoutEffect: () => void at++,
    useInsertionEffect: () => void at++,
    useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => {
      at++;
      return getSnapshot();
    },
    useContext: (context: any) => context?._currentValue,
    useDebugValue: () => undefined,
  };
  return <T>(hook: () => T): T => {
    at = 0;
    const before = slot.get();
    slot.set(dispatcher);
    try {
      return hook();
    } finally {
      slot.set(before);
    }
  };
}

runCase(async () => {
  const sent: string[] = [];
  process.on("unhandledRejection", (error) => void sent.push(`unhandled ${String(error)}`));
  stubBrowser(sent);
  const slot = dispatcherSlot();
  if (!slot) return cannotRun("this React exposes no hook dispatcher to stand in for");
  let useChatLeanContext: (provider: string, model: string, sessionId: string | null, sessionLeanContext: boolean) => Lean;
  let useLeanContextNewChatPreference: () => NewChatPreference;
  try {
    ({ useChatLeanContext } = (await import("../../src/modules/chat/hooks/useChatLeanContext.ts")) as any);
    ({ useLeanContextNewChatPreference } = (await import("../../src/shared/hooks/useLeanContextNewChatPreference.ts")) as any);
  } catch (error) {
    return broken(`the Lean hooks would not load: ${String((error as Error)?.message ?? error).split("\n")[0]}`);
  }
  if (typeof useChatLeanContext !== "function") return broken("src/modules/chat/hooks/useChatLeanContext.ts exports no useChatLeanContext");
  if (typeof useLeanContextNewChatPreference !== "function") return broken("src/shared/hooks/useLeanContextNewChatPreference.ts exports no useLeanContextNewChatPreference");

  const wrong: string[] = [];
  const expect = (said: string, got: unknown, want: unknown) => {
    if (got !== want) wrong.push(`${said} reads ${String(got)}, not ${String(want)}`);
  };
  const chip = mount(slot);
  const toggle = mount(slot);
  const newChat = () => chip(() => useChatLeanContext("claude", LOCAL_MODEL, null, false));
  const switchReads = () => toggle(() => useLeanContextNewChatPreference());

  // A new chat on the local row, the preference never written: offered, and off.
  expect("a new qwen-colab chat's leanContextAvailable", newChat().leanContextAvailable, true);
  expect("a new qwen-colab chat, the preference unset,", newChat().leanContext, false);
  // The chip's click writes the preference the switch shows; the switch's write is what the chip shows.
  newChat().toggleLeanContext();
  expect("the new chat after its chip's click", newChat().leanContext, true);
  expect("the new-session switch after the chip's click", switchReads().enabled, true);
  switchReads().setEnabled(false);
  expect("the new chat's chip after the switch is turned off", newChat().leanContext, false);
  switchReads().setEnabled(true);
  expect("the new chat's chip after the switch is turned on", newChat().leanContext, true);

  // Off the local row: never offered, never on, though the preference now reads on.
  for (const [provider, model] of [["claude", "opus"], ["claude", "sonnet"], ["codex", LOCAL_MODEL]]) {
    const other = mount(slot)(() => useChatLeanContext(provider, model, null, false));
    expect(`a new ${provider}/${model} chat's leanContextAvailable`, other.leanContextAvailable, false);
    expect(`a new ${provider}/${model} chat, the preference on,`, other.leanContext, false);
  }

  // An open chat reads its row's flag, never the preference; a click flips that chat alone and leaves the preference be.
  const composer = mount(slot);
  const open = (id: string, row: boolean) => composer(() => useChatLeanContext("claude", LOCAL_MODEL, id, row));
  expect("an open chat whose row reads 0, the preference on,", open("case-a", false).leanContext, false);
  expect("an open chat whose row reads 1", open("case-c", true).leanContext, true);
  open("case-a", false).toggleLeanContext();
  expect("chat case-a after its chip's click", open("case-a", false).leanContext, true);
  expect("chat case-b (row 0) on the same composer after case-a's click", open("case-b", false).leanContext, false);
  expect("chat case-a back on screen", open("case-a", false).leanContext, true);
  open("case-c", true).toggleLeanContext();
  expect("chat case-c (row 1) after its chip's click", open("case-c", true).leanContext, false);
  expect("the new-chat preference after open chats' clicks", switchReads().enabled, true);

  // A chat minted from the new-chat screen keeps the choice its first send carried, before its row is read back.
  const minting = mount(slot);
  minting(() => useChatLeanContext("claude", LOCAL_MODEL, null, false)).adoptNewChatLeanContext("case-new");
  expect("the minted chat, its row not yet read back,", minting(() => useChatLeanContext("claude", LOCAL_MODEL, "case-new", false)).leanContext, true);

  await new Promise((resolve) => setTimeout(resolve, 700)); // the preference store's debounced write settles inside the case
  if (wrong.length > 0) return broken(wrong.slice(0, 6).join("; ") + (wrong.length > 6 ? ` (+${wrong.length - 6})` : ""));
  const told = sent.some((line) => line.includes("leanContextNewChat"));
  return held(`Lean offered only on claude/qwen-colab (not claude/opus, claude/sonnet or codex/qwen-colab); a new chat's chip and the new-session switch read and write one leanContextNewChat preference${told ? " (its write went to the server)" : ""}; an open chat reads its row's flag and a click flips that chat alone, the preference untouched; a minted chat keeps its first send's choice`);
});
