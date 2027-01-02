import { readStd, type StdFile } from '../src/std/read'

/** A whole PLANE file around some lines, 2 m long, with everything a member needs. */
export const fileWith = (parts: { start?: string; model?: string; loads?: string; after?: string } = {}) => `STAAD PLANE
UNIT METER KN
${parts.start ?? 'JOINT COORDINATES\n1 0 0 0; 2 2 0 0; 3 4 0 0\nMEMBER INCIDENCES\n1 1 2; 2 2 3'}
MEMBER PROPERTY
ALL PRIS AX 0.01 IZ 0.0001
CONSTANTS
E 200000000 ALL
DENSITY 77 ALL
SUPPORTS
1 FIXED
${parts.model ?? ''}
LOAD 1 FIRST
${parts.loads ?? 'JOINT LOAD\n2 FY -1'}
PERFORM ANALYSIS
${parts.after ?? ''}
FINISH
`

/** Reads a file that has nothing wrong with it. */
export function read(contents: string): StdFile {
  const file = readStd(contents)
  if (!file.isWhole) throw new Error(JSON.stringify(problemsIn(file)))
  return file
}

/** What stops a file being solved, as "line: command: reason". */
export const problemsIn = ({ notes }: StdFile) =>
  notes
    .filter(({ kind }) => kind === 'unsupported' || kind === 'mistake')
    .map(({ kind, line, command, text }) => `${line}: ${kind}: ${command}: ${text}`)

/** Every sample file of our own, by name. */
export const SAMPLES = Object.fromEntries(
  Object.entries(import.meta.glob<string>('./std/*.std', { query: '?raw', import: 'default', eager: true })).map(
    ([path, contents]) => [path.replace('./std/', '').replace('.std', ''), contents],
  ),
)
