// THE STYLESHEET CHAIN: how every stylesheet of the client is built. Read by vite.config.js and by the stylesheet cases'
// scratch build (cases/lib/stylesheet_build.mjs), so the two never state it twice. vite.config.js never imports a file
// builders save (INV-11833): Vite restarts the dev server on every save of a file the config imports, so this file holds
// the chain and nothing else, and changes only when the chain does.
//
// Tailwind 4 through its Vite plugin, which reads src/index.css (its theme under src/tailwind/), then Lightning CSS for what
// Vite itself does to every stylesheet (imports, nesting, prefixes, minifying). No PostCSS step is left.
import tailwindcss from '@tailwindcss/vite'

// The plugin's serve-time transform keeps one compiler (~10 MB) per module id it is handed, query string included, and frees
// none: every `?t=<n>` cache-buster and the `?direct` twin of a stylesheet would cost a compiler of its own for the life of
// the dev server (34 of them, 345 MB, after 2.9 hours). Handed the id without those two parameters it keeps one compiler
// per file. The CSS it returns does not depend on them (it reads the file the path names), so what is served is unchanged.
// The build plugin is left as it is: a build sees each stylesheet once.
const SERVE_PLUGIN_NAME = '@tailwindcss/vite:generate:serve'
const CACHE_BUSTING_PARAMS = new Set(['t', 'direct'])

export function styleChain() {
  const plugins = tailwindcss()
  if (!plugins.some((plugin) => plugin.name === SERVE_PLUGIN_NAME)) {
    throw new Error(`@tailwindcss/vite no longer has a plugin named ${SERVE_PLUGIN_NAME}: styleChain.js can not key its compilers by file`)
  }
  return { plugins: plugins.map(keyServeCompilersByFile), css: { transformer: 'lightningcss' } }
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
