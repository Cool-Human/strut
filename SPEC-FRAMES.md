# 2D Frames

## Goal
A practising structural engineer models a steel pipe rack or conveyor support
frame, and reads reactions, axial force, shear, moment and deflection for each load
case and combination. A student can use the same screen and see how the answer was
found. Keep it simple.

Users: structural engineers working to Indian codes, and students.

## In scope
- Frame mode beside Beam and Truss, which keep working as before
- Joints on a grid, joined by members at any angle
- Supports at joints: pin, roller on a horizontal surface, fixed
- Joints are rigid. Either end of any member can be released (a hinge)
- Joint loads: horizontal and vertical forces, and moments
- Member loads: point loads, and uniform loads over the whole member
- Named load cases, and named combinations with factors typed by the user. No IS code
  factors are built in
- E, A and I for each member group
- Axial force, shear, bending moment and deflected shape
- Reactions, values on hover, and largest values
- "Show me how": the stiffness method, step by step
- Solved examples: portal, pipe rack bent, braced conveyor trestle
- Undo, redo, save, open, and the unsaved work warning

## Out of scope
Design checks, section library, 3D, self-weight, P-delta, dynamics.

## Conventions
- E in GPa, A in m², I in m⁴
- Forces positive to the right and downward for loads, to the right and upward for
  reactions. Moments positive anticlockwise
- Uniform loads are per metre of member, not per metre across
- Tension positive
- Each member is read from its left end, or from the bottom if it is vertical. Shear
  is positive when the force on the part already passed acts towards the member's
  upper side (its left side if vertical). Moment is positive with tension on the
  underside (the right side if vertical)
- Moment diagrams are drawn on the tension side

## Verification cases
E = 200 GPa, I = 1e-4 m⁴ and A = 1 m² unless stated. Lengths in m, forces in kN,
moments in kN·m. Tolerance 0.1%.

| # | Frame | Expected |
|---|---|---|
| 1 | Cantilever column, H=3, fixed base, 10 sideways at the top, EI=10000 kN·m² | Shear 10, base moment 30, sway 9 mm |
| 2 | Column, H=3, 100 down, A=0.01 | Shortening 0.15 mm |
| 3 | Portal, height 4, span 6, 10 kN/m on the beam, pinned bases | Vertical 30 each, horizontal 5.192, knee 20.77, midspan 24.23 |
| 4 | Same, fixed bases | Horizontal 8.438, base 11.25, knee 22.5, midspan 22.5 |
| 5 | Pinned portal, 12 sideways at a knee | Horizontal 6 each, vertical 8 up and 8 down, knee moments 24 |
| 6 | The SPEC-2A.md truss cases as frames with every member end released | The same member forces |

Unstable frames are reported in plain words, with no numbers.

## Build order
1. Solver and verification tests
2. Drawing and editing
3. Load cases and combinations
4. Diagrams, hover and largest values
5. "Show me how"
6. Save, open, examples

## Done when
All cases pass, all beam and truss tests still pass, old `.civ` files still open, and
an engineer can model a pipe rack bent with two load cases and a combination.
