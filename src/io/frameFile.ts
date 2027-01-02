// Frames in .civ files. They need file version 3, or 4 for loads on part of a
// member, moments on a member and named members. Other frames stay at 3, so
// older copies of the app can open them.
import type { Combination, Frame, FrameBar, FrameJoint, FrameLoad, LoadCase, MemberGroup } from '../solver'
import { isName, isRecord, numbers } from './project'

export const FRAME_FILE_VERSION = 3
export const NEWER_FRAME_FILE_VERSION = 4

export function frameToFile(frame: Frame): string {
  const isNewer =
    frame.members.some((bar) => bar.name !== undefined) ||
    frame.cases.some(({ loads }) => loads.some(({ type }) => type === 'part' || type === 'moment'))
  const version = isNewer ? NEWER_FRAME_FILE_VERSION : FRAME_FILE_VERSION
  return `${JSON.stringify({ version, frame: readFrame(frame) ?? frame }, null, 2)}\n`
}

/** Copies only the fields we know. Anything missing or mistyped gives null. */
export function readFrame(data: unknown): Frame | null {
  if (!isRecord(data)) return null
  const joints = readAll(data.joints, readJoint)
  const members = readAll(data.members, readBar)
  const groups = readAll(data.groups, readGroup)
  const cases = readAll(data.cases, readCase)
  const combinations = readAll(data.combinations, readCombination)
  if (!joints || !members || !groups || !cases || !combinations) return null
  if (groups.length === 0 || cases.length === 0) return null

  // The app looks things up by name. Cases and combinations share one list on screen.
  if (hasRepeats(joints) || hasRepeats(groups) || hasRepeats([...cases, ...combinations])) return null
  if (hasRepeats(members.flatMap(({ name }) => (name === undefined ? [] : [{ name }])))) return null
  if (!combinations.every(({ factors }) => factors.length === cases.length)) return null

  const places = new Set(joints.map((joint) => joint.name))
  const groupNames = new Set(groups.map((group) => group.name))
  const isWhole = ({ from, to, group }: FrameBar) =>
    from !== to && places.has(from) && places.has(to) && groupNames.has(group)
  if (!members.every(isWhole)) return null

  // Looked up, so no load searches every member. Names hold no spaces.
  const ends = new Set(members.map(({ from, to }) => `${from} ${to}`))
  const isOnSomething = (load: FrameLoad) => {
    if (load.type === 'joint') return places.has(load.joint)
    // A load names its member's ends in the member's own order, or the app cannot show it.
    // Its distance along may be wrong: the app says so, and work saved half-typed must open.
    return ends.has(`${load.from} ${load.to}`)
  }
  if (!cases.every(({ loads }) => loads.every(isOnSomething))) return null
  return { joints, members, groups, cases, combinations }
}

/** Every item of a list, or null if it is not a list or any item is bad. */
function readAll<T>(data: unknown, read: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(data)) return null
  const items = data.map(read)
  return items.every((item) => item !== null) ? (items as T[]) : null
}

const hasRepeats = (items: { name: string }[]) => new Set(items.map((item) => item.name)).size < items.length

/** Groups, cases and combinations have names the user types. */
const isTitle = (value: unknown): value is string => typeof value === 'string' && value !== ''

function readJoint(data: unknown): FrameJoint | null {
  if (!isRecord(data) || !isName(data.name)) return null
  const { name, support } = data
  if (support !== null && support !== 'pin' && support !== 'roller' && support !== 'fixed') return null
  const place = numbers(data, ['x', 'y'])
  return place && { name, ...place, support }
}

function readBar(data: unknown): FrameBar | null {
  if (!isRecord(data)) return null
  const { from, to, group, releaseFrom, releaseTo, name } = data
  if (!isName(from) || !isName(to) || !isTitle(group)) return null
  if (typeof releaseFrom !== 'boolean' || typeof releaseTo !== 'boolean') return null
  if (name !== undefined && !isTitle(name)) return null
  return { from, to, group, releaseFrom, releaseTo, ...(name !== undefined && { name }) }
}

function readGroup(data: unknown): MemberGroup | null {
  if (!isRecord(data) || !isTitle(data.name)) return null
  const section = numbers(data, ['E', 'A', 'I'])
  if (!section || section.E <= 0 || section.A <= 0 || section.I <= 0) return null
  return { name: data.name, ...section }
}

function readCase(data: unknown): LoadCase | null {
  if (!isRecord(data) || !isTitle(data.name)) return null
  const loads = readAll(data.loads, readLoad)
  return loads && { name: data.name, loads }
}

function readCombination(data: unknown): Combination | null {
  if (!isRecord(data) || !isTitle(data.name)) return null
  const factors = readAll(data.factors, (f) => (typeof f === 'number' && Number.isFinite(f) ? f : null))
  return factors && { name: data.name, factors }
}

function readLoad(data: unknown): FrameLoad | null {
  if (!isRecord(data)) return null
  const { type, joint, from, to } = data
  if (type === 'joint') {
    const size = numbers(data, ['right', 'down', 'moment'])
    return isName(joint) && size ? { type, joint, ...size } : null
  }
  if (!isName(from) || !isName(to)) return null
  if (type === 'point') {
    const values = numbers(data, ['at', 'right', 'down'])
    return values && { type, from, to, ...values }
  }
  if (type === 'uniform') {
    const size = numbers(data, ['right', 'down'])
    return size && { type, from, to, ...size }
  }
  if (type === 'part') {
    const values = numbers(data, ['start', 'end', 'right', 'down'])
    return values && { type, from, to, ...values }
  }
  if (type === 'moment') {
    const values = numbers(data, ['at', 'moment'])
    return values && { type, from, to, ...values }
  }
  return null
}
