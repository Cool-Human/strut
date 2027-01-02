// Drives the truss side of the built app in a headless browser.
// See app.mjs for what this needs.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preview } from 'vite'
import { fitView } from '../../src/ui/trussView.ts'

const { chromium } = createRequire(import.meta.url)('playwright')
const SHOTS = new URL('../../docs/screenshots/', import.meta.url).pathname
const URL_ = 'http://localhost:4180/'

const server = await preview({ preview: { port: 4180, strictPort: true } })
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 })
const page = await context.newPage()
page.setDefaultTimeout(5000)

const errors = []
const outside = []
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
page.on('request', (request) => {
  if (!/^(http:\/\/localhost:4180|blob:|data:)/.test(request.url())) outside.push(request.url())
})

const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
const tool = (name) => button(name, page.getByRole('group', { name: 'Drawing tools' }))
const mode = (name) => button(name, page.getByRole('group', { name: 'What to analyse' }))
const example = (name) => button(name, page.locator('nav'))
const joints = page.getByRole('region', { name: 'Joints' })
const members = page.getByRole('region', { name: 'Members' })
const results = page.getByRole('region', { name: 'Results' })
const status = page.getByRole('status')
const how = page.getByRole('region', { name: 'Show me how' })
const canvas = page.locator('canvas')
const shot = (name) => page.screenshot({ path: join(SHOTS, `${name}.png`) })

const words = async (region) => (await region.innerText()).replace(/\s+/g, ' ')
/** Waits a moment for the words, because files take time to open. */
const has = async (region, ...all) => {
  for (const word of all) {
    for (let tries = 0; !(await words(region)).includes(word); tries++) {
      assert.ok(tries < 20, `expected "${word}" in "${await words(region)}"`)
      await page.waitForTimeout(50)
    }
  }
}

/** The app's own view for a truss with these joints, as page positions. */
async function viewOf(points) {
  const box = await canvas.boundingBox()
  // The canvas sits inside a one-pixel border.
  const view = fitView({ joints: points.map(([x, y]) => ({ x, y })) }, box.width, box.height)
  return (x, y) => {
    const at = view.toPx({ x, y })
    return [box.x + at.x, box.y + at.y]
  }
}
async function drag(from, to) {
  await page.mouse.move(...from)
  await page.mouse.down()
  await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 })
  const midway = await words(members)
  await page.mouse.move(...to, { steps: 4 })
  await page.mouse.up()
  return midway
}
async function openFile(path) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button('Open').click()])
  await chooser.setFiles(path)
}
async function saveFile(name) {
  const [download] = await Promise.all([page.waitForEvent('download'), button('Save').click()])
  const path = join(tmpdir(), name)
  await download.saveAs(path)
  return { path, name: download.suggestedFilename(), contents: await readFile(path, 'utf8') }
}

async function step(name, run) {
  await run()
  console.log(`ok   truss: ${name}`)
}

try {
  await page.goto(URL_)

  await step('chosen on the opening screen, starting from a solved example', async () => {
    await mode('Truss').click()
    // SPEC-2A case 1.
    await has(members, 'AB 8 kN T', 'AC −10 kN C', 'BC −10 kN C')
    await has(results, 'Reaction at A (pin) 6 kN up', 'Reaction at B (roller) 6 kN up')
    await has(page.locator('footer'), 'educational tool', 'Do not use it to certify construction')
    await shot('9-truss-opening')
  })

  await step('builds a triangle from scratch, with a hint at every stage', async () => {
    await button('New truss').click()
    const at = await viewOf([[0, 0], [8, 4]])
    await has(status, 'at least two joints')
    for (const [x, y] of [[1, 1], [5, 1], [3, 2.5]]) await page.mouse.click(...at(x, y))
    await has(joints, 'A (1, 1)', 'B (5, 1)', 'C (3, 2.5)')
    await has(status, 'No members yet')
    assert.equal(await results.count(), 0)

    await tool('Member').click()
    await page.mouse.click(...at(1, 1))
    await page.mouse.click(...at(5, 1))
    await has(status, 'Joint C is not connected')
    await page.mouse.click(...at(1, 1))
    await page.mouse.click(...at(3, 2.5))
    // Dragging from joint to joint works too.
    await drag(at(5, 1), at(3, 2.5))
    await has(members, 'AB', 'AC', 'BC')
    await has(status, 'no supports')
    assert.equal(await results.count(), 0, 'no numbers for an unstable truss')

    await tool('Pin').click()
    await page.mouse.click(...at(1, 1))
    await has(status, 'only one pin')
    await tool('Roller').click()
    await page.mouse.click(...at(5, 1))
    await has(status, 'No loads yet')
    await tool('Load').click()
    await page.mouse.click(...at(3, 2.5))
    await joints.getByLabel('Load downward').fill('12')
    await has(members, 'AB 8 kN T', 'AC −10 kN C', 'BC −10 kN C')
    assert.equal(await status.innerText(), '')
    await shot('10-truss-from-scratch')

    // SPEC-2A case 2.
    await joints.getByLabel('Load downward').fill('0')
    await joints.getByLabel('Load to the right').fill('6')
    await has(members, 'AB 3 kN T', 'AC 3.75 kN T', 'BC −3.75 kN C')
    await has(results, '2.25 kN down 6 kN left', '2.25 kN up')
  })

  await step('drags a joint, updating live, and undoes the drag in one go', async () => {
    await example('Triangle').click()
    const at = await viewOf([[0, 0], [4, 0], [2, 1.5]])
    const midway = await drag(at(2, 1.5), at(2, 2.5))
    // Halfway, C is at 2 m: 45°, so AC = 6/sin 45° = 8.49 and AB = 6.
    assert.ok(midway.includes('AB 6 kN T') && midway.includes('AC −8.49 kN C'), `during the drag: ${midway}`)
    // At 2.5 m: AB = 6·2/2.5 = 4.8.
    await has(joints, 'C (2, 2.5)')
    await has(members, 'AB 4.8 kN T')
    await button('Undo').click()
    await has(joints, 'C (2, 1.5)')
    await drag(at(4, 0), at(4.5, 0.5))
    await has(joints, 'B (4.5, 0.5)')
    await page.locator('h1').click()
    await page.keyboard.press('Control+z')
    await has(joints, 'B (4, 0)')
  })

  await step('splits a member with a new joint, and deletes joints and members', async () => {
    const at = await viewOf([[0, 0], [4, 0], [2, 1.5]])
    await tool('Joint').click()
    await page.mouse.click(...at(2, 0))
    await has(members, 'AD', 'DB')
    await has(status, 'joint D can move')
    await tool('Member').click()
    await page.mouse.click(...at(2, 0))
    await page.mouse.click(...at(2, 1.5))
    await has(members, 'DC 0')
    await page.keyboard.press('Delete')
    await has(status, 'joint D can move')
    await tool('Move').click()
    await page.mouse.click(...at(2, 0))
    await page.keyboard.press('Delete')
    assert.ok(!(await words(members)).includes('AD'))
    for (let n = 0; n < 4; n++) await button('Undo').click()
    await has(members, 'AB 8 kN T')
  })

  await step('names the joints that move in a mechanism, and shows no numbers', async () => {
    const joint = (name, x, y, support = null, down = 0) => ({ name, x, y, support, right: 0, down })
    const path = join(tmpdir(), 'strut-rectangle.civ')
    const truss = {
      E: 200,
      A: 1000,
      joints: [joint('A', 0, 0, 'pin'), joint('B', 4, 0, 'roller'), joint('C', 4, 3), joint('D', 0, 3, null, 5)],
      members: ['AB', 'BC', 'CD', 'DA'].map(([from, to]) => ({ from, to })),
    }
    await writeFile(path, JSON.stringify({ version: 2, truss }))
    await openFile(path)
    await has(status, 'Unstable', 'joints C and D can move', 'triangle')
    assert.equal(await results.count(), 0)
    assert.ok(!/kN/.test(await words(members)), 'no member forces')
    assert.ok(await button('Show me how').isDisabled())
    await shot('11-truss-unstable')
    // Adding the diagonal it asks for fixes it.
    const at = await viewOf([[0, 0], [4, 3]])
    await tool('Member').click()
    await page.mouse.click(...at(0, 0))
    await page.mouse.click(...at(4, 3))
    await has(members, 'AC')
    // The solver answers from its own thread, so give it a moment.
    await results.first().waitFor({ timeout: 2000 })
    assert.equal(await results.count(), 1)
  })

  await step('shows zero-force members, and larger trusses', async () => {
    await example('King post').click()
    // SPEC-2A case 4.
    await has(members, 'CD 0', 'AC −9.01 kN C', 'AD 7.5 kN T')
    await example('Pratt truss').click()
    await has(members, 'AF −25 kN C', 'FG −22.5 kN C', 'CG 0')
    await shot('12-truss-forces')
  })

  await step('shows the working for both methods', async () => {
    await example('Triangle').click()
    await button('Show me how').click()
    await has(how, 'the method of joints', 'By × 4 − 12 × 2 = 0', 'FAC = −10 kN (compression)')
    await page.waitForTimeout(800)
    await shot('13-method-of-joints')
    await example('Three hangers').click()
    await has(how, 'the stiffness method', '1 more unknown than equations', 'FQJ = 50,000 kN/m × 0.5 mm')
    await button('Hide working').click()
    await page.evaluate(() => window.scrollTo(0, 0))
    await shot('14-truss-indeterminate')
  })

  await step('changes E and A under Advanced', async () => {
    await has(results, '0.5 mm')
    await page.getByText('Advanced').click()
    // Half the area moves twice as far, with the same forces.
    await page.getByLabel('A (area').fill('500')
    await page.getByLabel('A (area').press('Enter')
    await has(results, '1 mm')
    await has(members, 'QJ 25 kN T', 'PJ 16 kN T')
  })

  await step('saves a file and reopens it identically', async () => {
    const before = [await words(joints), await words(members), await words(results)]
    const first = await saveFile('strut-truss-first.civ')
    assert.equal(first.name, 'truss.civ')
    assert.equal(JSON.parse(first.contents).version, 2)
    await button('New truss').click()
    await mode('Beam').click()
    await openFile(first.path)
    // The beam on screen has results too, so wait for what only a truss has.
    await members.waitFor()
    await results.waitFor()
    assert.equal(await mode('Truss').getAttribute('aria-pressed'), 'true', 'switches to the file’s kind')
    assert.deepEqual([await words(joints), await words(members), await words(results)], before)
    assert.equal((await saveFile('strut-truss-second.civ')).contents, first.contents)
  })

  await step('opens a version 1 beam file, and keeps the truss', async () => {
    const path = join(tmpdir(), 'strut-old-beam.civ')
    const beam = { E: 200, I: 1e-4, length: 6, supports: [{ type: 'pin', x: 0 }, { type: 'roller', x: 6 }], loads: [{ type: 'point', x: 3, P: 12 }] }
    await writeFile(path, JSON.stringify({ version: 1, beam }))
    await openFile(path)
    await has(page.getByRole('region', { name: 'Results' }), 'A: pin at 0 m 6 kN up', '18 kN·m at 3 m')
    await mode('Truss').click()
    await has(members, 'QJ 25 kN T')
  })

  await step('warns before closing with an unsaved truss, even behind the switch', async () => {
    const warnsOnClose = async (tab) => {
      const warning = tab.waitForEvent('dialog', { timeout: 3000 }).catch(() => null)
      const closed = tab.waitForEvent('close', { timeout: 3000 }).catch(() => null)
      await tab.close({ runBeforeUnload: true })
      const first = await Promise.race([warning, closed])
      if (tab.isClosed()) return false
      await first.dismiss()
      return true
    }
    const tab = await context.newPage()
    await tab.goto(URL_)
    await tab.getByRole('button', { name: 'Truss', exact: true }).click()
    await tab.getByRole('button', { name: 'Wall bracket', exact: true }).click()
    await tab.getByRole('button', { name: /^C / }).click()
    await tab.getByLabel('Load downward').fill('4')
    await tab.getByRole('button', { name: 'Beam', exact: true }).click()
    assert.equal(await warnsOnClose(tab), true)
    await tab.getByRole('button', { name: 'Truss', exact: true }).click()
    await Promise.all([tab.waitForEvent('download'), tab.getByRole('button', { name: 'Save', exact: true }).click()])
    assert.equal(await warnsOnClose(tab), false)
  })

  await step('fits a narrow screen', async () => {
    await page.setViewportSize({ width: 390, height: 844 })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
    await shot('15-truss-narrow')
  })

  assert.deepEqual(errors, [], 'no errors in the browser console')
  assert.deepEqual(outside, [], 'no network calls')
  console.log('ok   truss: no browser errors, no network calls')
} catch (error) {
  console.error(`FAIL truss: ${error.message}`)
  await page.screenshot({ path: join(tmpdir(), 'strut-truss-failure.png') })
  process.exitCode = 1
} finally {
  await browser.close()
  await server.close()
}
