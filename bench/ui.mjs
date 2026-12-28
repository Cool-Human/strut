// Times what a user waits for, in a headless browser, on the built app:
//   npm run build && node --import ./bench/ts.mjs bench/ui.mjs [sizes] [kinds]
// Needs Playwright, as the browser tests do. For each action it gives the time
// until the screen shows the answer, and the longest the page was frozen.
import { writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preview } from 'vite'
import { frameToFile } from '../src/io/frameFile'
import { toFile } from '../src/io/project'
import { trussToFile } from '../src/io/trussFile'
import { fitView } from '../src/ui/trussView'
import { beamOf, frameOf, trussOf } from './structures'

const { chromium } = createRequire(import.meta.url)('playwright')
const sizes = (process.argv[2] ?? '50,500,2000').split(',').map(Number)
const kinds = (process.argv[3] ?? 'beam,truss,frame').split(',')
const HEADROOM = { truss: 100, frame: 155 }

const server = await preview({ preview: { port: 4190, strictPort: true }, logLevel: 'silent' })
const browser = await chromium.launch()

/** Runs in the page: acts, then waits until `done` and a further frame. */
const timed = async ({ act, until }) => {
  const results = () => document.querySelector('[aria-label="Results"]')?.textContent ?? ''
  const before = results()
  const done = {
    results: () => results() !== '' && results() !== before,
    frame: () => true,
    how: () => document.querySelector('[aria-label="Show me how"] ol') !== null,
  }[until]
  const start = performance.now()
  let last = start
  let frozen = 0
  await new Promise((resolve) => {
    let finished = 0
    const tick = () => {
      const now = performance.now()
      frozen = Math.max(frozen, now - last)
      last = now
      if (finished === 1) return resolve()
      if (done()) finished = 1
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    window[act]()
  })
  return { ms: performance.now() - start, frozen }
}

for (const kind of kinds) {
  for (const size of sizes) {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 820 } })).newPage()
    page.setDefaultTimeout(240000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto('http://localhost:4190/')
    const project = { beam: beamOf, truss: trussOf, frame: frameOf }[kind](size)
    const contents = { beam: toFile, truss: trussToFile, frame: frameToFile }[kind](project)
    const path = join(tmpdir(), `strut-bench-${kind}.civ`)
    await writeFile(path, contents)
    const out = { kind, members: kind === 'beam' ? size : project.members.length }
    const note = (name, { ms, frozen }) => (out[name] = `${ms.toFixed(0)} (${frozen.toFixed(0)})`)

    try {
      // Opening: hand the file to the app's own file box. First go to its mode, so
      // that the results to wait for are not another example's.
      await page.getByRole('button', { name: kind[0].toUpperCase() + kind.slice(1), exact: true }).click()
      await page.getByRole('region', { name: 'Results' }).waitFor()
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.getByRole('button', { name: 'Open', exact: true }).click(),
      ])
      await page.evaluate(() => {
        const text = () => document.querySelector('[aria-label="Results"]')?.textContent ?? ''
        const before = text()
        window.opening = new Promise((resolve) => {
          let last = performance.now()
          let start = 0
          let frozen = 0
          const tick = () => {
            const now = performance.now()
            if (start) frozen = Math.max(frozen, now - last)
            last = now
            if (start && text() !== '' && text() !== before) return resolve({ ms: now - start, frozen })
            requestAnimationFrame(tick)
          }
          File.prototype.text = new Proxy(File.prototype.text, {
            apply(target, self, args) {
              start = performance.now()
              return Reflect.apply(target, self, args)
            },
          })
          requestAnimationFrame(tick)
        })
      })
      await chooser.setFiles(path)
      note('open', await page.evaluate(() => window.opening))

      const box = await page.locator('canvas').boundingBox()
      if (kind !== 'beam') {
        // Drag the last joint by one grid step, then let go.
        const view = fitView(project, box.width, box.height, HEADROOM[kind])
        const joint = project.joints.at(-1)
        const from = view.toPx(joint)
        const to = view.toPx({ x: joint.x + 0.5, y: joint.y })
        await page.mouse.move(box.x + from.x, box.y + from.y)
        await page.mouse.down()
        await page.evaluate(({ x, y }) => {
          window.drag = () => {
            const canvas = document.querySelector('canvas')
            const at = canvas.getBoundingClientRect()
            canvas.dispatchEvent(
              new PointerEvent('pointermove', { clientX: at.x + x, clientY: at.y + y, bubbles: true, pointerId: 1, isPrimary: true }),
            )
          }
        }, to)
        const stalled = new Promise((_, reject) => setTimeout(() => reject(new Error('no new answer after 60 s of dragging')), 60000).unref())
        note('drag step', await Promise.race([page.evaluate(timed, { act: 'drag', until: 'results' }), stalled]))
        await page.mouse.move(box.x + to.x, box.y + to.y)
        await page.mouse.up()
        // Letting go solves once more. Let that finish before timing anything else.
        await page.waitForTimeout(3000)
      }

      await page.evaluate(({ x, y }) => {
        window.hover = () =>
          document
            .querySelector('canvas')
            .dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true, pointerId: 1, isPrimary: true }))
      }, { x: box.x + box.width / 2, y: box.y + box.height / 2 })
      await page.evaluate(timed, { act: 'hover', until: 'frame' })
      note('hover', await page.evaluate(timed, { act: 'hover', until: 'frame' }))

      await page.evaluate(() => {
        window.how = () => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Show me how').click()
      })
      note('show me how', await page.evaluate(timed, { act: 'how', until: 'how' }))
    } catch (error) {
      out.stopped = error.message.split('\n')[0]
    }
    if (errors.length) out.errors = errors
    console.log(JSON.stringify(out))
    await page.close()
  }
}
await browser.close()
await server.close()
