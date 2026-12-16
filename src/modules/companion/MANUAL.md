<!-- docstore export; edit rows with docstore write, never this file -->

## MAN-757 — Solder — the fifth material: its word, tokens, board and the square marks a sheet draws

Solder is the fifth material of Astrolabe's one instrument, worn by a chat on a model served from this box (the Qwen4 (Local) row). It is a word, a set of tokens, a board drawn in the instrument, and a handful of square marks on sheets that already drew round ones. No component is added for it.

## Where each part lives
- The word: `CompanionMaterial` (`src/shared/types.ts`) and `modelMaterialOf` with `LOCAL_MODEL_NAMES` (`src/shared/modelLabels.ts`): a name carrying a word of that list answers 'solder' first. A later local model is one more word in that list, and nowhere else.
- The tokens: `--solder`, `--solder-tint`, `--solder-ground`, `--solder-signal-a|b|loop|halo` and `--chart-solder`, in each theme of `src/shared/ui/verve/tokens.css`, beside plasma's lines.
- The board: `src/modules/companion/utils/solderMaterial.ts` (shader pieces, `solderLed`, `advanceSolderRun`, `drawSolderFlat`); `astrolabeInstrument.ts` takes only the splice lines (a fifth weight `uW5`, `uSq`, `uLed`, `uRun`) and draws `drawSolderFlat` as the no-WebGL stand-in for solder only.
  - `drawSolderFlat` floors (constants in `solderMaterial.ts`): legs and first-pin dot only from radius 30 px (`FINE_DETAIL_MIN_RADIUS`); copper width 1.5 px; a bead's drawn radius 1.3 px (`BEAD_MIN_RADIUS`, applied after the size factor); LED radius 1.7 px. Reduced motion: `uRun` is -1, `solderLed` with `calm` returns `lerp(0.6, 0.92, listen)`.
- The marks a sheet draws (square wherever the mark is the material's own dot or ring):
  - `reading.css`: `[data-reply-mark='solder']` is a 14 px ring with corners of 3px and a point of `var(--solder)`. A subagent's still mark is this same rule; its running mark is the instrument's 36 px board.
  - `chatLine.css`: the core's ink (`--core-ink`), the helper's ink (`--helper-ink`), the helper pad with corners of 2px, and the pad's point while `data-core-helper` is running or held.
  - `ChatStage.tsx`: the station's reply mark is a span of its own, so `SOLDER_MARK_STYLE` says the same corners and point in a style, over `MARK_INK`'s solder ink.
  - `readings.css`, charts: `:is(.vv-daychart, .vv-mixbar, .vv-dumbbell) [data-material='solder'] { --vv-mark: var(--chart-solder); }` inks a part or key; `.vv-mixbar__dot[data-material='solder'], .vv-dumbbell__dot-key[data-material='solder']` have corners of 1px. `MATERIAL_ORDER` in `codeModeFigures.ts` ends in solder.
  - `hoopPainter.ts`, `HoopList.tsx`, `SessionTile.tsx`, `BoardChatRow.tsx`: a helper's bead or dot is a square for solder (1.8 times the round bead's radius on the hoop; 3 px in the list; 3.8 px in the sidebar tile; corners of 1px in the board's row).

## Landmines
- A solder rule is a rule on a mark a sheet already draws: never a second element. A mark drawn with the kit's loop keeps the loop.
- The kit's printed manual (`src/shared/ui/verve/MANUAL.md`) is another store's export, and no package of this store sits at that folder; this row is the box's own record of what Solder adds to its sheets. Do not hand-edit that file.
- `design-system/` is not edited; the app carries Astrolabe's values by value in `tokens.css`.

governs: /home/lyphe/.claude/claudecodeui_lyphe/src/modules/chat/composer/chatLine.css, /home/lyphe/.claude/claudecodeui_lyphe/src/modules/chat/transcript/reading.css, /home/lyphe/.claude/claudecodeui_lyphe/src/modules/companion/utils/solderMaterial.ts, /home/lyphe/.claude/claudecodeui_lyphe/src/modules/station/ChatStage.tsx, /home/lyphe/.claude/claudecodeui_lyphe/src/shared/modelLabels.ts, /home/lyphe/.claude/claudecodeui_lyphe/src/shared/ui/hoopPainter.ts, /home/lyphe/.claude/claudecodeui_lyphe/src/shared/ui/verve/readings.css, /home/lyphe/.claude/claudecodeui_lyphe/src/shared/ui/verve/tokens.css
