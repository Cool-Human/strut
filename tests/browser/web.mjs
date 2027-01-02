// Runs the built app from a folder of a plain web server, as GitHub Pages
// serves it. Run by hand, as app.mjs explains.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
const DIST = fileURLToPath(new URL('../../dist/', import.meta.url))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' }
const SITE = 'http://localhost:4184/strut/'

const missing = []
const server = createServer(async (request, response) => {
  const path = new URL(request.url, SITE).pathname
  const file = path === '/strut/' ? 'index.html' : path.replace('/strut/', '')
  try {
    if (!path.startsWith('/strut/')) throw new Error('outside the site')
    const contents = await readFile(join(DIST, normalize(file)))
    response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(contents)
  } catch {
    missing.push(path)
    response.writeHead(404).end()
  }
}).listen(4184)

const browser = await chromium.launch()
const page = await browser.newPage()
page.setDefaultTimeout(10000)
const errors = []
const outside = []
page.on('pageerror', (error) => errors.push(error.message))
page.on('request', (request) => {
  if (!request.url().startsWith(SITE) && !/^(blob|data):/.test(request.url())) outside.push(request.url())
})

try {
  for (const visit of ['first visit', 'after reloading']) {
    if (visit === 'first visit') await page.goto(SITE)
    else await page.reload()
    await page.getByRole('region', { name: 'Results' }).filter({ hasText: '16 kN·m' }).waitFor()
    await page.getByRole('button', { name: 'Frame', exact: true }).click()
    await page.getByRole('region', { name: 'Results' }).filter({ hasText: '5.19 kN right' }).waitFor()
    await page.getByText('Do not use it to certify construction').waitFor()
    console.log(`ok   web: solves from a folder of a web server, ${visit}`)
  }
  assert.deepEqual({ missing, outside, errors }, { missing: [], outside: [], errors: [] })
  console.log('ok   web: every file is found, and nothing is fetched from elsewhere')
} catch (error) {
  console.error('FAIL web:', error.message, { missing, outside, errors })
  process.exitCode = 1
} finally {
  await browser.close()
  server.close()
}
