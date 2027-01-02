import { describe, expect, it } from 'vitest'
import { frameToFile } from '../src/io/frameFile'
import { openProject } from '../src/io/trussFile'
import { FRAME_EXAMPLES } from '../src/ui/frameExamples'
import { areaInCm2, areaInM2, inertiaInCm4, inertiaInM4 } from '../src/ui/sectionUnits'

describe('section units', () => {
  it('changes m² to cm² and m⁴ to cm⁴', () => {
    // 1 m = 100 cm, so 1 m² = 100² cm² and 1 m⁴ = 100⁴ cm⁴.
    expect(areaInCm2(0.0075)).toBe(75)
    expect(inertiaInCm4(1.2e-4)).toBe(12000)
    expect(areaInM2(75)).toBe(0.0075)
    expect(inertiaInM4(12000)).toBe(1.2e-4)
  })

  it('shows a clean number and keeps exactly what was typed', () => {
    for (let n = 1; n < 20000; n += 7) {
      const typed = n / 10
      expect(areaInCm2(areaInM2(typed))).toBe(typed)
      expect(inertiaInCm4(inertiaInM4(typed))).toBe(typed)
    }
  })

  it('opens an old file with the same values, and writes them the same', () => {
    // As version 0.2.0 wrote it: A = 0.0075 m² and I = 0.00012 m⁴.
    const old = `{
  "version": 3,
  "frame": {
    "joints": [
      { "name": "A", "x": 0, "y": 0, "support": "fixed" },
      { "name": "B", "x": 0, "y": 3, "support": null }
    ],
    "members": [
      { "from": "A", "to": "B", "group": "Columns", "releaseFrom": false, "releaseTo": false }
    ],
    "groups": [{ "name": "Columns", "E": 200, "A": 0.0075, "I": 0.00012 }],
    "cases": [{ "name": "Case 1", "loads": [] }],
    "combinations": []
  }
}`
    const opened = openProject(old)
    if (!opened.ok || opened.kind !== 'frame') throw new Error('did not open')
    expect(opened.frame.groups).toEqual([{ name: 'Columns', E: 200, A: 0.0075, I: 0.00012 }])
    expect(JSON.parse(frameToFile(opened.frame))).toEqual(JSON.parse(old))
  })

  it('does not change a section by showing it', () => {
    for (const { project } of FRAME_EXAMPLES) {
      for (const { A, I } of project.groups) {
        expect(areaInM2(areaInCm2(A))).toBe(A)
        expect(inertiaInM4(inertiaInCm4(I))).toBe(I)
      }
    }
  })
})
