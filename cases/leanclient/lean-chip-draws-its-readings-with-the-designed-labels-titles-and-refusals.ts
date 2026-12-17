// The composer's Lean chip draws each reading as designed: off, on with its freed figure, refused (model not Opus or Fable), service down, Drop thinking.
//
// protects: src/modules/chat/composer/ComposerLeanChip.tsx, src/shared/ui/Chip.tsx
// writes: none
//
// No model call, no server. The real chip is drawn by react-dom/server under cloudcli-tsx with an English i18n instance holding no
// resources, so every string is its defaultValue; the markup is read button by button. Nothing is written.

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { broken, cannotRun, held, runCase } from "../lib/case.mjs";

const ROOT = "/home/lyphe/.claude/claudecodeui_lyphe";
const MODEL_LINE = "Lean context works on Opus and Fable chats only.";
const DROP_TITLE = "Removes thinking blocks from finished turns in what the model is sent.";
const BASE = { on: false, available: true, running: true, freedTokens: null as number | null, dropThinking: false };

type Button = { attrs: string; text: string; title: string | null };
const noop = () => undefined;

runCase(async () => {
  let Chip: any;
  try {
    await i18n.use(initReactI18next).init({ lng: "en", fallbackLng: "en", ns: ["chat"], defaultNS: "chat", resources: {}, interpolation: { escapeValue: false } });
    Chip = (await import(ROOT + "/src/modules/chat/composer/ComposerLeanChip.tsx")).default;
  } catch (error: any) {
    return cannotRun("the chip would not load: " + String(error?.message ?? error).split("\n")[0]);
  }
  const draw = (reading: object): Button[] => {
    const html = renderToStaticMarkup(React.createElement(Chip, { ...BASE, ...reading, onToggle: noop, onToggleDropThinking: noop, onRefused: noop }));
    return [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map((m) => ({
      attrs: m[1],
      text: m[2].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
      title: /title="([^"]*)"/.exec(m[1])?.[1] ?? null,
    }));
  };
  const wrong: string[] = [];
  const pressed = (b: Button) => /aria-pressed="true"/.test(b.attrs);

  const off = draw({});
  if (off.length !== 1) wrong.push("off: " + off.length + " buttons, want only the Lean chip (no Drop thinking)");
  else {
    if (pressed(off[0])) wrong.push("off: the chip is pressed");
    if (!/Lean context/.test(off[0].text) || !/\bLean\b/.test(off[0].text)) wrong.push("off: the chip does not carry both 'Lean context' and 'Lean' labels: " + off[0].text);
    if (/aria-disabled/.test(off[0].attrs)) wrong.push("off: the chip is aria-disabled");
  }

  const on = draw({ on: true, freedTokens: 48200 });
  if (on.length !== 2) wrong.push("on: " + on.length + " buttons, want the Lean chip then Drop thinking");
  else {
    if (!pressed(on[0])) wrong.push("on: the chip is not pressed");
    if (!/≈48k/.test(on[0].text)) wrong.push("on: no ≈48k after the label: " + on[0].text);
    if (on[0].title !== "About 48,200 tokens freed in this chat") wrong.push("on: title is '" + on[0].title + "'");
    if (!/Drop thinking/.test(on[1].text) || on[1].title !== DROP_TITLE || pressed(on[1])) wrong.push("on: the second chip is not an unpressed 'Drop thinking' titled as designed");
  }

  const zero = draw({ on: true, freedTokens: 0 });
  if (/≈/.test(zero[0]?.text ?? "")) wrong.push("a freed figure of zero draws a figure");

  const drop = draw({ on: true, dropThinking: true, freedTokens: 48200 });
  if (drop.length !== 2 || !pressed(drop[1])) wrong.push("drop thinking on: the second chip is not pressed");

  const refused = draw({ on: true, available: false, freedTokens: 48200, dropThinking: true });
  if (refused.length !== 1) wrong.push("refused: " + refused.length + " buttons, want one (no Drop thinking on a model that does not take Lean)");
  else {
    if (!/aria-disabled="true"/.test(refused[0].attrs)) wrong.push("refused: not aria-disabled");
    if (pressed(refused[0])) wrong.push("refused: pressed though the word is on");
    if (refused[0].title !== MODEL_LINE) wrong.push("refused: title is '" + refused[0].title + "', want the model line");
    if (/≈/.test(refused[0].text)) wrong.push("refused: a figure is drawn");
  }

  const down = draw({ on: true, running: false });
  if (down.length < 1 || !/data-tone="warn"/.test(down[0].attrs)) wrong.push("down: the chip does not wear the warn tone");
  else if (down[0].title !== "Lean context is on for this chat, but its service is not running.") wrong.push("down: title is '" + down[0].title + "', want DOWN_LINE's first sentence");

  const downOff = draw({ on: false, running: false });
  if (downOff[0] && /data-tone="warn"/.test(downOff[0].attrs)) wrong.push("a chat with Lean off wears the warn tone because the service is down");

  if (wrong.length) return broken("the Lean chip (src/modules/chat/composer/ComposerLeanChip.tsx) draws wrong: " + wrong.join("; "));
  return held("the chip draws off, on with ≈48k and its title, Drop thinking, refused (aria-disabled, model line, never pressed) and down (warn tone) as designed");
});
