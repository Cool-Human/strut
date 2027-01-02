import { describe, expect, it } from 'vitest'
import { readStd } from '../src/std/read'
import { isStd, linesOf, reportOn, verdictOn } from '../src/std/report'
import { fileWith, SAMPLES } from './std-helpers'

const report = (contents: string) => reportOn(readStd(contents))

describe('the import report', () => {
  it('says what a whole file holds', () => {
    const found = report(SAMPLES['case-3']!)
    expect(found.contents).toEqual(['4 joints', '3 members', '1 section', '2 supports', '1 load case', '0 combinations'])
    expect(found.read.map(({ command }) => command)).toEqual([
      'STAAD PLANE', 'UNIT', 'JOINT COORDINATES', 'MEMBER INCIDENCES', 'MEMBER PROPERTY', 'CONSTANTS', 'SUPPORTS', 'LOAD',
      'MEMBER LOAD', 'PERFORM ANALYSIS', 'FINISH',
    ])
    expect([found.unsupported, found.mistakes, found.checks]).toEqual([[], [], []])
    expect(found.leftOut).toEqual([{ command: 'PRINT', text: 'It prints results.', lines: [21] }])
    expect(verdictOn(found)).toBe('Everything in this file that affects the answer was read.')
  })

  it('names each thing that stops it, with its line', () => {
    const found = report(fileWith({ model: 'MEMBER OFFSETS\n1 START 0.1 0 0\nMEMBER WOBBLE\n1 2', loads: 'MEMBER LOAD\n9 UNI GY -1' }))
    expect(found.unsupported).toEqual([
      { command: 'MEMBER OFFSET', text: 'Members that start away from their joints come in version 0.4. The line under it was not read.', lines: [14] },
      { command: 'MEMBER WOBBLE', text: 'The app does not know this, so it may change the answer. The line under it was not read.', lines: [16] },
    ])
    expect(found.mistakes).toEqual([{ command: 'MEMBER LOAD', text: 'There is no member 9.', lines: [20] }])
    expect(verdictOn(found)).toBe('Not solved. 3 things in this file could change the answer. Each is listed below.')
  })

  it('puts the same thing on several lines together', () => {
    const lines = Array.from({ length: 6 }, () => '1 LIN Y -1 -2').join('\n')
    const [finding, ...more] = report(fileWith({ loads: `MEMBER LOAD\n${lines}` })).unsupported
    expect(more).toEqual([])
    expect(finding!.lines).toEqual([17, 18, 19, 20, 21, 22])
    expect(linesOf(finding!)).toBe('Lines 17, 18, 19 and 3 more')
    expect(linesOf({ ...finding!, lines: [3, 8] })).toBe('Lines 3 and 8')
    expect(linesOf({ ...finding!, lines: [3] })).toBe('Line 3')
  })

  it('does not offer to solve a 3D file, or one of another type', () => {
    expect(verdictOn(report(SAMPLES['case-3']!.replace('PLANE', 'SPACE')))).toMatch(/^Not solved.*until version 0\.4/)
    expect(verdictOn(report(SAMPLES['case-3']!.replace('PLANE', 'FLOOR')))).toMatch(/^Not solved.*this one is FLOOR/)
  })

  // No command may go missing between the file and the report.
  it('accounts for every line that starts a command', () => {
    for (const contents of Object.values(SAMPLES)) {
      const { notes } = readStd(contents)
      const told = new Set(notes.map(({ line }) => line))
      let isInBlock = false
      contents.split('\n').forEach((text, n) => {
        const isCommand = /^[a-z]/i.test(text) && !/^(E|MATERIAL|ISOTROPIC|POISSON|DENSITY|ALPHA|DAMP|TYPE|STRENGTH)\b/i.test(text)
        if (isCommand && !isInBlock && !/^END/.test(text)) expect(told, `${n + 1}: ${text}`).toContain(n + 1)
        if (/^START/.test(text)) isInBlock = true
        if (/^END/.test(text)) isInBlock = false
      })
    }
  })

  it('knows a .std file by its name or by how it starts', () => {
    expect(isStd('Rack.STD', 'anything')).toBe(true)
    expect(isStd('rack.txt', '* mine\n\n  staad plane\n')).toBe(true)
    expect(isStd('rack.civ', '{"version":3}')).toBe(false)
  })
})
