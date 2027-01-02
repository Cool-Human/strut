// Length and force units, as the number of metres or kilonewtons in one.
import { is } from './lines'

const INCH = 0.0254
/** One pound of force, by definition: 0.45359237 kg × 9.80665 m/s². */
const POUND = 4.4482216152605e-3
/** One kilogram of force. */
const KG = 9.80665e-3

const LENGTHS: [string[], number][] = [
  [['INCHES'], INCH],
  [['FEET', 'FOOT', 'FT'], 12 * INCH],
  [['CM'], 0.01],
  [['METERS', 'METRES'], 1],
  [['MMS', 'MM'], 0.001],
  [['DME'], 10],
  [['KM'], 1000],
]
const FORCES: [string[], number][] = [
  [['KIPS'], 1000 * POUND],
  [['POUNDS'], POUND],
  [['KG'], KG],
  [['MTONS'], 1000 * KG],
  [['NEWTONS'], 0.001],
  [['DNS', 'DN'], 0.01],
  [['KNS', 'KN'], 1],
  [['MNS', 'MN'], 1000],
]

export interface Units {
  /** Metres in one unit of length. */
  length: number
  /** Kilonewtons in one unit of force. */
  force: number
}

/** What a file without a UNIT command means. */
export const DEFAULT_UNITS: Units = { length: 12 * INCH, force: 1000 * POUND }

const find = (word: string, units: [string[], number][]) => units.find(([names]) => is(word, ...names))?.[1]

/** The units after a UNIT command, or the word it does not know. */
export function changeUnits(units: Units, words: string[]): Units | string {
  if (words.length === 0) return 'nothing'
  let next = units
  for (const word of words) {
    const length = find(word, LENGTHS)
    const force = find(word, FORCES)
    if (length !== undefined) next = { ...next, length }
    else if (force !== undefined) next = { ...next, force }
    else return word
  }
  return next
}
