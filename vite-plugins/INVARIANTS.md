<!-- docstore export; edit rows with docstore write, never this file -->

## INV-12011 — The client's stylesheet chain — Tailwind 4.3.5 through @tailwindcss/vite and Lightning CSS: styleChain.js, the three theme files under src/tailwind, index.css's order without layers, the pinned defaults

## The client's stylesheet chain (Tailwind 4.3.5)

**styleChain.js** — `vite-plugins/styleChain.js` exports `styleChain()`, returning `{ plugins, css: { transformer: 'lightningcss' } }`, where `plugins` is `tailwindcss()` with its serve-time transform (`@tailwindcss/vite:generate:serve`) wrapped so Tailwind sees the module id without its `t` and `direct` parameters: the plugin keeps one compiler (~10 MB) per id it is handed and frees none, so the wrapper keeps one compiler per file. What is served is unchanged, and `?direct` and `?t=N` serve the same bytes as before; the build plugin is not wrapped (`tailwindcss` from `@tailwindcss/vite`). Measured 2026-11-28 on the dev client, 25 s after a restart: 495 MB growth before the wrapper, 104 MB after; a new `?t=N` costs ~1.2-2 MB (Vite's module graph keeps each `t` shorter than 13 digits as a module; Vite strips only 13-digit `t`), a repeated or 13-digit `t` ~0. The sender of the small `t` counters is unidentified (ticket 621). It is the one statement of the chain. Two readers: `vite.config.js` (`plugins: [...chain.plugins, react(), …]`, `css: chain.css`) and `cases/lib/stylesheet_build.mjs`'s scratch config, so a case builds a sheet the way the client does. It holds the chain and nothing else, because `vite.config.js` never imports a file builders save (INV-11833). The chain has no PostCSS step and no config file of its own; `postcss` and `autoprefixer` are not dependencies. Packages pinned exactly: tailwindcss 4.3.5, @tailwindcss/vite 4.3.5, @tailwindcss/typography 0.5.20, eslint-plugin-tailwindcss 4.4.0 (`.oxlintrc.json` settings `tailwindcss.cssConfigPath: ./src/index.css`).

**A save of styleChain.js before its package is installed** makes Vite's restart fail (`failed to load config … server restart failed`), and the dev client keeps serving the old chain. A save of vite.config.js after the install hit the same failure once on 2026-11-28; `sudo systemctl restart cloudcli-client-dev.service` brought it up on the new chain.

**The three theme files** (`src/tailwind/`, imported by index.css):
- `names.css` — the Tailwind names over Verve's tokens. `@custom-variant dark (&:is(.dark *))`, `@custom-variant hover (&:hover)` (no `(hover: hover)` media), and `finger` (`(pointer: coarse), (max-width: 767.98px)`) declared last. A plain `@theme` holds the literal values: px breakpoints (`--breakpoint-*: initial`, then 640/768/1024/1280/1536px), the fonts, `--text-md-*`, the durations `quick`/`move`, `--spacing-safe-area-inset-bottom`, and the pinned ring (`--default-ring-width: 3px`, `--default-ring-color` blue-500 at 50%). `@theme inline reference` holds every name that reads a token: the 28 colours (`--color-primary: var(--accent)` …), the radius ladder, the five shadows, the three easings, `--spacing-mobile-nav` and `--text-chat-tool`. Their utilities write `var(--token)` where they are used, and Tailwind declares no `--shadow-rest`, `--ease-spring` or `--color-*` of its own for them.
- `stock.css` — `--color-*: initial`, black, white and the 22 retuned stock families (244 `--color-` lines), written out by a script from Astrolabe's retuned stock palettes.
- `motion.css` — one `@theme` with every `--animate-*` and the keyframes it runs. A keyframe that moves an element also wearing a translate/scale/rotate utility animates that property, never `transform`: `dialog-content-show` (`translate: -50% -48%; scale: .96` → `-50% -50%; 1`) and `roadmap-bloom` (`scale`, against TreeRing's `motion-safe:scale-110`).

**index.css's order, and why it has no layers.** The order is `tailwindcss/theme.css` and `tailwindcss/preflight.css` imported without `layer()`, the three theme files, `@plugin "@tailwindcss/typography"`, `@source "../index.html"` and `@source "./**/*.{js,ts,jsx,tsx}"`. Then the base rules, the component rules, `@tailwind utilities source(none);`, and everything else in the file's order. No `@layer` block and no `@config` remain. An unlayered rule beats every layered one, and the kit's ~20 stylesheets are plain rules: under layers no utility could override a kit rule. Without layers, kit rules and utilities still settle by specificity and order, as they did under Tailwind 3. A class of index.css becomes an `@utility` only when a screen spells it behind a variant (none did at the switch). `source(none)` with the two `@source` lines scans exactly what the old `content` named, relative to index.css. Module sheets that `@apply` open with `@reference` to index.css (markdownCards.css, shapeMotion.css).

**The pinned defaults** (Tailwind 3's, where its successor's preflight changed what a screen shows). At the head of index.css's base section: `input::placeholder, textarea::placeholder { color: var(--color-gray-400) }`, `button, [role="button"] { cursor: pointer }` with `:disabled { cursor: default }`, and `::before, ::after { border-color: var(--color-gray-200) }`. Elements keep their border colour from index.css's `* { @apply border-border }`. In names.css: the 3px ring in blue-500/50.

**Measured before the switch** (2026-11-28, no build in flight, Tailwind 3.4 + PostCSS):
- (a) `/usr/bin/time -v node_modules/.bin/vite build --outDir "$(mktemp -d)" --emptyOutDir --logLevel error`: 0:06.15 / 1,632,344 KB; 0:05.77 / 1,636,856 KB.
- (b) `NODE_ENV=production /usr/bin/time -v scripts/prod-client-build.sh --wait-lock --force`: 1:11.13 / 1,670,932 KB; 1:10.28 / 1,685,916 KB.
(Elapsed wall clock / maximum resident set size.) The after figures are the next phase's.

**Measured, before (Tailwind 3 through PostCSS) and after (Tailwind 4.3.5 through @tailwindcss/vite and Lightning CSS), 2026-11-28, no build in flight, each read run twice:**

| read | before | after |
|---|---|---|
| (a) `/usr/bin/time -v node_modules/.bin/vite build --outDir "$(mktemp -d)" --emptyOutDir --logLevel error`: wall | 0:06.15, 0:05.77 | 0:08.69, 0:06.91 |
| (a) the same: max RSS | 1,632,344 KB, 1,636,856 KB | 1,310,856 KB, 1,285,156 KB |
| (b) `NODE_ENV=production /usr/bin/time -v scripts/prod-client-build.sh --wait-lock --force`: wall | 1:11.13, 1:10.28 | 1:15.43, 1:21.20 |
| (b) the same: max RSS | 1,670,932 KB, 1,685,916 KB | 1,470,360 KB, 1,448,484 KB |

Peak memory fell by about a fifth on both reads, and wall time stayed level. A first (b) run after the switch (2:57.90, 1,411,216 KB) ran while other builds and case runs were on the box and is not counted; the (b) after pair is the second and a third run. Most of (b) is the brotli pass, which the switch did not touch.

governs: /home/lyphe/.claude/claudecodeui_lyphe/src/index.css, /home/lyphe/.claude/claudecodeui_lyphe/src/tailwind/motion.css, /home/lyphe/.claude/claudecodeui_lyphe/src/tailwind/names.css, /home/lyphe/.claude/claudecodeui_lyphe/src/tailwind/stock.css, /home/lyphe/.claude/claudecodeui_lyphe/vite-plugins/styleChain.js
