// Trusses in .civ files. They need file version 2. Beams are still written as
// version 1, so older copies of the app can open them.
import type { Bar, Beam, Frame, Joint, Truss } from '../solver'
import { FRAME_FILE_VERSION, NEWER_FRAME_FILE_VERSION, readFrame } from './frameFile'
import { fromFile, isName, isRecord, numbers } from './project'

export const TRUSS_FILE_VERSION = 2

export type OpenedProject =
  | { ok: true; kind: 'beam'; beam: Beam }
  | { ok: true; kind: 'truss'; truss: Truss }
  | { ok: true; kind: 'frame'; frame: Frame }
  | { ok: false; message: string }

export function trussToFile(truss: Truss): string {
  return `${JSON.stringify({ version: TRUSS_FILE_VERSION, truss: readTruss(truss) ?? truss }, null, 2)}\n`
}

const DAMAGED = 'Part of this file is missing or damaged, so it was not opened.'

export function openProject(contents: string): OpenedProject {
  const data = parse(contents)
  if (isRecord(data) && data.version === TRUSS_FILE_VERSION && 'truss' in data) {
    const truss = readTruss(data.truss)
    return truss ? { ok: true, kind: 'truss', truss } : { ok: false, message: DAMAGED }
  }
  const isFrame = (version: unknown) => version === FRAME_FILE_VERSION || version === NEWER_FRAME_FILE_VERSION
  if (isRecord(data) && isFrame(data.version) && 'frame' in data) {
    const frame = readFrame(data.frame)
    return frame ? { ok: true, kind: 'frame', frame } : { ok: false, message: DAMAGED }
  }
  const opened = fromFile(contents)
  return opened.ok ? { ...opened, kind: 'beam' } : opened
}

function parse(contents: string): unknown {
  try {
    return JSON.parse(contents)
  } catch {
    return null
  }
}

/** Copies only the fields we know. Anything missing or mistyped gives null. */
function readTruss(data: unknown): Truss | null {
  if (!isRecord(data) || !Array.isArray(data.joints) || !Array.isArray(data.members)) return null
  const size = numbers(data, ['E', 'A'])
  const joints = data.joints.map(readJoint)
  const members = data.members.map(readBar)
  if (!size || size.E <= 0 || size.A <= 0) return null
  if (!joints.every((j) => j !== null) || !members.every((m) => m !== null)) return null

  // The app looks joints up by name, so names must be unique and members whole.
  const names = new Set(joints.map((joint) => joint.name))
  if (names.size < joints.length) return null
  if (!members.every(({ from, to }) => from !== to && names.has(from) && names.has(to))) return null
  return { ...size, joints, members }
}

function readJoint(data: unknown): Joint | null {
  if (!isRecord(data) || !isName(data.name)) return null
  const { name, support } = data
  if (support !== null && support !== 'pin' && support !== 'roller') return null
  const place = numbers(data, ['x', 'y'])
  const load = numbers(data, ['right', 'down'])
  return place && load && { name, ...place, support, ...load }
}

const readBar = (data: unknown): Bar | null =>
  isRecord(data) && isName(data.from) && isName(data.to) ? { from: data.from, to: data.to } : null
