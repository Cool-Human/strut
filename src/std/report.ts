// Sums up what the reader found, for the person who opened the file.
import type { Note, StdFile } from './read'

/** Notes that say the same thing, with every line they apply to. */
export interface Finding {
  command: string
  text: string
  lines: number[]
}

export interface StdReport {
  title: string
  type: string
  /** What is in the model, such as "3 members". */
  contents: string[]
  /** What stops it being solved: first what is not supported, then mistakes. */
  unsupported: Finding[]
  mistakes: Finding[]
  /** Read, but may explain a difference. */
  checks: Finding[]
  leftOut: Finding[]
  /** Commands read, in the order of the file. */
  read: Finding[]
}

const counted = (count: number, one: string, many = `${one}s`) => `${count.toLocaleString('en-GB')} ${count === 1 ? one : many}`

export function reportOn({ model, notes }: Pick<StdFile, 'model' | 'notes'>): StdReport {
  const { joints, members, supports, cases, combinations } = model
  const sections = new Set(members.map(({ section }) => JSON.stringify(section)))
  sections.delete('null')
  return {
    title: model.title,
    type: model.type,
    contents: [
      counted(joints.length, 'joint'),
      counted(members.length, 'member'),
      counted(sections.size, 'section'),
      counted(supports.length, 'support'),
      counted(cases.length, 'load case'),
      counted(combinations.length, 'combination'),
    ],
    unsupported: gather(notes, 'unsupported'),
    mistakes: gather(notes, 'mistake'),
    checks: gather(notes, 'check'),
    leftOut: gather(notes, 'left out'),
    read: gather(notes, 'read'),
  }
}

/** The notes of one kind, with repeats put together at the first of them. */
function gather(notes: Note[], kind: Note['kind']): Finding[] {
  const found = new Map<string, Finding>()
  for (const note of notes) {
    if (note.kind !== kind) continue
    const key = `${note.command}\n${note.text}`
    const same = found.get(key)
    if (!same) found.set(key, { command: note.command, text: note.text, lines: [note.line] })
    else if (same.lines.at(-1) !== note.line) same.lines.push(note.line)
  }
  return [...found.values()]
}

/** "Line 5", "Lines 5 and 9" or "Lines 5, 9, 12 and 40 more". */
export function linesOf({ lines }: Finding): string {
  if (lines.length === 1) return `Line ${lines[0]}`
  if (lines.length <= 4) return `Lines ${lines.slice(0, -1).join(', ')} and ${lines.at(-1)}`
  return `Lines ${lines.slice(0, 3).join(', ')} and ${lines.length - 3} more`
}

/** Whether a file is a .std file, by its name or by how it starts. */
export const isStd = (name: string, contents: string) =>
  /\.std$/i.test(name) || /^\uFEFF?(\s|\*[^\n]*\n)*STAAD\s/i.test(contents)

/** One or two sentences on what can be done with the file. */
export function verdictOn({ type, unsupported, mistakes }: StdReport): string {
  const stops = unsupported.length + mistakes.length
  if (stops > 0) {
    return stops === 1
      ? 'Not solved. One thing in this file could change the answer. It is listed below.'
      : `Not solved. ${stops} things in this file could change the answer. Each is listed below.`
  }
  if (type === 'SPACE') return 'Not solved. The whole file was read, but 3D models cannot be solved until version 0.4.'
  if (type !== 'PLANE') return `Not solved. Only PLANE files can be solved, and this one is ${type}.`
  return 'Everything in this file that affects the answer was read.'
}
