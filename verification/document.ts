// Writes VERIFICATION.md from the problems and the app's present answers.
import { allProblems, type Problem, type Row } from './problems'

const fixed3 = (value: number) => (Math.abs(value) < 5e-4 ? '0.000' : value.toFixed(3).replace('-', '−'))
const difference = ({ hand, app }: Row) => {
  if (hand === null) return ''
  // Against zero there is no percentage, so the difference itself is given.
  return hand === 0 ? fixed3(app) : `${Math.abs((100 * (app - hand)) / hand).toFixed(3)}%`
}

const problem = ({ id, title, given, working, rows }: Problem) => `### ${id}. ${title}

${given.map((line) => `- ${line}`).join('\n')}

By hand:

${working.map((line) => `- ${line}`).join('\n')}

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
${rows.map((row) => `| ${row.what} | ${row.unit} | ${row.hand === null ? '' : fixed3(row.hand)} | ${fixed3(row.app)} | ${difference(row)} | |`).join('\n')}
`

export function verificationDocument(): string {
  const { beams, trusses, frames, refusals } = allProblems()
  const all = [...beams, ...trusses, ...frames]
  return `# Verification

${all.length} problems to check the app against hand calculation and another program. The STAAD column is
empty: **no comparison with STAAD has been made yet.**

The hand values come from formulas or equilibrium. The app column is written by
\`npm run verification\`, and a test fails if this file falls out of step with the app.

## Before you compare

- The app is linear elastic, first order. It ignores shear deformation and self-weight, so leave
  self-weight out.
- E = 200 GPa throughout. Section properties are given with each group.
- Moments in tables are positive when the member sags, or for a member read left to right, when
  the underside is in tension. A vertical member is read from the bottom, with tension on the
  right positive. Other programs use other signs, so compare sizes and check which side is in
  tension.
- Axial force is positive in tension.
- Uniform loads on sloping members are per metre of member, not per metre across.
- In STAAD, a plane frame, a member hinge about the local z axis, and a roller that is free to move
  sideways and to turn should match these. None of this has been run in STAAD, so check it in your version.

## Beams

I = 1 × 10⁻⁴ m⁴, so EI = 20,000 kN·m².

${beams.map(problem).join('\n')}
## Trusses

A = 1,000 mm², so EA = 200,000 kN. All joints are pinned.

${trusses.map(problem).join('\n')}
## Frames

I = 1 × 10⁻⁴ m⁴ unless a problem says otherwise. The formulas for F5 to F8 ignore members changing
length, so those use a large area, A = 1 m². What is left of that effect is the small difference shown.

${frames.map(problem).join('\n')}
## Structures the app must refuse

These cannot stand. The app must give a reason and no numbers.

| Structure | What the app says |
|---|---|
${refusals.map(({ what, says }) => `| ${what} | ${says} |`).join('\n')}
`
}
