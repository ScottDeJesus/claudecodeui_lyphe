// THE STYLESHEET CHAIN: how every stylesheet of the client is built. Read by vite.config.js and by the stylesheet cases'
// scratch build (cases/lib/stylesheet_build.mjs), so the two never state it twice. vite.config.js never imports a file
// builders save (INV-11833): Vite restarts the dev server on every save of a file the config imports, so this file holds
// the chain and nothing else, and changes only when the chain does.
//
// Tailwind 4 through its Vite plugin, which reads src/index.css (its theme under src/tailwind/), then Lightning CSS for what
// Vite itself does to every stylesheet (imports, nesting, prefixes, minifying). No PostCSS step is left.
import fs from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'

// The plugin's serve-time transform keeps one compiler (~10 MB) per module id it is handed, query string included, and frees
// none: every `?t=<n>` cache-buster and the `?direct` twin of a stylesheet would cost a compiler of its own for the life of
// the dev server (34 of them, 345 MB, after 2.9 hours). Handed the id without those two parameters it keeps one compiler
// per file. The CSS it returns does not depend on them (it reads the file the path names), so what is served is unchanged.
// The build plugin is left as it is: a build sees each stylesheet once.
const SERVE_PLUGIN_NAME = '@tailwindcss/vite:generate:serve'
const CACHE_BUSTING_PARAMS = new Set(['t', 'direct'])

// The plugin's serve-time transform watches only the files its scan found when it built a sheet, and Vite rebuilds a sheet
// only when a file it watches changes. A file created after that build is watched by no one, so its classes stayed out of
// the served sheet (and out of the watch list) until index.css itself was saved. This entry's `@source` globs decide which
// new or unwatched files mark it stale; a `@source not` line is not read, as no such line exists.
const TAILWIND_ENTRY = 'src/index.css'
const SOURCE_DIRECTIVE = /^\s*@source\s+"([^"]+)"\s*;/

export function styleChain() {
  const plugins = tailwindcss()
  if (!plugins.some((plugin) => plugin.name === SERVE_PLUGIN_NAME)) {
    throw new Error(`@tailwindcss/vite no longer has a plugin named ${SERVE_PLUGIN_NAME}: styleChain.js can not key its compilers by file`)
  }
  return {
    plugins: [...plugins.map(keyServeCompilersByFile), rebuildEntryOnUnwatchedSources()],
    css: { transformer: 'lightningcss' },
  }
}

function keyServeCompilersByFile(plugin) {
  if (plugin.name !== SERVE_PLUGIN_NAME) return plugin
  const handler = plugin.transform?.handler
  if (typeof handler !== 'function') {
    throw new Error(`${SERVE_PLUGIN_NAME} no longer has a transform.handler: styleChain.js can not key its compilers by file`)
  }
  return {
    ...plugin,
    transform: {
      ...plugin.transform,
      handler(code, id, options) {
        return handler.call(this, code, withoutCacheBusting(id), options)
      },
    },
  }
}

// Drops the cache-busting parameters and keeps every other one verbatim, in order (`?inline`, `&lang.css`, `&index=0.css`).
function withoutCacheBusting(id) {
  const queryStart = id.indexOf('?')
  if (queryStart === -1) return id
  const kept = id
    .slice(queryStart + 1)
    .split('&')
    .filter((param) => !CACHE_BUSTING_PARAMS.has(param.split('=', 1)[0]))
  return kept.length === 0 ? id.slice(0, queryStart) : `${id.slice(0, queryStart)}?${kept.join('&')}`
}

// Dev server only: reacts to the watcher's own create/update event for one file, never on a clock.
function rebuildEntryOnUnwatchedSources() {
  let entryFile = ''
  let sourceGlobs = []
  return {
    name: 'style-chain:rebuild-entry-on-unwatched-sources',
    apply: 'serve',
    configResolved(config) {
      entryFile = path.join(config.root, TAILWIND_ENTRY)
      sourceGlobs = readSourceGlobs(entryFile)
    },
    hotUpdate({ type, file, modules }) {
      if (file === entryFile) {
        sourceGlobs = readSourceGlobs(entryFile)
        return
      }
      if (type === 'delete') return
      if (!sourceGlobs.some((glob) => path.matchesGlob(file, glob))) return
      const entryModules = this.environment.moduleGraph.getModulesByFile(entryFile)
      if (!entryModules || entryModules.size === 0) return
      if (isWatchedByEntry(modules, entryFile)) return
      return [...modules, ...entryModules]
    },
  }
}

// A file the sheet watches is a module the sheet imports, and Vite already rebuilds the sheet when it changes.
function isWatchedByEntry(modules, entryFile) {
  return modules.some((mod) => [...mod.importers].some((importer) => importer.file === entryFile))
}

// The entry's `@source` paths, absolute: Tailwind reads each relative to the stylesheet that names it.
function readSourceGlobs(entryFile) {
  const entryDir = path.dirname(entryFile)
  return fs
    .readFileSync(entryFile, 'utf8')
    .split('\n')
    .map((line) => SOURCE_DIRECTIVE.exec(line)?.[1])
    .filter((source) => source !== undefined)
    .map((source) => path.resolve(entryDir, source))
}
