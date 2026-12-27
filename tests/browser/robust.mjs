// Tries to break the built app: absurd sizes, hostile files and names, and
// actions in odd orders. See app.mjs for what this needs.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preview } from 'vite'
import { fitView } from '../../src/ui/trussView.ts'

const { chromium } = createRequire(import.meta.url)('playwright')
const URL_ = 'http://localhost:4182/'

const server = await preview({ preview: { port: 4182, strictPort: true }, logLevel: 'silent' })

let browser
let page
let errors
/** A page of its own: a hang takes the browser with it. */
async function fresh() {
  await browser?.close()
  browser = await chromium.launch()
  page = await browser.newPage({ viewport: { width: 1280, height: 820 } })
  page.setDefaultTimeout(10000)
  errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()))
  page.on('dialog', (dialog) => {
    errors.push(`dialog: ${dialog.message()}`)
    void dialog.dismiss()
  })
  await page.goto(URL_)
}

const button = (name, scope = page) => scope.getByRole('button', { name, exact: true })
const mode = (name) => button(name, page.getByRole('group', { name: 'What to analyse' }))
const tool = (name) => button(name, page.getByRole('group', { name: 'Drawing tools' }))
const region = (name) => page.getByRole('region', { name, exact: true })
const status = (of) => of.getByRole('status')
const canvas = () => page.locator('canvas')

async function has(where, ...all) {
  for (const word of all) {
    for (let tries = 0; !(await where.innerText()).replace(/\s+/g, ' ').includes(word); tries++) {
      assert.ok(tries < 100, `expected "${word}" in "${(await where.innerText()).slice(0, 300)}"`)
      await page.waitForTimeout(50)
    }
  }
}

let files = 0
async function open(contents, name = `strut-robust-${files++}.civ`) {
  const path = join(tmpdir(), name)
  await writeFile(path, typeof contents === 'string' || Buffer.isBuffer(contents) ? contents : JSON.stringify(contents))
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), button('Open').click()])
  await chooser.setFiles(path)
}

/** The page answers promptly, and nothing threw. */
async function stillWorks() {
  const started = Date.now()
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))))
  assert.ok(Date.now() - started < 3000, 'the page is stuck')
  assert.deepEqual(errors, [], 'no errors in the browser console')
}

const tooWide = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

const joint = (name, x, y, support = null) => ({ name, x, y, support })
const bar = (from, to) => ({ from, to, group: 'G', releaseFrom: false, releaseTo: false })
const portal = (names = {}) => ({
  joints: [joint('A', 0, 0, 'fixed'), joint('B', 0, 4), joint('C', 6, 4), joint('D', 6, 0, 'fixed')],
  members: [bar('A', 'B'), bar('B', 'C'), bar('C', 'D')],
  groups: [{ name: 'G', E: 200, A: 0.01, I: 1e-4 }],
  cases: [{ name: names.case ?? 'Dead', loads: [{ type: 'uniform', from: 'B', to: 'C', right: 0, down: 10 }] }],
  combinations: names.combination ? [{ name: names.combination, factors: [1] }] : [],
})
const truss = (joints, members) => ({ version: 2, truss: { E: 200, A: 1000, joints, members } })
const pinned = (name, x, y, support = null, down = 0) => ({ name, x, y, support, right: 0, down })
const triangle = () => [pinned('A', 0, 0, 'pin'), pinned('B', 4, 0, 'roller'), pinned('C', 2, 1.5, null, 12)]
const TRIANGLE_BARS = [{ from: 'A', to: 'B' }, { from: 'A', to: 'C' }, { from: 'B', to: 'C' }]
const beam = (length, supports, loads) => ({ version: 1, beam: { length, E: 200, I: 1e-4, supports, loads } })

async function step(name, run) {
  const started = Date.now()
  await fresh()
  await run()
  await stillWorks()
  console.log(`ok   robust: ${name} (${Date.now() - started} ms)`)
}

try {
  await step('typed sizes of any size leave the page working', async () => {
    const TOO_LARGE = 'Keep everything within 100 km.'
    for (const kind of ['Frame', 'Truss']) {
      await mode(kind).click()
      await region('Joints').getByRole('button', { name: /^B / }).click()
      const across = region('Joints').getByLabel('Across')
      for (const value of ['1000000000', '1e300', '-1.7e308']) {
        await across.fill(value)
        await has(status(page), TOO_LARGE)
        await stillWorks()
      }
      // Dragging elsewhere and using the grid still work with a joint out of reach.
      await tool('Joint').click()
      await canvas().click({ position: { x: 300, y: 200 } })
      await button('Undo').click()
      await region('Joints').getByRole('button', { name: /^B / }).click()
      // Nothing a number field cannot take changes anything.
      for (const value of ['', '-', '1e999', 'e', '1e-999']) {
        await across.fill('').catch(() => {})
        await across.pressSequentially(value)
        await across.blur()
      }
      await across.fill('0')
      await stillWorks()
    }
    await mode('Beam').click()
    const length = page.getByLabel('Beam length')
    for (const value of ['1000000000', '1e300']) {
      await length.fill(value)
      await length.press('Enter')
      await has(status(page), TOO_LARGE)
    }
    for (const value of ['0', '-5']) {
      await length.fill(value)
      await length.press('Enter')
    }
    await length.fill('5e-324')
    await length.press('Enter')
    await canvas().hover({ position: { x: 200, y: 100 } })
  })

  await step('a far joint under a load, and a load far off its beam, still draw', async () => {
    const frame = portal()
    frame.joints[2].x = 1e12
    await open({ version: 3, frame })
    await has(status(page), 'Keep everything within 100 km.')
    await open(beam(6, [{ type: 'fixed', x: 0 }], [{ type: 'udl', start: -1e15, end: 1e15, w: 1 }]))
    await has(status(page), 'A load is not on the beam.')
  })

  await step('files that are not what they claim are refused with a reason', async () => {
    const alert = page.getByRole('alert')
    const bytes = Buffer.from(Array.from({ length: 5000 }, (_, n) => (n * 7919) % 256))
    for (const contents of ['', bytes, 'x'.repeat(5e7), '['.repeat(1e6), '{"version":"2"}', '{"version":2.5}', '{"version":0}', 'null', '[1]']) {
      await open(contents)
      assert.match(await alert.innerText(), /S\.T\.R\.U\.T\.|damaged/)
      await button('Close', alert).click()
      await stillWorks()
    }
    await open({ version: 3, frame: portal({ case: 'Same', combination: 'Same' }) })
    await has(alert, 'missing or damaged')
    // The wrong extension and unknown fields are no reason to refuse a good file.
    await open({ ...beam(6, [{ type: 'pin', x: 0 }, { type: 'roller', x: 6 }], [{ type: 'point', x: 3, P: 12 }]), made: 'by hand' }, 'strut-robust.txt')
    await has(region('Results'), '6 kN up')
  })

  await step('a member given twice is explained, not a crash', async () => {
    await open(truss(triangle(), [...TRIANGLE_BARS, TRIANGLE_BARS[0]]))
    await has(status(page), 'connected twice')
    await has(region('Members'), 'AB')
    const frame = portal()
    frame.members.push(bar('A', 'B'))
    await open({ version: 3, frame })
    await has(status(page), 'connected twice')
    await region('Members').getByRole('button', { name: /^AB / }).first().click()
  })

  await step('names show as plain text, and long ones keep the layout', async () => {
    const tag = '<img src=x onerror=alert(1)>_A1'
    const long = 'W'.repeat(2000)
    for (const name of [tag, long, Array(50).fill('🙂').join(' '), '__proto__']) {
      await open({ version: 3, frame: portal({ case: `${name} case`, combination: name }) })
      await has(region('Results'), '30 kN up')
      await button('Show me how').click()
      await has(region('Show me how'), `1 × ${name} case`)
      assert.equal(await page.locator('main img').count(), 0, 'a name became an element')
      assert.ok((await tooWide()) <= 0, 'the page is wider than the window')
      const aside = await page.locator('aside').evaluate((element) => element.scrollWidth - element.clientWidth)
      assert.ok(aside <= 0, `the side panel is ${aside}px too wide`)
      await button('Hide working').click()
    }
    // Typed in the fields: blank and spaces are refused, the rest is kept as typed.
    const name = region('Loading').getByLabel('Name')
    for (const typed of ['', '   ']) {
      await name.fill(typed)
      await name.press('Enter')
      assert.equal(await name.inputValue(), '__proto__')
    }
    await page.getByText('Advanced').click()
    const group = page.getByRole('group', { name: /^Member group/ }).getByLabel('Name')
    await group.fill(tag)
    await group.press('Enter')
    await region('Members').getByRole('button', { name: /^AB / }).click()
    assert.equal(await page.locator('main img').count(), 0)
  })

  await step('deleting or a second finger in the middle of a drag', async () => {
    // Two point loads, so that the other one could be taken for the one deleted.
    await open(beam(6, [{ type: 'pin', x: 0 }, { type: 'roller', x: 6 }], [{ type: 'point', x: 2, P: 6 }, { type: 'point', x: 4, P: 6 }]))
    await region('On your beam').getByRole('button', { name: /6 kN at 2 m/ }).waitFor()
    await canvas().scrollIntoViewIfNeeded()
    const box = await canvas().boundingBox()
    // As layoutFor places them.
    const at = (x) => [box.x + 1 + 64 + (x / 6) * (box.width - 2 - 128), box.y + 1 + (box.height - 2) * 0.36 * 0.64 - 30]
    await page.mouse.move(...at(2))
    await page.mouse.down()
    await page.keyboard.press('Delete')
    await page.mouse.move(...at(1))
    await page.mouse.up()
    await has(region('On your beam'), '6 kN at 4 m')
    // The same, taking the load away by undoing its creation.
    await button('Point load', page.getByRole('main')).click()
    await page.mouse.move(...at(3))
    await page.mouse.down()
    await page.keyboard.press('Control+z')
    await page.mouse.move(...at(1))
    await page.mouse.up()
    await has(region('On your beam'), '6 kN at 4 m')
    assert.equal(await button('Redo').isEnabled(), true, 'redo was lost')

    await mode('Truss').click()
    await open(truss(triangle(), TRIANGLE_BARS))
    await has(region('Members'), 'AB')
    await canvas().scrollIntoViewIfNeeded()
    const stage = await canvas().boundingBox()
    const view = fitView({ joints: triangle() }, stage.width, stage.height)
    const spot = (x, y) => {
      const px = view.toPx({ x, y })
      return [stage.x + px.x, stage.y + px.y]
    }
    await page.mouse.move(...spot(2, 1.5))
    await page.mouse.down()
    // A second finger on joint A must not take over the drag.
    await canvas().evaluate((element, [x, y]) => {
      const box = element.getBoundingClientRect()
      for (const type of ['pointerdown', 'pointermove', 'pointerup']) {
        element.dispatchEvent(new PointerEvent(type, { pointerId: 9, isPrimary: false, button: 0, clientX: x, clientY: y, bubbles: true }))
      }
    }, spot(0, 0))
    await page.mouse.move(...spot(2, 2))
    await page.mouse.up()
    await has(region('Joints'), 'C (2, 2)', 'A (0, 0)')
    await page.mouse.move(...spot(2, 2))
    await page.mouse.down()
    await page.keyboard.press('Delete')
    await page.keyboard.press('Escape')
    await page.mouse.move(...spot(1, 1))
    await page.mouse.up()
    assert.equal(await region('Joints').getByRole('button', { name: /^C / }).count(), 0)
    // One undo brings it back where it was deleted, with nothing added by the drag.
    await button('Undo').click()
    await has(region('Joints'), 'C (2, 2)')
    await page.mouse.click(...spot(0, 0), { button: 'right' })
    await page.keyboard.press('Delete')
  })

  await step('adds a joint to a zoomed out truss', async () => {
    // A girder 100 m long with 1 m panels: about 9 px each, so zoomed out.
    const bottom = Array.from({ length: 101 }, (_, n) => pinned(`A${n}`, n, 0))
    const top = Array.from({ length: 100 }, (_, n) => pinned(`B${n}`, n + 0.5, 1, null, 1))
    bottom[0].support = 'pin'
    bottom[100].support = 'roller'
    const joints = [...bottom, ...top]
    const pairs = top.flatMap((j, n) => [[`A${n}`, `A${n + 1}`], [`A${n}`, j.name], [j.name, `A${n + 1}`], ...(n ? [[`B${n - 1}`, j.name]] : [])])
    await open(truss(joints, pairs.map(([from, to]) => ({ from, to }))))
    await has(region('Results'), '50 kN up')
    await tool('Joint').click()
    await canvas().scrollIntoViewIfNeeded()
    const box = await canvas().boundingBox()
    const at = fitView({ joints }, box.width, box.height).toPx({ x: 50.5, y: 0 })
    // Splits a chord, so the new joint is selected before the truss on screen has it.
    await page.mouse.click(box.x + 1 + at.x, box.y + 1 + at.y)
    await has(region('Joints'), '(50.5, 0)')
  })

  await step('200,000 joints', async () => {
    page.setDefaultTimeout(60000)
    const joints = Array.from({ length: 200000 }, (_, n) => pinned(`A${n}`, n % 500, Math.floor(n / 500)))
    await open(truss(joints, [{ from: 'A0', to: 'A1' }]))
    await has(region('Joints'), 'Showing 100 of 200,000')
  })

  await step('quick undo and redo, odd sizes, and switching while it solves', async () => {
    await mode('Frame').click()
    await region('Joints').getByRole('button', { name: /^B / }).click()
    const load = region('Joints').getByLabel('Load downward')
    for (let n = 1; n <= 40; n++) {
      await load.fill(String(n))
      await load.blur()
    }
    await button('Show me how').click()
    await page.evaluate(async () => {
      const press = (name) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === name).click()
      for (let n = 0; n < 200; n++) press(n % 100 < 50 ? 'Undo' : 'Redo')
      for (let n = 0; n < 60; n++) press(['Beam', 'Truss', 'Frame'][n % 3])
    })
    await page.setViewportSize({ width: 200, height: 200 })
    await page.waitForTimeout(100)
    await page.setViewportSize({ width: 1280, height: 820 })
    await button('New frame').click()
    await page.keyboard.press('Delete')
    await page.keyboard.press('Escape')
    await has(status(page), 'Start with at least two joints.')

    // A combination chosen, then its creation undone.
    await button('Undo').click()
    await button('Add combination').click()
    await button('Undo').click()
    await has(region('Results'), 'Load case:')
    // A load case that the combination on screen uses, deleted.
    await button('Add load case').click()
    await button('Add combination').click()
    await region('Loading').getByLabel('On screen').selectOption('case:0')
    await button('Delete load case').click()
    await region('Loading').getByLabel('On screen').selectOption('combination:0')
    await has(region('Loading'), 'Factor for each load case')

    // A second file opened while the first, a large one, may still be solving.
    const joints = Array.from({ length: 20000 }, (_, n) => pinned(`A${n}`, n, n % 2))
    joints[0].support = 'pin'
    joints[19999].support = 'roller'
    const bars = joints.slice(1).flatMap((j, n) => [{ from: `A${n}`, to: j.name }, ...(n ? [{ from: `A${n - 1}`, to: j.name }] : [])])
    await open(truss(joints, bars))
    await open(truss(triangle(), TRIANGLE_BARS))
    // 12 at midspan: 6 at each support.
    await has(region('Results'), '6 kN up')
    await page.waitForTimeout(1000)
    await has(region('Results'), '6 kN up')
  })

  await step('a save that fails says so, and the work stays unsaved', async () => {
    await region('On your beam').getByRole('button').first().click()
    await region('On your beam').getByRole('button', { name: /^Delete/ }).click()
    await page.evaluate(() => (URL.createObjectURL = () => { throw new Error('disk full') }))
    await button('Save').click()
    await has(page.getByRole('alert'), 'could not be saved')
    const held = await page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
    assert.equal(held, true, 'closing would not warn')
  })
} catch (error) {
  console.error(`FAIL robust: ${error.message}`, errors)
  await page.screenshot({ path: join(tmpdir(), 'strut-robust-failure.png') }).catch(() => {})
  process.exitCode = 1
} finally {
  await browser.close()
  await server.close()
}
