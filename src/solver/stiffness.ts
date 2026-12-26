import { fixedEndForces } from './fixedEnd'
import { solveLinear } from './linear'
import type { Model, StiffnessWorking } from './types'

/** Euler-Bernoulli stiffness for [vi, θi, vj, θj]. */
export function memberStiffness(EI: number, L: number): number[][] {
  const a = (12 * EI) / L ** 3
  const b = (6 * EI) / L ** 2
  const c = (4 * EI) / L
  const d = (2 * EI) / L
  return [
    [a, b, -a, b],
    [b, c, -b, d],
    [-a, -b, a, -b],
    [b, d, -b, c],
  ]
}

/** Direct stiffness method. Returns null if the structure is a mechanism. */
export function solveModel(model: Model): StiffnessWorking | null {
  const size = model.nodes.length * 2
  const K = Array.from({ length: size }, () => new Array<number>(size).fill(0))
  const F = new Array<number>(size).fill(0)

  for (const member of model.members) {
    const dofs = [2 * member.i, 2 * member.i + 1, 2 * member.j, 2 * member.j + 1]
    const k = memberStiffness(member.EI, member.length)
    dofs.forEach((row, r) => dofs.forEach((col, c) => (K[row]![col]! += k[r]![c]!)))
    for (const load of member.loads) {
      const fixed = fixedEndForces(load, member.length)
      dofs.forEach((row, r) => (F[row]! -= fixed[r]!))
    }
  }

  const free = model.nodes.flatMap((node, n) => [
    ...(node.restraints.uy ? [] : [2 * n]),
    ...(node.restraints.rz ? [] : [2 * n + 1]),
  ])
  const solved = solveLinear(
    free.map((r) => free.map((c) => K[r]![c]!)),
    free.map((r) => F[r]!),
  )
  if (!solved.ok) return null

  const displacements = new Array<number>(size).fill(0)
  free.forEach((dof, n) => (displacements[dof] = solved.x[n]!))
  const reactions = K.map((row, r) =>
    free.includes(r) ? 0 : row.reduce((sum, k, c) => sum + k * displacements[c]!, 0) - F[r]!,
  )
  return { K, F, free, displacements, reactions }
}
