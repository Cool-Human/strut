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

  await step('a plane file opens as a frame and solves', async () => {
    await open('strut-portal.std', await sample('case-3'))
    await has(report, 'Everything in this file that affects the answer was read.')
    await button('Open as a frame').click()
    // SPEC-FRAMES case 3.
    await has(region('Results'), 'Reaction at J1 (pin)', '30 kN up', '5.19 kN right', '24.23 kN·m')
    await has(region('Members'), 'M1', 'M2', 'M3')
    await shot('27-std-opened')
    await button('Import report').click()
    await has(report, 'strut-portal.std')
    assert.equal(await button('Open as a frame').count(), 0)
    await button('Close report').click()
    await has(region('Results'), '24.23 kN·m')
  })

  await step('asks once for sections named in the file, and says what differs', async () => {
    const contents = (await sample('case-3'))
      .replace('1 TO 3 PRISMATIC AX 1 IZ 0.0001', '1 3 TABLE ST MYCOLUMN\n2 TABLE ST MYBEAM')
      .replace('PERFORM', 'LOAD 2 WIND\nJOINT LOAD\n2 FX 12\nLOAD COMB 3 DEAD AND WIND\n1 1 2 1\nPERFORM')
    await open('My rack.std', contents)
    await has(region('Check these'), 'Shear deformation', 'SET SHEAR')
    assert.ok(await button('Open as a frame').isDisabled())
    // The sizes of SPEC-FRAMES case 3: A = 1 m² and I = 1e-4 m⁴.
    for (const name of ['ST MYCOLUMN', 'ST MYBEAM']) {
      await report.getByLabel(`A of ${name}`).fill('10000')
      await report.getByLabel(`I of ${name}`).fill('10000')
    }
    await shot('26-import-sections')
    await button('Open as a frame').click()
    // Cases 3 and 5 added: 30 − 8 up at J1, and 5.192 − 6 across.
    await has(region('Results'), 'DEAD AND WIND', '22 kN up', '0.81 kN left')
    const [download] = await Promise.all([page.waitForEvent('download'), button('Save').click()])
    assert.equal(download.suggestedFilename(), 'My rack.civ')
  })

  assert.deepEqual(errors, [])
} catch (error) {
  console.error('FAIL std:', error.message, errors)
  process.exitCode = 1
} finally {
  await browser.close()
  await server.close()
}
