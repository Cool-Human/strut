import { describe, expect, it } from 'vitest'
import { toFile } from '../src/io/project'
import { openProject, trussToFile } from '../src/io/trussFile'
import type { Truss } from '../src/solver'
import { EXAMPLES } from '../src/ui/examples'
import { TRUSS_EXAMPLES } from '../src/ui/trussExamples'
import { bar, load, pin, roller, truss } from './truss-helpers'

const messy: Truss = {
  ...truss([pin('A', -1.234567, 0.1), roller('C', 4, 1 / 3), load('B2', 2, 1.5, -3.3, 0.7)], [bar('A', 'B2'), bar('C', 'A')]),
  E: 70,
  A: 812.5,
}

describe('truss .civ files', () => {
  it.each<[string, Truss]>([
    ['an unfinished truss', messy],
    ...TRUSS_EXAMPLES.map(({ name, project }): [string, Truss] => [name, project]),
  ])('reopens identically: %s', (_, original) => {
    const contents = trussToFile(original)
    expect(JSON.parse(contents).version).toBe(2)
    const opened = openProject(contents)
    expect(opened).toEqual({ ok: true, kind: 'truss', truss: original })
    if (opened.ok && opened.kind === 'truss') expect(trussToFile(opened.truss)).toBe(contents)
  })

  it('still opens beam files from version 1', () => {
    // Written by hand to the version 1 format, fields in the old order.
    const old = `{"version":1,"beam":{"length":6,"E":200,"I":0.0001,"supports":[{"type":"pin","x":0},{"type":"roller","x":6}],"loads":[{"type":"point","x":3,"P":12},{"type":"udl","start":1,"end":2,"w":4},{"type":"moment","x":5,"M":-3}]}}`
    expect(openProject(old)).toEqual({ ok: true, kind: 'beam', beam: JSON.parse(old).beam })
    for (const { beam } of EXAMPLES) {
      expect(JSON.parse(toFile(beam)).version).toBe(1)
      expect(openProject(toFile(beam))).toEqual({ ok: true, kind: 'beam', beam })
    }
  })

  const file = (change: object) => JSON.stringify({ version: 2, truss: { ...messy, ...change } })
  it.each([
    ['not JSON', 'hello', /not a S\.T\.R\.U\.T\. file/],
    ['a newer version', JSON.stringify({ version: 3, truss: messy }), /newer version/],
    ['no joints', file({ joints: undefined }), /damaged/],
    ['a bad position', file({ joints: [{ ...pin('A', 0, 0), x: '0' }] }), /damaged/],
    ['an unknown support', file({ joints: [{ ...pin('A', 0, 0), support: 'fixed' }], members: [] }), /damaged/],
    ['two joints with one name', file({ joints: [pin('A', 0, 0), pin('A', 1, 0)], members: [] }), /damaged/],
    ['a member to nowhere', file({ members: [bar('A', 'Z')] }), /damaged/],
    ['no area', file({ A: 0 }), /damaged/],
  ])('explains why it cannot open %s', (_, contents, words) => {
    expect(openProject(contents)).toEqual({ ok: false, message: expect.stringMatching(words) })
  })
})
