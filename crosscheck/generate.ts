// Writes random beams, trusses and frames, each with the app's own answers:
//   node --import ./bench/ts.mjs crosscheck/generate.ts 1000 > cases.jsonl
import '../tests/setup'
import {
  frameValuesAt,
  solveBeam,
  solveFrame,
  solveTruss,
  valuesOn,
  type Beam,
  type Frame,
  type FrameLoad,
  type SupportType,
  type Truss,
} from '../src/solver'

let seed = Number(process.argv[3] ?? 20261227)
const random = (max: number) => ((seed = (seed * 16807) % 2147483647) / 2147483647) * max
const whole = (from: number, to: number) => from + Math.floor(random(to - from + 1))
const chance = (share: number) => random(1) < share
const pick = <T>(list: readonly T[]): T => list[Math.floor(random(list.length))]!
const round = (value: number, places = 3) => Number(value.toFixed(places))

/** Positions to compare at along a length, kept off the jumps at loads and supports. */
const stations = (length: number, jumps: number[]) =>
  [0.013, 0.137, 0.271, 0.419, 0.547, 0.683, 0.809, 0.937, 0.991].map((share) => {
    let x = share * length
    while (jumps.some((jump) => Math.abs(jump - x) < 1e-3)) x += 0.0021
    return x
  })

function randomBeam(): Beam {
  const length = round(3 + random(27), 2)
  const types: SupportType[] = ['pin', 'roller', 'fixed']
  const places = new Set<number>()
  for (let n = whole(1, 5); n > 0; n--) places.add(chance(0.3) ? pick([0, length]) : round(random(length), 2))
  const loads: Beam['loads'] = []
  for (let n = whole(1, 5); n > 0; n--) {
    const kind = whole(0, 2)
    if (kind === 0) loads.push({ type: 'point', x: round(random(length)), P: round(random(80) - 30) })
    if (kind === 1) loads.push({ type: 'moment', x: round(random(length)), M: round(random(60) - 30) })
    if (kind === 2) {
      const start = round(random(length * 0.8))
      loads.push({ type: 'udl', start, end: round(start + 0.1 + random(length - start - 0.1)), w: round(random(30) - 8) })
    }
  }
  return {
    length,
    E: pick([200, 70, 25]),
    I: round(2e-5 + random(5e-4), 7),
    supports: [...places].map((x) => ({ x, type: pick(types) })),
    loads,
  }
}

function randomTruss(): Truss {
  const panels = whole(1, 9)
  const joints: Truss['joints'] = []
  const members: Truss['members'] = []
  const joint = (name: string, x: number, y: number) =>
    joints.push({ name, x: round(x), y: round(y), support: null, right: 0, down: 0 })
  for (let n = 0; n <= panels; n++) {
    joint(`A${n + 2}`, n * 3 + random(0.9), random(0.9))
    joint(`B${n + 2}`, n * 3 + random(0.9), 2.5 + random(1.5))
    members.push({ from: `A${n + 2}`, to: `B${n + 2}` })
    if (n === 0) continue
    members.push({ from: `A${n + 1}`, to: `A${n + 2}` }, { from: `B${n + 1}`, to: `B${n + 2}` })
    const missing = chance(0.03)
    if (!missing) members.push(chance(0.5) ? { from: `A${n + 1}`, to: `B${n + 2}` } : { from: `B${n + 1}`, to: `A${n + 2}` })
    if (!missing && chance(0.2)) {
      const [last] = members.slice(-1)
      members.push(last!.from.startsWith('A') ? { from: `B${n + 1}`, to: `A${n + 2}` } : { from: `A${n + 1}`, to: `B${n + 2}` })
    }
  }
  joints[0]!.support = 'pin'
  joints.at(-2)!.support = pick(['roller', 'roller', 'pin'])
  if (chance(0.3)) joints[2 * whole(0, panels)]!.support ??= 'roller'
  for (const j of joints) {
    if (chance(0.5)) j.down = round(random(60) - 15)
    if (chance(0.2)) j.right = round(random(40) - 20)
  }
  return { E: 200, A: round(500 + random(6000), 1), joints, members }
}

function randomFrame(): Frame {
  const bays = whole(1, 4)
  const storeys = whole(1, 4)
  const lean = chance(0.5) ? 0 : 1
  const at = (i: number, level: number) => `${String.fromCharCode(65 + i)}${level + 2}`
  const joints: Frame['joints'] = []
  const members: Frame['members'] = []
  const loads: FrameLoad[][] = [[], []]
  const hinges = pick([0, 0, 0.1, 0.25])
  for (let level = 0; level <= storeys; level++) {
    for (let i = 0; i <= bays; i++) {
      joints.push({
        name: at(i, level),
        x: round(i * 5 + lean * random(1.5)),
        y: round(level * 3.5 + lean * random(1)),
        support: level > 0 ? null : pick(['fixed', 'fixed', 'pin', 'roller']),
      })
    }
  }
  const place = (name: string) => joints.find((joint) => joint.name === name)!
  const connect = (a: string, b: string) => {
    const [from, to] = chance(0.5) ? [a, b] : [b, a]
    members.push({ from, to, group: pick(['Columns', 'Beams']), releaseFrom: chance(hinges), releaseTo: chance(hinges) })
    const [p, q] = [place(from), place(to)]
    const length = Math.hypot(q.x - p.x, q.y - p.y)
    for (const own of loads) {
      if (chance(0.35)) own.push({ type: 'uniform', from, to, right: round(random(8) - 4), down: round(random(25) - 5) })
      for (let n = whole(0, 5) - 3; n > 0; n--) {
        own.push({ type: 'point', from, to, at: round(length * (0.05 + random(0.9))), right: round(random(30) - 15), down: round(random(50) - 10) })
      }
    }
  }
  for (let level = 1; level <= storeys; level++) {
    for (let i = 0; i <= bays; i++) connect(at(i, level - 1), at(i, level))
    for (let i = 0; i < bays; i++) {
      connect(at(i, level), at(i + 1, level))
      if (chance(0.15)) connect(at(i, level - 1), at(i + 1, level))
    }
  }
  for (const { name } of joints) {
    const isRigid = members.some((m) => (m.from === name && !m.releaseFrom) || (m.to === name && !m.releaseTo))
    for (const own of loads) {
      if (chance(0.3)) {
        own.push({ type: 'joint', joint: name, right: round(random(40) - 20), down: round(random(60) - 10), moment: isRigid ? round(random(30) - 15) : 0 })
      }
    }
  }
  return {
    joints,
    members,
    groups: [
      { name: 'Columns', E: 200, A: round(0.004 + random(0.02), 5), I: round(3e-5 + random(5e-4), 7) },
      { name: 'Beams', E: pick([200, 30]), A: round(0.004 + random(0.05), 5), I: round(3e-5 + random(9e-4), 7) },
    ],
    cases: [{ name: 'Case 1', loads: loads[0]! }, { name: 'Case 2', loads: loads[1]! }],
    combinations: [{ name: 'Both', factors: [1.5, round(random(3) - 1, 2)] }],
  }
}

const write = (item: object) => process.stdout.write(`${JSON.stringify(item)}\n`)
const count = Number(process.argv[2] ?? 1000)
for (let n = 0; n < count; n++) {
  const kind = (['beam', 'truss', 'frame', 'frame'] as const)[n % 4]!
  if (kind === 'beam') {
    const project = randomBeam()
    const result = solveBeam(project)
    if (!result.ok) {
      write({ n, kind, project, problem: result })
      continue
    }
    write({
      n,
      kind,
      project,
      reactions: result.reactions.map(({ x, force, moment }) => ({ x, up: force, moment })),
      stations: stations(project.length, result.segments.map((s) => s.x0)).map((x) => {
        const { V, M, y } = valuesOn(result, x).right
        return { x, V, M, y }
      }),
    })
  } else if (kind === 'truss') {
    const project = randomTruss()
    const result = solveTruss(project)
    if (!result.ok) {
      write({ n, kind, project, problem: result })
      continue
    }
    const { reactions, displacements, members } = result
    write({ n, kind, project, reactions, displacements, forces: members.map((member) => member.force) })
  } else {
    const project = randomFrame()
    const result = solveFrame(project, chance(0.5) ? { kind: 'combination', index: 0 } : { kind: 'case', index: 0 })
    if (!result.ok) {
      write({ n, kind, project, problem: result })
      continue
    }
    write({
      n,
      kind,
      project,
      loads: result.loads,
      reactions: result.reactions,
      displacements: result.movements,
      members: result.members.map((member) => ({
        start: member.start,
        end: member.end,
        stations: stations(member.length, member.segments.map((s) => s.x0)).map((x) => ({ x, ...frameValuesAt(member, x).right })),
      })),
    })
  }
}
