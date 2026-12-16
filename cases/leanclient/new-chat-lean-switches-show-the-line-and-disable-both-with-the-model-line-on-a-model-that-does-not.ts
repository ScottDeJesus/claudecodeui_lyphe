// The new-chat Lean switches: Lean context is a switch with its kept-short line, Drop thinking stands under it only while Lean is on,
// and on a model that does not take Lean every switch drawn is disabled with the Opus and Fable line under them.
//
// protects: src/modules/chat/transcript/NewChatLeanSwitches.tsx, src/shared/ui/Switch.tsx
// writes: none
//
// No model call, no server. The real component is drawn by react-dom/server under cloudcli-tsx with an English i18n instance holding no
// resources, so every string is its defaultValue. Nothing is written.

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe";
const MODEL_LINE = "Lean context works on Opus and Fable chats only.";
const KEPT_LINE = "Finished turns are kept short in what the model is sent; the originals stay in this chat's store.";
const noop = () => undefined;

runCase(async () => {
  let Switches: any;
  try {
    await i18n.use(initReactI18next).init({ lng: "en", fallbackLng: "en", ns: ["chat"], defaultNS: "chat", resources: {}, interpolation: { escapeValue: false } });
    Switches = (await import(ROOT + "/src/modules/chat/transcript/NewChatLeanSwitches.tsx")).default;
  } catch (error: any) {
    return cannotRun("the switches would not load: " + String(error?.message ?? error).split("\n")[0]);
  }
  const draw = (props: object) => {
    const html = renderToStaticMarkup(React.createElement(Switches, { lean: false, dropThinking: false, available: true, onLean: noop, onDropThinking: noop, ...props }));
    const text = html.replace(/<[^>]+>/g, " ").replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
    const switches = [...html.matchAll(/<button([^>]*role="switch"[^>]*)>/g)].map((m) => ({
      label: /aria-label="([^"]*)"/.exec(m[1])?.[1] ?? "",
      checked: /aria-checked="true"/.test(m[1]),
      disabled: /\sdisabled(="")?(\s|$)/.test(m[1]),
    }));
    return { text: text.replace(/\s+/g, " "), switches };
  };
  const wrong: string[] = [];

  const off = draw({});
  if (off.switches.length !== 1 || off.switches[0].label !== "Lean context" || off.switches[0].checked || off.switches[0].disabled) wrong.push("off: want one unchecked enabled 'Lean context' switch, got " + JSON.stringify(off.switches));
  if (!off.text.includes(KEPT_LINE)) wrong.push("off: the kept-short line is missing");
  if (off.text.includes(MODEL_LINE)) wrong.push("off on an allowed model: the model line is shown");

  const on = draw({ lean: true });
  if (on.switches.map((s) => s.label).join("|") !== "Lean context|Drop thinking") wrong.push("on: want 'Lean context' then 'Drop thinking', got " + JSON.stringify(on.switches));
  else if (!on.switches[0].checked || on.switches[1].checked || on.switches.some((s) => s.disabled)) wrong.push("on: want Lean checked, Drop thinking unchecked, both enabled");

  const drop = draw({ lean: true, dropThinking: true });
  if (drop.switches.length !== 2 || !drop.switches[1].checked) wrong.push("drop thinking on: its switch is not checked");

  const refused = draw({ lean: true, dropThinking: true, available: false });
  if (refused.switches.length === 0 || refused.switches.some((s) => !s.disabled)) wrong.push("refused: a switch drawn is not disabled: " + JSON.stringify(refused.switches));
  if (!refused.text.includes(MODEL_LINE)) wrong.push("refused: the model line is not under the switches");
  const refusedOff = draw({ lean: false, available: false });
  if (refusedOff.switches.some((s) => !s.disabled) || !refusedOff.text.includes(MODEL_LINE)) wrong.push("refused with Lean off: the switch is not disabled or the model line is missing");

  if (wrong.length) return broken("the new-chat Lean switches (src/modules/chat/transcript/NewChatLeanSwitches.tsx) draw wrong: " + wrong.join("; "));
  return held("the new-chat switches draw Lean context with its line, Drop thinking only while on, and both disabled with the model line on a refused model");
});
