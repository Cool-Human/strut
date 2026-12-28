// Drives the built app in a headless browser, the way a student would use it.
//
//   npm run build && npm run test:browser
//
// Needs Playwright, which is not a project dependency:
//   npm install --no-save playwright && npx playwright install chromium
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preview } from 'vite'

const { chromium } = createRequire(import.meta.url)('playwright')
const SHOTS = new URL('../../docs/screenshots/', import.meta.url).pathname

const server = await preview({ preview: { port: 4179, strictPort: true } })
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 })
const page = await context.newPage()

const errors = []
const outside = []
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
page.on('request', (request) => {
  if (!/^(http:\/\/localhost:4179|blob:|data:)/.test(request.url())) outside.push(request.url())
})

const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
const tools = page.locator('.add')
const results = page.getByRole('region', { name: 'Results' })
const items = page.getByRole('region', { name: 'On your beam' })
const status = page.getByRole('status')
const canvas = page.locator('canvas')
const shot = (name) => page.screenshot({ path: join(SHOTS, `${name}.png`) })

/** Page position of a place on the beam. Matches the canvas margins. */
async function at(x, length, fromBeam) {
  const box = await canvas.boundingBox()
  return {
    x: box.x + 64 + ((box.width - 128) * x) / length,
    y: box.y + box.height * 0.36 * 0.64 + fromBeam,
  }
}
async function drag(length, from, to, fromBeam) {
  const start = await at(from, length, fromBeam)
  const end = await at(to, length, fromBeam)
  const before = await results.innerText()
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move((start.x + end.x) / 2, end.y, { steps: 5 })
  // The solver answers from its own thread, so give it a moment.
  let midway = before
  for (let tries = 0; midway === before && tries < 40; tries++) {
    await page.waitForTimeout(25)
    midway = await results.innerText()
  }
  await page.mouse.move(end.x, end.y, { steps: 5 })
  await page.mouse.up()
  return midway
}
const has = async (region, ...words) => {
  const read = async () => (await region.innerText()).replace(/\s+/g, ' ')
  let found = await read()
  // The solver answers from its own thread, so give it a moment.
  for (let tries = 0; !words.every((word) => found.includes(word)) && tries < 40; tries++) {
    await page.waitForTimeout(25)
    found = await read()
  }
  for (const word of words) assert.ok(found.includes(word), `expected "${word}" in "${found}"`)
}

async function step(name, run) {
  await run()
  console.log(`ok   ${name}`)
}

try {
  await page.goto('http://localhost:4179/')

  await step('opens on a solved example, with the educational notice', async () => {
    await has(results, 'A: pin at 0 m 8 kN up', 'B: roller at 6 m 4 kN up', '16 kN·m')
    await has(page.locator('footer'), 'educational tool', 'Do not use it to certify construction')
    await shot('1-opening-screen')
  })

  await step('builds a beam from scratch, saying what is missing on the way', async () => {
    await button('New beam').click()
    await has(status, 'no supports')
    assert.equal(await results.count(), 0)
    await button('Roller', tools).click()
    await has(status, 'only one roller')
    assert.equal(await results.count(), 0, 'no numbers for an unstable beam')
    await shot('2-unstable')
    await button('Pin', tools).click()
    await button('Point load', tools).click()
    await items.getByLabel('Size').fill('12')
    // SPEC case 1: L=6, P=12 at midspan.
    await has(results, '6 kN up', '18 kN·m at 3 m')
    assert.equal(await status.innerText(), '')
    await shot('3-built-from-scratch')
  })

  await step('drags a load, updating live, and undoes the drag in one go', async () => {
    const midway = await drag(6, 3, 2, -25)
    assert.ok(!midway.includes('18 kN·m'), 'results change during the drag')
    // SPEC case 3: P=12 at x=2.
    await has(items, '12 kN at 2 m')
    await has(results, '8 kN up', '4 kN up', '16 kN·m at 2 m')
    await button('Undo').click()
    await has(items, '12 kN at 3 m')
    await button('Redo').click()
    await has(items, '12 kN at 2 m')
    await page.locator('h1').click()
    await page.keyboard.press('Control+z')
    await has(items, '12 kN at 3 m')
    await page.keyboard.press('Control+Shift+z')
    await has(items, '12 kN at 2 m')
  })

  await step('drags a support', async () => {
    // Load at 2; supports at 0 and 4: R = 6 each, M = 12.
    await drag(6, 6, 4, 12)
    await has(items, 'at 4 m')
    await has(results, '6 kN up', '12 kN·m at 2 m')
    await button('Undo').click()
  })

  await step('shows values on hover', async () => {
    const place = await at(2, 6, 160)
    await page.mouse.move(place.x, place.y)
    await shot('4-hover')
  })

  await step('resizes and moves a distributed load', async () => {
    await button('Distributed load', page.locator('nav')).click()
    await drag(4, 4, 2, -15)
    await has(items, '10 kN/m, 0 to 2 m')
    await drag(4, 1, 2, -15)
    await has(items, '10 kN/m, 1 to 3 m')
    // 20 kN centred on the span: 10 each side. M = 10·2 − 10·0.5 = 15.
    await has(results, '10 kN up', '15 kN·m at 2 m')
  })

  await step('deletes the selected item with the keyboard', async () => {
    await page.keyboard.press('Delete')
    assert.ok(!(await items.innerText()).includes('Distributed load'))
    await button('Undo').click()
  })

  await step('saves a file and reopens it identically', async () => {
    await button('Two spans').click()
    await items.getByRole('button', { name: /Distributed load/ }).click()
    await items.getByLabel('Size').fill('7.25')
    await page.getByText('Advanced').click()
    await page.getByLabel('E (stiffness').fill('70')
    await page.getByLabel('E (stiffness').press('Enter')
    await page.locator('h1').click()
    const before = { items: await items.innerText(), results: await results.innerText() }

    const save = async (name) => {
      const [download] = await Promise.all([page.waitForEvent('download'), button('Save').click()])
      const path = join(tmpdir(), name)
      await download.saveAs(path)
      return { path, name: download.suggestedFilename(), contents: await readFile(path, 'utf8') }
    }
    const first = await save('strut-first.civ')
    assert.equal(first.name, 'beam.civ')
    assert.equal(JSON.parse(first.contents).version, 1)

    await button('New beam').click()
    const open = async (path) => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button('Open').click()])
      await chooser.setFiles(path)
    }
    await open(first.path)
    await results.waitFor()
    await items.getByRole('button', { name: /Distributed load/ }).click()
    assert.deepEqual({ items: await items.innerText(), results: await results.innerText() }, before)
    assert.equal((await save('strut-second.civ')).contents, first.contents)
    await shot('5-reopened-file')

    const bad = join(tmpdir(), 'strut-bad.civ')
    await writeFile(bad, 'not a beam')
    await open(bad)
    await has(page.getByRole('alert'), 'not a S.T.R.U.T. file')
    await has(items, '7.25 kN/m')
    await button('Close').click()
  })

  await step('shows the working for both kinds of beam', async () => {
    const how = page.getByRole('region', { name: 'Show me how' })
    await button('Point load', page.locator('nav')).click()
    await button('Show me how').click()
    await has(how, 'equilibrium', 'RB × 6 − 12 × 2 = 0', 'M = 8x')
    await page.waitForTimeout(800)
    await shot('6-show-me-how-equilibrium')
    await button('Propped cantilever').click()
    await has(how, 'stiffness method', 'indeterminate to degree 1', 'RA = 4 + 16 = 20 kN')
    await how.getByRole('heading', { name: 'Add the members together' }).scrollIntoViewIfNeeded()
    await shot('7-show-me-how-stiffness')
    await button('Hide working').click()
  })

  await step('typing a length digit by digit does not disturb the loads', async () => {
    await button('Point load', page.locator('nav')).click()
    const length = page.getByLabel('Beam length')
    await length.click()
    await length.fill('')
    await length.pressSequentially('12')
    await length.press('Enter')
    await has(items, '12 kN at 2 m', 'Roller at 12 m')
  })

  await step('fits a narrow screen', async () => {
    await page.setViewportSize({ width: 390, height: 844 })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
    await shot('8-narrow-screen')
  })

  await step('says why a beam on rollers only is unstable', async () => {
    await page.setViewportSize({ width: 1280, height: 820 })
    await button('New beam').click()
    await button('Roller', tools).click()
    await button('Roller', tools).click()
    await has(status, 'slide sideways', 'Change one roller to a pin')
    assert.equal(await results.count(), 0, 'no numbers for an unstable beam')
  })

  await step('warns before closing with unsaved work, and only then', async () => {
    /** Tries to close a tab. Says whether a warning came up, and cancels it. */
    const warnsOnClose = async (tab) => {
      const warning = tab.waitForEvent('dialog', { timeout: 3000 }).catch(() => null)
      const closed = tab.waitForEvent('close', { timeout: 3000 }).catch(() => null)
      await tab.close({ runBeforeUnload: true })
      const first = await Promise.race([warning, closed])
      if (tab.isClosed()) return false
      assert.equal(first.type(), 'beforeunload')
      await first.dismiss()
      return true
    }
    const newTab = async () => {
      const tab = await context.newPage()
      await tab.goto('http://localhost:4179/')
      return tab
    }
    const press = (tab, name) => tab.locator('.add').getByRole('button', { name, exact: true }).click()

    const untouched = await newTab()
    await untouched.getByRole('button', { name: 'Cantilever', exact: true }).click()
    assert.equal(await warnsOnClose(untouched), false, 'an unchanged example closes quietly')

    const tab = await newTab()
    await press(tab, 'Moment')
    assert.equal(await warnsOnClose(tab), true, 'a changed beam warns')
    const list = tab.getByRole('region', { name: 'On your beam' })
    await has(list, 'Moment 10 kN·m')
    const undo = tab.getByRole('button', { name: 'Undo', exact: true })
    await Promise.all([tab.waitForEvent('download'), tab.getByRole('button', { name: 'Save', exact: true }).click()])
    await undo.click()
    await press(tab, 'Point load')
    assert.equal(await warnsOnClose(tab), true, 'a change after saving warns')
    await undo.click()
    await tab.getByRole('button', { name: 'Redo', exact: true }).click()
    await Promise.all([tab.waitForEvent('download'), tab.getByRole('button', { name: 'Save', exact: true }).click()])
    assert.equal(await warnsOnClose(tab), false, 'a saved beam closes quietly')
  })

  assert.deepEqual(errors, [], 'no errors in the browser console')
  assert.deepEqual(outside, [], 'no network calls')
  console.log('ok   no browser errors, no network calls')
} catch (error) {
  console.error(`FAIL ${error.message}`)
  await page.screenshot({ path: join(tmpdir(), 'strut-failure.png') })
  process.exitCode = 1
} finally {
  await browser.close()
  await server.close()
}
