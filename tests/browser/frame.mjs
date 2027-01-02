// Drives the frame side of the built app in a headless browser.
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
const URL_ = 'http://localhost:4181/'
// HEADROOM in src/ui/frameDraw.ts. Node cannot import that file, because it
// imports others without extensions.
const HEADROOM = 155

const server = await preview({ preview: { port: 4181, strictPort: true } })
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 })
// Canvas words cannot be read from the page, so keep a note of what is drawn.
await context.addInitScript(() => {
  window.drawn = []
  const write = CanvasRenderingContext2D.prototype.fillText
  CanvasRenderingContext2D.prototype.fillText = function (words, ...rest) {
    window.drawn.push(words)
    return write.call(this, words, ...rest)
  }
})
const page = await context.newPage()
page.setDefaultTimeout(5000)

const errors = []
const outside = []
page.on('pageerror', (error) => errors.push(error.message))
page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
page.on('request', (request) => {
  if (!/^(http:\/\/localhost:4181|blob:|data:)/.test(request.url())) outside.push(request.url())
})

const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
const tool = (name) => button(name, page.getByRole('group', { name: 'Drawing tools' }))
const mode = (name) => button(name, page.getByRole('group', { name: 'What to analyse' }))
const view = (name) => button(name, page.getByRole('group', { name: 'Show', exact: true }))
const example = (name) => button(name, page.locator('nav'))
const joints = page.getByRole('region', { name: 'Joints' })
const members = page.getByRole('region', { name: 'Members' })
const results = page.getByRole('region', { name: 'Results' })
const loading = page.getByRole('region', { name: 'Loading' })
const status = page.getByRole('status')
const hint = page.locator('.stage .hint')
const how = page.getByRole('region', { name: 'Show me how' })
const canvas = page.locator('canvas')
const onScreen = loading.getByLabel('On screen')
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

/** Everything written on the canvas by the drawings that `act` causes. */
async function drawnBy(act) {
  await page.evaluate(() => (window.drawn = []))
  await act()
  await page.waitForTimeout(100)
  return page.evaluate(() => window.drawn)
}
function includes(drawn, ...all) {
  for (const word of all) assert.ok(drawn.includes(word), `expected "${word}" among ${JSON.stringify(drawn)}`)
}

/** The app's own view for a frame with these joints, as page positions. */
async function viewOf(points) {
  await canvas.scrollIntoViewIfNeeded()
  const box = await canvas.boundingBox()
  // The canvas sits inside a one-pixel border.
  const fitted = fitView({ joints: points.map(([x, y]) => ({ x, y })) }, box.width, box.height, HEADROOM)
  return (x, y) => {
    const at = fitted.toPx({ x, y })
    return [box.x + at.x, box.y + at.y]
  }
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
async function type(field, value) {
  await field.fill(value)
  await field.press('Enter')
}
const openRow = (region, name) => region.getByRole('button', { name: new RegExp(`^${name} `) }).click()

async function step(name, run) {
  await run()
  console.log(`ok   frame: ${name}`)
}

try {
  await page.goto(URL_)

  await step('chosen on the opening screen, starting from a solved example', async () => {
    await mode('Frame').click()
    // Portal with pins level and a uniform load: each takes half of 10 × 6,
    // whatever A and I are.
    await has(results, 'Load case: Dead', 'Reaction at A (pin) 30 kN up', 'Reaction at D (pin) 30 kN up')
    assert.equal(await view('Moment').getAttribute('aria-pressed'), 'true')
    await has(page.locator('footer'), 'educational tool', 'Do not use it to certify construction')
    await shot('16-frame-opening')
  })

  await step('builds a portal from scratch, with a hint at every stage', async () => {
    await button('New frame').click()
    const at = await viewOf([])
    await has(hint, 'Click the grid to add a joint.')
    await has(status, 'at least two joints')
    for (const [x, y] of [[0, 0], [0, 4], [6, 4], [6, 0]]) await page.mouse.click(...at(x, y))
    await has(joints, 'A (0, 0)', 'B (0, 4)', 'C (6, 4)', 'D (6, 0)')
    await has(status, 'No members yet')
    assert.equal(await results.count(), 0)

    await tool('Member').click()
    await has(hint, 'Click a joint, then the joint to connect it to.')
    await page.mouse.click(...at(0, 0))
    await has(hint, 'Now click the joint to connect A to.')
    await page.mouse.click(...at(0, 4))
    await has(status, 'Joints C and D are not connected')
    for (const [from, to] of [[[0, 4], [6, 4]], [[6, 4], [6, 0]]]) {
      await page.mouse.click(...at(...from))
      await page.mouse.click(...at(...to))
    }
    await has(members, 'AB 4 m', 'BC 6 m', 'CD 4 m')
    await has(status, 'no supports')
    assert.equal(await results.count(), 0, 'no numbers for an unstable frame')

    await tool('Pin').click()
    await has(hint, 'hold it in place')
    await page.mouse.click(...at(0, 0))
    await has(status, 'only one pin')
    await page.mouse.click(...at(6, 0))
    await has(status, 'No loads yet')
    await tool('Load').click()
    await has(hint, 'a member to add 10 kN/m down')
    await page.mouse.click(...at(3, 4))
    await has(members, 'BC 6 m, 10 kN/m ↓')
    assert.equal(await status.innerText(), '')

    // SPEC-FRAMES case 3 is for A = 1 m², which is 10,000 cm². A new frame starts at 100.
    await page.getByText('Advanced').click()
    await type(page.getByLabel('A (area)'), '10000')
    // Case 3, with E = 200, I = 1e-4: k = (I_beam × h)/(I_column × L) = 4/6,
    // H = wL²/(4h(2k+3)) = 360/69.33 = 5.192, knee = 4H = 20.77,
    // midspan = wL²/8 − knee = 45 − 20.77 = 24.23, V = wL/2 = 30.
    await has(results, 'Reaction at A (pin) 30 kN up 5.19 kN right', 'Reaction at D (pin) 30 kN up 5.19 kN left')
    const drawn = await drawnBy(() => view('Moment').click())
    includes(drawn, '20.77', '24.23')
    await has(members, 'AB 20.77 kN·m', 'BC 24.23 kN·m', 'CD 20.77 kN·m')
    await tool('Move').click()
    await shot('17-frame-from-scratch')
  })

  await step('reads a value under the pointer on the moment diagram', async () => {
    const at = await viewOf([])
    // Case 3 again: 24.23 at the middle of the beam, 3 m from B.
    const drawn = await drawnBy(() => page.mouse.move(...at(3, 4)))
    includes(drawn, 'M 24.23 kN·m', '3 m from B')
    await page.mouse.move(2, 2)
  })

  await step('shows the working', async () => {
    await button('Show me how').click()
    // Unknowns 3 × 3 + 2 × 2 = 13, equations 3 × 4 = 12. Moment as in case 3.
    await has(
      how,
      'the stiffness method',
      'indeterminate to degree 1',
      'Find the reactions',
      'Largest moment on the frame: 24.23 kN·m in BC, 3 m from B',
    )
    await page.waitForTimeout(800)
    await shot('22-frame-working')
    await button('Hide working').click()
    await page.evaluate(() => window.scrollTo(0, 0))
  })

  await step('drags a joint with live results, and undoes the drag in one go', async () => {
    const at = await viewOf([])
    await view('Loads').click()
    await page.mouse.move(...at(6, 4))
    await page.mouse.down()
    // Moments about A, with both pins level: V_D × 6 = (10 × length) × length/2.
    // Halfway, BC is 7 m: V_D = 70 × 3.5/6 = 40.83, V_A = 70 − 40.83 = 29.17.
    await page.mouse.move(...at(7, 4), { steps: 4 })
    await has(results, 'Reaction at A (pin) 29.17 kN up', 'Reaction at D (pin) 40.83 kN up')
    // At 8 m: V_D = 80 × 4/6 = 53.33, V_A = 80 − 53.33 = 26.67.
    await page.mouse.move(...at(8, 4), { steps: 4 })
    await page.mouse.up()
    await has(joints, 'C (8, 4)')
    await has(results, 'Reaction at A (pin) 26.67 kN up', 'Reaction at D (pin) 53.33 kN up')
    await button('Undo').click()
    await has(joints, 'C (6, 4)')
    await has(results, 'Reaction at A (pin) 30 kN up', 'Reaction at D (pin) 30 kN up')
  })

  await step('adds a wind case and a combination with typed factors', async () => {
    await type(loading.getByLabel('Name'), 'Dead')
    await button('Add load case', loading).click()
    await type(loading.getByLabel('Name'), 'Wind')
    await openRow(joints, 'B')
    await joints.getByLabel('Load to the right').fill('12')
    // Moments about A: V_D × 6 = 12 × 4, so 8 up at D and 8 down at A.
    await has(results, 'Load case: Wind', 'Reaction at A (pin) 8 kN down', 'Reaction at D (pin) 8 kN up')

    await button('Add combination', loading).click()
    await type(loading.getByLabel('Name'), 'Dead + Wind')
    const factors = loading.getByRole('group', { name: 'Combination' })
    await factors.getByLabel('Dead').fill('1.5')
    await factors.getByLabel('Wind').fill('1.2')
    await factors.getByLabel('Wind').press('Tab')
    // V_A = 1.5 × 30 − 1.2 × 8 = 35.4, V_D = 1.5 × 30 + 1.2 × 8 = 54.6.
    await has(results, 'Combination: Dead + Wind', 'Reaction at A (pin) 35.4 kN up', 'Reaction at D (pin) 54.6 kN up')
    await view('Moment').click()
    await shot('18-frame-combination')
  })

  await step('releases an end, and shows no numbers once the frame is unstable', async () => {
    await onScreen.selectOption({ label: 'Dead' })
    await openRow(members, 'BC')
    await members.getByLabel('Hinge at B').check()
    // Three hinges: no moment at B means no horizontal force in AB, so no moment
    // at C either. BC is then simply supported: 10 × 6²/8 = 45 at midspan.
    await has(members, 'AB 0 kN·m', 'BC 45 kN·m', 'CD 0 kN·m')
    await has(results, 'Reaction at A (pin) 30 kN up', 'Reaction at D (pin) 30 kN up')
    assert.ok(!(await words(results)).includes('kN right'), 'no horizontal reaction')

    // A fourth hinge makes the portal sway.
    await members.getByLabel('Hinge at C').check()
    await has(status, 'Unstable', 'B and C')
    assert.equal(await results.count(), 0)
    assert.ok(!(await words(members)).includes('kN·m'), 'no member moments')
    assert.ok(await button('Show me how').isDisabled())
    for (const name of ['Axial', 'Shear', 'Moment', 'Deflected']) assert.ok(await view(name).isDisabled())
    await shot('23-frame-unstable')
    await button('Undo').click()
    await button('Undo').click()
    await has(members, 'BC 24.23 kN·m')
  })

  await step('changes a group’s I under Advanced', async () => {
    // Midspan deflection = 5wL⁴/384EI − M_knee L²/8EI, plus the columns
    // shortening by 30 × 4/EA = 0.0006 mm. With I = 2e-4, EI = 40000:
    // 64800/15360000 − 20.769 × 36/320000 = 1.882 mm, so 1.883 in all.
    // The same I everywhere leaves the forces as they were.
    // 0.0002 m⁴
    await type(page.getByLabel('I (second moment)'), '20000')
    await has(results, '1.88 mm down')
    await has(members, 'AB 20.77 kN·m', 'BC 24.23 kN·m')
  })

  await step('saves a file and reopens it identically', async () => {
    // A frame from a file opens on its first combination.
    await onScreen.selectOption({ label: 'Dead + Wind' })
    const read = async () => [await words(joints), await words(members), await words(results)]
    await button('Undo').scrollIntoViewIfNeeded()
    // Close any open row, because a reopened file has nothing selected.
    const open = page.locator('aside button[aria-expanded="true"]')
    if (await open.count()) await open.click()
    const before = await read()
    const first = await saveFile('strut-frame-first.civ')
    assert.equal(first.name, 'frame.civ')
    assert.equal(JSON.parse(first.contents).version, 3)
    await button('New frame').click()
    await mode('Beam').click()
    await openFile(first.path)
    await results.waitFor()
    assert.equal(await mode('Frame').getAttribute('aria-pressed'), 'true', 'switches to the file’s kind')
    await has(results, 'Combination: Dead + Wind')
    assert.deepEqual(await read(), before)
    assert.equal((await saveFile('strut-frame-second.civ')).contents, first.contents)
  })

  await step('shows the pipe rack and the trestle', async () => {
    await example('Pipe rack bent').click()
    await onScreen.selectOption({ label: 'Dead + Pipes' })
    // Symmetric, so each base takes half of (3 + 12) × 6 + (3 + 8) × 6 = 156.
    await has(results, 'Reaction at A (fixed) 78 kN up', 'Reaction at F (fixed) 78 kN up')
    await onScreen.selectOption({ label: 'Dead + Pipes + Wind' })
    await view('Moment').click()
    await shot('19-frame-pipe-rack-moment')
    await view('Deflected').click()
    await shot('20-frame-pipe-rack-deflected')

    await example('Conveyor trestle').click()
    await onScreen.selectOption({ label: 'Dead + Belt + Wind' })
    // Pins level, 75 down at E (x = 1) and F (x = 4), 10 across at y = 8 and
    // 4 at y = 4. Moments about A: V_B × 5 = 75 × 1 + 75 × 4 + 10 × 8 + 4 × 4,
    // so V_B = 94.2 and V_A = 150 − 94.2 = 55.8.
    await has(results, 'Reaction at A (pin) 55.8 kN up', 'Reaction at B (pin) 94.2 kN up')
    // Loads from different cases on one joint are shown added up: 30 + 45 = 75.
    await has(joints, 'E (1, 8), 10 kN →, 75 kN ↓')
    includes(await drawnBy(() => view('Loads').click()), '75 kN', '10 kN', '4 kN')
    await view('Axial').click()
    await shot('21-frame-trestle-axial')
  })

  await step('opens old beam and truss files, and keeps the frame', async () => {
    const beamPath = join(tmpdir(), 'strut-old-beam.civ')
    const beam = { E: 200, I: 1e-4, length: 6, supports: [{ type: 'pin', x: 0 }, { type: 'roller', x: 6 }], loads: [{ type: 'point', x: 3, P: 12 }] }
    await writeFile(beamPath, JSON.stringify({ version: 1, beam }))
    await openFile(beamPath)
    // 12 at midspan of 6 m: 6 each and PL/4 = 18.
    await has(results, 'A: pin at 0 m 6 kN up', '18 kN·m at 3 m')

    const trussPath = join(tmpdir(), 'strut-old-truss.civ')
    const joint = (name, x, y, support = null, down = 0) => ({ name, x, y, support, right: 0, down })
    const truss = {
      E: 200,
      A: 1000,
      joints: [joint('A', 0, 0, 'pin'), joint('B', 4, 0, 'roller'), joint('C', 2, 1.5, null, 12)],
      members: ['AB', 'BC', 'AC'].map(([from, to]) => ({ from, to })),
    }
    await writeFile(trussPath, JSON.stringify({ version: 2, truss }))
    await openFile(trussPath)
    // SPEC-2A case 1.
    await has(members, 'AB 8 kN T', 'AC −10 kN C', 'BC −10 kN C')

    await mode('Frame').click()
    await has(results, 'Reaction at B (pin) 94.2 kN up')
  })

  await step('warns before closing with an unsaved frame, even behind the switch', async () => {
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
    await tab.getByRole('button', { name: 'Frame', exact: true }).click()
    await tab.getByRole('button', { name: /^B \(/ }).click()
    await tab.getByLabel('Load downward', { exact: false }).first().fill('4')
    await tab.getByRole('button', { name: 'Beam', exact: true }).click()
    assert.equal(await warnsOnClose(tab), true)
    await tab.getByRole('button', { name: 'Frame', exact: true }).click()
    await Promise.all([tab.waitForEvent('download'), tab.getByRole('button', { name: 'Save', exact: true }).click()])
    assert.equal(await warnsOnClose(tab), false)
  })

  await step('fits a narrow screen', async () => {
    await example('Pipe rack bent').click()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(200)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    assert.ok(overflow <= 0, `page is ${overflow}px too wide`)
    await shot('24-frame-narrow')
  })

  assert.deepEqual(errors, [], 'no errors in the browser console')
  assert.deepEqual(outside, [], 'no network calls')
  console.log('ok   frame: no browser errors, no network calls')
} catch (error) {
  console.error(`FAIL frame: ${error.message}`)
  await page.screenshot({ path: join(tmpdir(), 'strut-frame-failure.png') })
  process.exitCode = 1
} finally {
  await browser.close()
  await server.close()
}
