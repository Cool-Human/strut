import { describe, expect, it } from 'vitest'
import { fromFile, toFile } from '../src/io/project'
import { solveBeam } from '../src/solver'
import type { Beam } from '../src/solver'
import { EXAMPLES } from '../src/ui/examples'
import { beam, fixed, moment, pin, point, roller, udl } from './helpers'

const messy = beam(7.3, [fixed(0), roller(3.1), pin(7.3)], [point(1.234567, -4), udl(0.1, 2.7, 1 / 3), moment(5, -9)], 7e-5)

describe('.civ files', () => {
  it.each<[string, Beam]>([['an awkward beam', messy], ...EXAMPLES.map(({ name, beam }): [string, Beam] => [name, beam])])(
    'reopens identically: %s',
    (_, original) => {
      const opened = fromFile(toFile(original))
      expect(opened).toEqual({ ok: true, beam: original })
      if (opened.ok) expect(toFile(opened.beam)).toBe(toFile(original))
    },
  )

  it('carries a version number', () => {
    expect(JSON.parse(toFile(messy)).version).toBe(1)
  })

  const file = (change: object) => JSON.stringify({ version: 1, beam: { ...messy, ...change } })
  it.each([
    ['not JSON', 'hello', /not a S\.T\.R\.U\.T\. file/],
    ['other JSON', '[1, 2]', /not a S\.T\.R\.U\.T\. file/],
    ['a newer version', JSON.stringify({ version: 2 }), /newer version/],
    ['no beam', JSON.stringify({ version: 1 }), /damaged/],
    ['a bad length', file({ length: 'six' }), /damaged/],
    ['an unknown support', file({ supports: [{ type: 'spring', x: 0 }] }), /damaged/],
    ['a load without a size', file({ loads: [{ type: 'point', x: 1 }] }), /damaged/],
  ])('explains why it cannot open %s', (_, contents, words) => {
    expect(fromFile(contents)).toEqual({ ok: false, message: expect.stringMatching(words) })
  })
})

it('every example solves', () => {
  for (const example of EXAMPLES) expect(solveBeam(example.beam).ok).toBe(true)
})
