# Phase 2A: Trusses

## Goal
A student draws a pin-jointed 2D truss, sees which members are in tension or
compression, and understands how the forces were found. This is the base for the
bridge playground (2B).

## In scope
- Choose Beam or Truss on the opening screen. Beams keep working as before.
- Joints snap to a grid and members connect two joints. Add, move and delete both.
- Supports at joints: pin (holds x and y), roller on a horizontal surface (holds y)
- Joint loads with horizontal and vertical parts
- Member forces and reactions, updated live
- Tension and compression shown by colour AND a label (T or C); zero-force
  members marked
- Deflected shape, scaled up and labelled as exaggerated
- "Show me how": method of joints, one joint at a time. If it cannot proceed
  (no joint with two or fewer unknowns, or an indeterminate truss), show the
  stiffness method steps.
- Solved examples, undo and redo, save and open, unsaved work warning
- Defaults: E = 200 GPa, A = 1000 mm², editable under Advanced, same for all members

## Out of scope
Frames, moving loads, budgets, failure or buckling, self-weight, inclined rollers,
loads along members, 3D.

## Conventions
- Tension positive, compression negative
- Load inputs: horizontal positive to the right, vertical positive downward
- Reactions positive to the right and upward

## Verification cases
Coordinates in m, forces in kN.

Triangle: A(0,0) pin, B(4,0) roller, C(2,1.5).

| # | Truss | Expected |
|---|---|---|
| 1 | Triangle, 12 down at C | Ay=6, By=6, AC=BC=-10, AB=+8 |
| 2 | Triangle, 6 to the right at C | Ax=-6, Ay=-2.25, By=2.25, AB=+3, AC=+3.75, BC=-3.75 |
| 3 | Bracket: A(0,0) pin, B(0,3) pin, C(4,0); members AC, BC; 9 down at C | BC=+15, AC=-12, Ax=12, Ay=0, Bx=-12, By=9 |
| 4 | A(0,0) pin, B(6,0) roller, D(3,0), C(3,2); members AD, DB, AC, CB, CD; 10 down at C | CD=0, AC=CB=-9.014, AD=DB=+7.5 |
| 5 | Truss of case 4, 10 down at D instead | CD=+10, AC=CB=-9.014, AD=DB=+7.5 |
| 6 | Indeterminate: pins P(-3,4), Q(0,4), R(3,4), each joined to J(0,0); 50.6 down at J | QJ=+25, PJ=RJ=+16, J moves 0.5 mm down |

Report as unstable, in plain words:
- A rectangle of four members with no diagonal, on a pin and a roller
- Two square panels on a pin and a roller, one with both diagonals and the other
  with none (the member count looks sufficient, but it is a mechanism)
- Two members in one straight line between two pins, loaded across at the middle joint

## Build order
1. Truss solver and verification tests
2. Drawing and editing
3. Forces, colours and deflected shape
4. "Show me how"
5. Save, open, examples

## Done when
All cases pass, all beam tests still pass, old `.civ` files still open, and a
first-time user builds and solves a triangle truss unaided.
