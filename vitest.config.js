import fs from 'node:fs'
import { createRequire } from 'node:module'
import { playwright } from '@vitest/browser-playwright'
import { msw } from 'msw/vite'
import { defineConfig } from 'vitest/config'

// none | msw | msw-bypass
const variant = process.env.VARIANT ?? 'msw'

// Counts the requests for the shared module graph that reach the Vite server,
// attributed to the test file that was requested last (files run sequentially).
function measure() {
  const perFile = []
  const secFetchDest = {}
  const status = {}
  let cacheable = 0
  return {
    name: 'measure',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const pathname = new URL(req.url, 'http://localhost').pathname
        if (/\/tests\/\w+\.test\.js$/.test(pathname)) perFile.push(0)
        if (pathname.includes('/src/graph/')) {
          perFile[perFile.length - 1]++
          const dest = req.headers['sec-fetch-dest'] ?? '(none)'
          secFetchDest[dest] = (secFetchDest[dest] ?? 0) + 1
          res.on('finish', () => {
            status[res.statusCode] = (status[res.statusCode] ?? 0) + 1
            if (res.getHeader('cache-control') === 'private,max-age=31536000') cacheable++
          })
        }
        next()
      })
    },
    closeBundle() {
      if (!perFile.length) return
      const total = perFile.reduce((a, b) => a + b, 0)
      fs.mkdirSync('results', { recursive: true })
      fs.writeFileSync(
        `results/${variant}.json`,
        JSON.stringify({ variant, perFile, total, secFetchDest, status, cacheable }),
      )
    },
  }
}

// The workaround: same worker as `msw/vite` serves, with a fetch listener registered first
// that keeps same-origin script requests away from MSW's `event.respondWith()`.
function scriptBypassWorker() {
  const stock = createRequire(import.meta.url).resolve('msw/mockServiceWorker.js')
  const bypass = `addEventListener('fetch', (event) => {
  if (
    event.request.destination === 'script' &&
    new URL(event.request.url).origin === location.origin
  ) {
    event.stopImmediatePropagation()
  }
})
`
  return {
    name: 'script-bypass-worker',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (new URL(req.url, 'http://localhost').pathname !== '/mockServiceWorker.js') return next()
        res.writeHead(200, {
          'cache-control': 'no-cache',
          'content-type': 'application/javascript; charset=utf-8',
        })
        res.end(bypass + fs.readFileSync(stock, 'utf8'))
      })
    },
  }
}

export default defineConfig({
  plugins: [
    measure(),
    variant === 'msw-bypass' && scriptBypassWorker(),
    variant !== 'none' && msw(),
  ],
  define: { __VARIANT__: JSON.stringify(variant) },
  test: {
    include: ['tests/*.test.js'],
    setupFiles: variant === 'none' ? [] : ['./tests/setup.js'],
    fileParallelism: false,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: 'chromium' }],
    },
  },
})
