import { describe, expect, it } from 'vitest'
import { verificationDocument } from '../verification/document'
import { allProblems } from '../verification/problems'
import file from '../VERIFICATION.md?raw'

const { beams, trusses, frames } = allProblems()

describe('VERIFICATION.md', () => {
  it.each([...beams, ...trusses, ...frames])('$id: the app matches the hand calculation', ({ rows, isClose }) => {
    for (const { what, unit, hand, app } of rows) {
      if (hand === null) continue
      // Judged against the largest of its kind, as a small value may be the difference of two large ones.
      const largest = Math.max(...rows.filter((row) => row.unit === unit).map((row) => Math.abs(row.app)))
      expect({ what, isRight: Math.abs(app - hand) <= (isClose ? 1e-4 : 1e-9) * largest, app, hand }).toMatchObject({ isRight: true })
    }
  })

  it('is in step with the app', () => {
    // Windows may check the file out with its own line ends.
    expect(file.replace(/\r\n/g, '\n')).toBe(verificationDocument())
  })
})
