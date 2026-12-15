// The production client's compression and caching, for `vite preview` on :5184.
//
// Build: when `CLOUDCLI_PRECOMPRESS=1` (set by scripts/prod-client-build.sh, and only there, so a
// plain `npm run build` into dist/ is unchanged), every compressible file the bundle writes gets a
// `.br` (quality 10) beside it — the preview server streams files off disk and compresses nothing.
// `CLOUDCLI_PRECOMPRESS_PREVIOUS` names the build being replaced: a file whose bytes equal that
// build's file at the same path, and whose twin there still decompresses to those bytes, takes that
// twin instead of a fresh compression, but only when that build's stamp (`<build>.brotli-twins`, beside
// the build folder so the preview never serves it) shows it made its twins with the same settings.
//
// Preview: a request whose file has a `.br` twin, from a client that takes br, is answered with the
// twin, with an ETag from its size and mtime so a revalidation is a 304. A page navigation (a route
// with no file extension) is answered with `index.html`'s twin. Everything under `/assets/` carries
// a content hash in its name, so it is cached for a year and never revalidated — whichever server
// answers it; everything else (the document, the manifest, the service worker) keeps `no-cache`, so
// a rebuild is seen on the next load. A request this does not match falls through to Vite's own
// static server and proxy — except a request under `/assets/` for a file the served build does not
// hold, which is answered 404 (`no-store`) so an aged-out chunk never reaches Vite's SPA fallback.

import fs from 'node:fs'
import path from 'node:path'
import { brotliCompressSync, brotliDecompressSync, constants } from 'node:zlib'

const MIN_BYTES = 1024
const BROTLI_QUALITY = 10
// Each build records how it made its twins. A previous build's twins are reused only when its record
// matches, so a settings change reaches every file on the next build, not only the files that changed.
// The stamp sits beside the build folder, never in it: the preview serves every file inside it.
const TWIN_STAMP_SUFFIX = '.brotli-twins'
const TWIN_STAMP = `quality ${BROTLI_QUALITY}`
const IMMUTABLE = 'public, max-age=31536000, immutable'

const TYPES = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
}

// The API and socket paths the preview proxies. This middleware runs before the proxy, so it must
// never answer one of them as a page.
const PROXIED = /^\/(?:api|ws|shell|plugin-ws)(?:\/|$)/

function acceptsBrotli(header) {
  return String(header || '')
    .split(',')
    .some((part) => {
      const [name, ...params] = part.split(';').map((s) => s.trim().toLowerCase())
      const q = params.find((p) => p.startsWith('q='))
      return (name === 'br' || name === '*') && !(q && !(Number(q.slice(2)) > 0))
    })
}

// True when `pathname` names a regular file inside `root`; a path that climbs out of it is never one.
function isFileIn(root, pathname) {
  const file = path.join(root, pathname)
  if (!file.startsWith(root + path.sep)) return false
  try {
    return fs.statSync(file).isFile()
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false
    throw error
  }
}

// The watcher rebuilds dozens of times a day and nearly every hashed asset comes out unchanged:
// compressing them all again was 64 of the build's 70 seconds. Bytes are compared, never names
// alone, so a file with no hash in its name (index.html, the manifest) is reused only when unchanged.
function writeBrotliTwins(outDir, previousDir) {
  const counts = { reused: 0, compressed: 0 }
  const reusable = previousDir !== null && readTwinStamp(previousDir) === TWIN_STAMP
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(file)
        continue
      }
      if (!TYPES[path.extname(file)]) continue
      const body = fs.readFileSync(file)
      if (body.length < MIN_BYTES) continue
      const twin = `${file}.br`
      if (reusable && copyUnchangedTwin(body, path.join(previousDir, path.relative(outDir, file)), twin)) {
        counts.reused++
        continue
      }
      fs.writeFileSync(twin, brotliCompressSync(body, {
        params: { [constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY, [constants.BROTLI_PARAM_SIZE_HINT]: body.length },
      }))
      counts.compressed++
    }
  }
  walk(outDir)
  fs.writeFileSync(outDir + TWIN_STAMP_SUFFIX, TWIN_STAMP)
  return counts
}

// The settings a build made its twins with; null for a build from before the stamp existed.
function readTwinStamp(buildDir) {
  try {
    return fs.readFileSync(buildDir + TWIN_STAMP_SUFFIX, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

// True when the previous build holds this exact file and a twin that decompresses to it, now written
// to `twin`. A fresh file, not a hard link: the twin gets this build's mtime, as a fresh compression
// would, so the two-day carry-forward and the ETag behave exactly as before.
function copyUnchangedTwin(body, previousFile, twin) {
  let previousTwin
  try {
    if (fs.statSync(previousFile).size !== body.length) return false
    if (!body.equals(fs.readFileSync(previousFile))) return false
    previousTwin = fs.readFileSync(`${previousFile}.br`)
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false
    throw error
  }
  if (!decompressesTo(previousTwin, body)) return false
  fs.writeFileSync(twin, previousTwin)
  return true
}

// A twin damaged on disk is compressed again rather than carried forward. The only call here is the
// decompression of an in-memory buffer, so any error it raises means the twin is not a valid stream.
function decompressesTo(twin, body) {
  try {
    return brotliDecompressSync(twin).equals(body)
  } catch {
    return false
  }
}

export default function precompressedAssets() {
  let outDir = 'dist'

  return {
    name: 'precompressed-assets',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir)
    },
    writeBundle() {
      if (process.env.CLOUDCLI_PRECOMPRESS !== '1') return
      const previous = process.env.CLOUDCLI_PRECOMPRESS_PREVIOUS
      const counts = writeBrotliTwins(outDir, previous ? path.resolve(previous) : null)
      console.log(`brotli twins: ${counts.reused} reused from the previous build, ${counts.compressed} compressed`)
    },
    configurePreviewServer(server) {
      const root = path.resolve(server.config.root, server.config.build.outDir)
      server.middlewares.use((req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next()
        let pathname
        try {
          pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname)
        } catch {
          return next()
        }
        if (PROXIED.test(pathname)) return next()

        // A hashed name the served build does not hold is an aged-out chunk a stale tab still asks for.
        // Handed on, Vite's SPA fallback would answer it with the app's page and a 200: a module import
        // fails on that as a MIME error with no way to say "reload", and a cache keeps it as a success.
        if (pathname.startsWith('/assets/') && !isFileIn(root, pathname)) {
          res.statusCode = 404
          res.setHeader('Cache-Control', 'no-store')
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          return res.end(req.method === 'HEAD' ? undefined : 'Not found')
        }

        // Hashed names never change content: a year's cache, whichever server ends up answering.
        if (pathname.startsWith('/assets/')) {
          const writeHead = res.writeHead
          res.writeHead = function (status, ...rest) {
            if (status === 200 || status === 304) {
              res.removeHeader('Cache-Control')
              const headers = rest.find((arg) => arg && typeof arg === 'object')
              if (headers) {
                for (const key of Object.keys(headers)) if (key.toLowerCase() === 'cache-control') delete headers[key]
              }
              res.setHeader('Cache-Control', IMMUTABLE)
            }
            return writeHead.call(res, status, ...rest)
          }
        }

        // A navigation to a client route is the entry document.
        const isPage = !path.extname(pathname) && String(req.headers.accept || '').includes('text/html')
        const target = isPage ? '/index.html' : pathname
        const type = TYPES[path.extname(target)]
        if (!type || !acceptsBrotli(req.headers['accept-encoding'])) return next()
        const file = path.join(root, target)
        if (!file.startsWith(root + path.sep)) return next()
        let stat
        try {
          stat = fs.statSync(`${file}.br`)
        } catch {
          return next()
        }
        const etag = `W/"br-${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`
        res.setHeader('Vary', 'Accept-Encoding')
        res.setHeader('ETag', etag)
        res.setHeader('Cache-Control', target.startsWith('/assets/') ? IMMUTABLE : 'no-cache')
        if (req.headers['if-none-match'] === etag) {
          res.statusCode = 304
          return res.end()
        }
        res.statusCode = 200
        res.setHeader('Content-Type', type)
        res.setHeader('Content-Encoding', 'br')
        res.setHeader('Content-Length', stat.size)
        if (req.method === 'HEAD') return res.end()
        const stream = fs.createReadStream(`${file}.br`)
        // The twin can vanish between the stat and the open (a retention pass removing an old build).
        stream.on('error', () => {
          if (res.headersSent) return res.destroy()
          for (const name of ['Content-Encoding', 'Content-Length', 'Content-Type', 'ETag']) res.removeHeader(name)
          next()
        })
        stream.pipe(res)
      })
    },
  }
}
