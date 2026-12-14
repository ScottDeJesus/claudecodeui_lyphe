// serviceWorkerBuildId — stamps the build's id into the built sw.js, over public/sw.js's '__BUILD_ID__' placeholder.
//
// public/sw.js names its asset cache after that id and its activate deletes every other cache. Without a new id per
// build the worker's bytes never changed, the browser never installed a new one, and one cache collected the hashed
// chunks of every build a browser ever opened (card "Service worker caches every build's hashed assets").
//
// The id is a hash of the bundle's file names, which carry content hashes: a build whose output is the same keeps the
// same id, so an unchanged rebuild does not reinstall the worker or empty a browser's cache.
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

const PLACEHOLDER = '__BUILD_ID__'
const WORKER_FILE = 'sw.js'
const BUILD_ID_LENGTH = 16

export default function serviceWorkerBuildId() {
  return {
    name: 'cloudcli:service-worker-build-id',
    apply: 'build',
    // Before any other writeBundle (precompressedAssets writes Brotli twins), so a twin is made of the stamped file.
    writeBundle: {
      order: 'pre',
      sequential: true,
      async handler(options, bundle) {
        if (!options.dir) throw new Error('serviceWorkerBuildId: the build has no output directory to find sw.js in')
        await stampWorker(path.join(options.dir, WORKER_FILE), buildIdOf(bundle))
      }
    }
  }
}

async function stampWorker(workerPath, buildId) {
  const source = await fs.readFile(workerPath, 'utf8')
  if (!source.includes(PLACEHOLDER)) {
    throw new Error(`serviceWorkerBuildId: ${workerPath} carries no ${PLACEHOLDER} placeholder; its caches would never be pruned`)
  }
  await fs.writeFile(workerPath, source.replaceAll(PLACEHOLDER, buildId))
}

function buildIdOf(bundle) {
  const fileNames = Object.keys(bundle).sort()
  return createHash('sha256').update(fileNames.join('\n')).digest('hex').slice(0, BUILD_ID_LENGTH)
}