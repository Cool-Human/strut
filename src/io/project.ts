// The .civ file format: JSON with a version number. Same units and signs as
// the solver's input.
import type { Beam, Load, Support } from '../solver'

export const FILE_VERSION = 1
export const FILE_EXTENSION = 'civ'

export type Opened = { ok: true; beam: Beam } | { ok: false; message: string }

/** Fields are always written in the same order, so equal beams give equal files. */
export function toFile(beam: Beam): string {
  return `${JSON.stringify({ version: FILE_VERSION, beam: readBeam(beam) ?? beam }, null, 2)}\n`
}

export function fromFile(contents: string): Opened {
  let data: unknown
  try {
    data = JSON.parse(contents)
  } catch {
    return { ok: false, message: 'This is not a S.T.R.U.T. file, or it is damaged.' }
  }
  if (!isRecord(data) || typeof data.version !== 'number') {
    return { ok: false, message: 'This is not a S.T.R.U.T. file.' }
  }
  if (data.version > FILE_VERSION) {
    return { ok: false, message: 'This file was made by a newer version of S.T.R.U.T. Update the app to open it.' }
  }
  const beam = readBeam(data.beam)
  return beam ? { ok: true, beam } : { ok: false, message: 'Part of this file is missing or damaged, so it was not opened.' }
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Copies only the fields we know. Anything missing or mistyped gives null. */
function readBeam(data: unknown): Beam | null {
  if (!isRecord(data) || !Array.isArray(data.supports) || !Array.isArray(data.loads)) return null
  const size = numbers(data, ['length', 'E', 'I'])
  const supports = data.supports.map(readSupport)
  const loads = data.loads.map(readLoad)
  if (!size || size.length <= 0 || size.E <= 0 || size.I <= 0) return null
  if (!supports.every((s) => s !== null) || !loads.every((l) => l !== null)) return null
  return { ...size, supports, loads }
}

function readSupport(data: unknown): Support | null {
  if (!isRecord(data)) return null
  const { type } = data
  if (type !== 'pin' && type !== 'roller' && type !== 'fixed') return null
  const at = numbers(data, ['x'])
  return at && { type, ...at }
}

function readLoad(data: unknown): Load | null {
  if (!isRecord(data)) return null
  switch (data.type) {
    case 'point': {
      const values = numbers(data, ['x', 'P'])
      return values && { type: 'point', ...values }
    }
    case 'moment': {
      const values = numbers(data, ['x', 'M'])
      return values && { type: 'moment', ...values }
    }
    case 'udl': {
      const values = numbers(data, ['start', 'end', 'w'])
      return values && { type: 'udl', ...values }
    }
    default:
      return null
  }
}

/** A joint's name, such as A or B2. */
export const isName = (value: unknown): value is string => typeof value === 'string' && /^[A-Z]\d*$/.test(value)

export function numbers<K extends string>(data: Record<string, unknown>, keys: K[]): Record<K, number> | null {
  const found = {} as Record<K, number>
  for (const key of keys) {
    const value = data[key]
    if (typeof value !== 'number' || !Number.isFinite(value)) return null
    found[key] = value
  }
  return found
}
