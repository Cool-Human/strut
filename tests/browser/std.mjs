// Opens .std files in the built app. Run by hand, as app.mjs explains.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'

const { chromium } = createRequire(import.meta.url)('playwright')
const SHOTS = fileURLToPath(new URL('../../docs/screenshots/', import.meta.url))
await mkdir(SHOTS, { recursive: true })
const sample = (name) => readFile(new URL(`../std/${name}.std`, import.meta.url), 'utf8')

const server = await preview({ preview: { port: 4183, strictPort: true }, logLevel: 'silent' })
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 })
page.setDefaultTimeout(10000)
const errors = []
page.on('pageerror', (error) => errors.push(error.message))

const button = (name) => page.getByRole('button', { name, exact: true })
const region = (name) => page.getByRole('region', { name, exact: true })
const report = page.getByRole('main', { name: 'Import report' })
const shot = (name) => page.screenshot({ path: join(SHOTS, `${name}.png`) })
/** Waits for the words, because reading and solving take a moment. */
const has = async (place, ...words) => {
  for (const word of words) await place.filter({ hasText: word }).first().waitFor()
}

async function open(name, contents) {
  const path = join(tmpdir(), name)
  await writeFile(path, contents)
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button('Open').click()])
  await chooser.setFiles(path)
}
async function step(name, run) {
  await run()
  console.log(`ok   std: ${name}`)
}

try {
  await page.goto('http://localhost:4183/')

  await step('a file with unsupported commands names them, and leaves the work alone', async () => {
    const whole = await sample('case-4')
    const contents = whole.replace('SUPPORTS\n', 'MEMBER OFFSETS\n1 START 100 0 0\nMEMBER WOBBLE\n1 2\nSUPPORTS\n')
    const line = (text) => `Line ${contents.split('\n').indexOf(text) + 1}`
    await open('strut-offsets.std', contents)
    await has(report, 'strut-offsets.std', 'Not solved. 2 things in this file could change the answer.')
    const rows = region('Not supported').getByRole('row')
    assert.equal(await rows.count(), 2)
    await has(rows.nth(0), 'MEMBER OFFSET', line('MEMBER OFFSETS'))
    await has(rows.nth(1), 'MEMBER WOBBLE', line('MEMBER WOBBLE'))
    assert.ok(await button('Save').isDisabled())
    await shot('25-import-report')
    // Keys must not reach the beam behind the report.
    await page.keyboard.press('Control+z')
    await page.keyboard.press('Delete')
    await button('Close report').click()
    await has(region('On your beam'), '12 kN at 2 m')
    await has(region('Results'), '16 kN·m')
  })

  await step('a 3D file is read and reported, not solved', async () => {
    await open('strut-space.std', (await sample('case-3')).replace('PLANE', 'SPACE'))
    await has(report, 'cannot be solved until version 0.4', 'SPACE file with 4 joints, 3 members')
  })

  await step('files that are not .std files inside are refused with a reason', async () => {
    for (const [contents, reason] of [
      ['', 'The file is empty.'],
      ['{"version": 3}', 'does not start with STAAD PLANE'],
      ['\u0000\u0001\u0002 binary \uFFFF', 'does not start with STAAD PLANE'],
      [`STAAD PLANE <img src=x onerror=alert(1)>\n${'W'.repeat(3000)} 1`, 'The app does not know this'],
    ]) {
      await open('strut-broken.std', contents)
      await has(report, 'Not solved', reason)
    }
    assert.equal(await page.locator('main img').count(), 0)
    // A long word wraps instead of widening the page.
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= 1280)
  })

  assert.deepEqual(errors, [])
} catch (error) {
  console.error('FAIL std:', error.message, errors)
  process.exitCode = 1
} finally {
  await browser.close()
  await server.close()
}
