# Verification

19 problems to check the app against hand calculation and another program. The STAAD column is
empty: **no comparison with STAAD has been made yet.**

The hand values come from formulas or equilibrium. The app column is written by
`npm run verification`, and a test fails if this file falls out of step with the app.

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

### B1. Simply supported beam, point load

- Span 6 m, pin at 0, roller at 6 m.
- 12 kN down at 2 m.

By hand:

- R at 0 = 12 × 4 / 6 = 8. R at 6 = 12 × 2 / 6 = 4.
- M under the load = 8 × 2 = 16.
- Largest deflection = P a (L² − a²)^1.5 / (9√3 L EI) with a = 2, at L − √((L² − a²)/3) from the pin.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| Reaction at 0 | kN | 8.000 | 8.000 | 0.000% | |
| Reaction at 6 m | kN | 4.000 | 4.000 | 0.000% | |
| Moment at 2 m | kN·m | 16.000 | 16.000 | 0.000% | |
| Largest deflection, down | mm | 2.322 | 2.322 | 0.000% | |
| Where it is | m | 2.734 | 2.734 | 0.000% | |

### B2. Simply supported beam, uniform load

- Span 8 m, pin at 0, roller at 8 m.
- 15 kN/m down along the whole beam.

By hand:

- R = wL/2 = 60. M = wL²/8 = 120. Deflection = 5wL⁴/384EI.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| Each reaction | kN | 60.000 | 60.000 | 0.000% | |
| Moment at midspan | kN·m | 120.000 | 120.000 | 0.000% | |
| Deflection at midspan, down | mm | 40.000 | 40.000 | 0.000% | |

### B3. Overhanging beam

- Length 8 m, pin at 0, roller at 6 m, free end at 8 m.
- 10 kN/m down along the whole beam.

By hand:

- Moments about 0: R at 6 = 80 × 4 / 6 = 53.333. R at 0 = 80 − 53.333 = 26.667.
- M over the roller = −10 × 2² / 2 = −20.
- Shear is zero at 26.667 / 10 = 2.667 m, where M = 26.667² / (2 × 10) = 35.556.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| Reaction at 0 | kN | 26.667 | 26.667 | 0.000% | |
| Reaction at 6 m | kN | 53.333 | 53.333 | 0.000% | |
| Largest sagging moment | kN·m | 35.556 | 35.556 | 0.000% | |
| Where it is | m | 2.667 | 2.667 | 0.000% | |
| Moment at 6 m | kN·m | −20.000 | −20.000 | 0.000% | |

### B4. Beam fixed at both ends

- Span 6 m, fixed at 0 and 6 m.
- 20 kN/m down along the whole beam.

By hand:

- End moment = −wL²/12 = −60. Midspan = wL²/24 = 30. Deflection = wL⁴/384EI.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| Each reaction | kN | 60.000 | 60.000 | 0.000% | |
| Moment at each end | kN·m | −60.000 | −60.000 | 0.000% | |
| Moment at midspan | kN·m | 30.000 | 30.000 | 0.000% | |
| Deflection at midspan, down | mm | 3.375 | 3.375 | 0.000% | |

### B5. Propped cantilever

- Span 5 m, fixed at 0, roller at 5 m.
- 30 kN down at 3 m.

By hand:

- R at 5 = P a² (3L − a) / 2L³ = 30 × 9 × 12 / 250 = 12.96. R at 0 = 30 − 12.96 = 17.04.
- M at 0 = 12.96 × 5 − 30 × 3 = −25.2. M under the load = 12.96 × 2 = 25.92.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| Reaction at 0 | kN | 17.040 | 17.040 | 0.000% | |
| Reaction at 5 m | kN | 12.960 | 12.960 | 0.000% | |
| Moment at 0 | kN·m | −25.200 | −25.200 | 0.000% | |
| Moment at 3 m | kN·m | 25.920 | 25.920 | 0.000% | |

### B6. Two equal spans, one loaded

- Length 10 m, pin at 0, rollers at 5 m and 10 m.
- 24 kN/m down from 0 to 5 m.

By hand:

- Three-moment equation: 2 M (5 + 5) = −24 × 5³ / 4, so M at 5 m = −37.5.
- R at 0 = 60 − 37.5/5 = 52.5. R at 10 = −37.5/5 = −7.5, which is downward. R at 5 = 120 − 52.5 + 7.5 = 75.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| Reaction at 0 | kN | 52.500 | 52.500 | 0.000% | |
| Reaction at 5 m | kN | 75.000 | 75.000 | 0.000% | |
| Reaction at 10 m | kN | −7.500 | −7.500 | 0.000% | |
| Moment at 5 m | kN·m | −37.500 | −37.500 | 0.000% | |

### B7. Applied moment

- Span 6 m, pin at 0, roller at 6 m.
- 30 kN·m anticlockwise at 2 m.

By hand:

- R at 0 = 30 / 6 = 5 up. R at 6 = 5 down. M just left of 2 m = 5 × 2 = 10. Just right, 10 − 30 = −20.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| Reaction at 0 | kN | 5.000 | 5.000 | 0.000% | |
| Reaction at 6 m | kN | −5.000 | −5.000 | 0.000% | |
| Moment just left of 2 m | kN·m | 10.000 | 10.000 | 0.000% | |
| Moment just right of 2 m | kN·m | −20.000 | −20.000 | 0.000% | |

## Trusses

A = 1,000 mm², so EA = 200,000 kN. All joints are pinned.

### T1. Triangle

- Joints A (0, 0) pin, B (4, 0) roller, C (2, 1.5).
- Members AB, AC, BC.
- 12 kN down at C.

By hand:

- Each reaction = 6. AC is 2.5 m long, with cos 0.8 and sin 0.6.
- Joint A, upward: 6 + AC × 0.6 = 0, so AC = −10. Across: AB = 10 × 0.8 = 8.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| Reaction at A and B | kN | 6.000 | 6.000 | 0.000% | |
| AC and BC | kN | −10.000 | −10.000 | 0.000% | |
| AB | kN | 8.000 | 8.000 | 0.000% | |
| Movement of B, right (8 × 4 / EA) | mm | 0.160 | 0.160 | 0.000% | |

### T2. Pratt truss

- Bottom joints A (0, 0) pin, B (3, 0), C (6, 0), D (9, 0), E (12, 0) roller. Top joints F (3, 4), G (6, 4), H (9, 4).
- Members AB, BC, CD, DE, FG, GH, AF, BF, FC, CG, CH, DH, HE.
- 10 kN down at B, 20 kN at C, 10 kN at D.

By hand:

- Each reaction = 20. Diagonals are 5 m long, with sin 0.8 and cos 0.6.
- Joint A: AF = −20 / 0.8 = −25, AB = 25 × 0.6 = 15.
- Cut through FG, FC and BC. Moments about C: 20 × 6 − 10 × 3 + FG × 4 = 0, so FG = −22.5.
- Upward: 20 − 10 − FC × 0.8 = 0, so FC = 12.5. Joint B: BF = 10. Joint G: CG = 0.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| Reaction at A and E | kN | 20.000 | 20.000 | 0.000% | |
| AF and HE | kN | −25.000 | −25.000 | 0.000% | |
| AB, BC, CD and DE | kN | 15.000 | 15.000 | 0.000% | |
| FG and GH | kN | −22.500 | −22.500 | 0.000% | |
| FC and CH | kN | 12.500 | 12.500 | 0.000% | |
| BF and DH | kN | 10.000 | 10.000 | 0.000% | |
| CG | kN | 0.000 | 0.000 | 0.000 | |

### T3. Three hangers (statically indeterminate)

- Joints P (−3, 4), Q (0, 4), R (3, 4), all pins, and J (0, 0).
- Members PJ, QJ, RJ.
- 50.6 kN down at J.

By hand:

- If J moves down by d, QJ stretches d over 4 m, and PJ and RJ stretch 0.8d over 5 m.
- QJ = EA d / 4. PJ = RJ = EA × 0.8d / 5. Upward: QJ + 2 × 0.8 × PJ = 50.6, so d = 0.5 mm.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| QJ | kN | 25.000 | 25.000 | 0.000% | |
| PJ and RJ | kN | 16.000 | 16.000 | 0.000% | |
| Movement of J, down | mm | 0.500 | 0.500 | 0.000% | |

## Frames

I = 1 × 10⁻⁴ m⁴ unless a problem says otherwise. The formulas for F5 to F8 ignore members changing
length, so those use a large area, A = 1 m². What is left of that effect is the small difference shown.

### F1. Cantilever column, load at the top

- A (0, 0) fixed, B (0, 4) free. A = 0.01 m².
- 10 kN to the right at B.

By hand:

- M at the base = 10 × 4 = 40, with tension on the left. Sway = PL³/3EI. Turn at the top = PL²/2EI, clockwise.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| Reaction at A, to the left | kN | 10.000 | 10.000 | 0.000% | |
| Moment at A, anticlockwise | kN·m | 40.000 | 40.000 | 0.000% | |
| Sway of B, right | mm | 10.667 | 10.667 | 0.000% | |
| Turn at B, clockwise | mrad | 4.000 | 4.000 | 0.000% | |

### F2. Cantilever column, wind along it

- A (0, 0) fixed, B (0, 4) free. A = 0.01 m².
- 5 kN/m to the right along AB.

By hand:

- M at the base = wH²/2 = 40. Sway = wH⁴/8EI.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| Reaction at A, to the left | kN | 20.000 | 20.000 | 0.000% | |
| Moment at A, anticlockwise | kN·m | 40.000 | 40.000 | 0.000% | |
| Sway of B, right | mm | 8.000 | 8.000 | 0.000% | |

### F3. Sloping member

- A (0, 0) pin, B (4, 3) roller. A = 0.01 m².
- 10 kN down per metre of member, which is 5 m long.

By hand:

- Total 50, so each reaction = 25 up. Along the member, 25 × 0.6 = 15.
- Across it the load is 10 × 0.8 = 8 kN/m, so M at the middle = 8 × 5² / 8 = 25.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| Reaction at A, up | kN | 25.000 | 25.000 | 0.000% | |
| Reaction at B, up | kN | 25.000 | 25.000 | 0.000% | |
| Axial force at A | kN | −15.000 | −15.000 | 0.000% | |
| Axial force at B | kN | 15.000 | 15.000 | 0.000% | |
| Moment at the middle | kN·m | 25.000 | 25.000 | 0.000% | |

### F4. Three-hinged portal

- A (0, 0) pin, B (0, 4), C (3, 4), D (6, 4), E (6, 0) pin. A = 0.01 m².
- Members AB, BC, CD, ED. Hinge in BC at C.
- 10 kN/m down along BC and CD.

By hand:

- H = wL²/8h = 10 × 36 / 32 = 11.25. Moment at each knee = −11.25 × 4 = −45. Moment at the hinge = 0.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| Reaction at A, up | kN | 30.000 | 30.000 | 0.000% | |
| Reaction at A, right | kN | 11.250 | 11.250 | 0.000% | |
| Moment in the beam at B | kN·m | −45.000 | −45.000 | 0.000% | |
| Moment at the hinge | kN·m | 0.000 | 0.000 | 0.000 | |
| Axial force in BC | kN | −11.250 | −11.250 | 0.000% | |

### F5. Portal with pinned bases, load on the beam

- A (0, 0) pin, B (0, 4), C (6, 4), D (6, 0) pin. Members AB, BC, DC. A = 1 m².
- 10 kN/m down along BC.

By hand:

- H = wL² / (4h (2k + 3)) with k = h/L = 4/6, so H = 5.192.
- Moment at each knee = −H × 4. Moment at midspan = wL²/8 − H × 4.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| Reaction at A, up | kN | 30.000 | 30.000 | 0.000% | |
| Reaction at A, right | kN | 5.192 | 5.192 | 0.000% | |
| Moment in the beam at B | kN·m | −20.769 | −20.769 | 0.000% | |
| Moment at midspan | kN·m | 24.231 | 24.231 | 0.000% | |

### F6. Portal with fixed bases, load on the beam

- As F5, with A and D fixed.

By hand:

- Moment at each base = wL² / (12 (k + 2)) = 360 / 32 = 11.25, and at each knee twice that.
- H = 3 × 11.25 / 4 = 8.4375. Moment at midspan = 45 − 22.5 = 22.5.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| Reaction at A, right | kN | 8.438 | 8.437 | 0.002% | |
| Size of the moment at A | kN·m | 11.250 | 11.249 | 0.005% | |
| Moment in the beam at B | kN·m | −22.500 | −22.500 | 0.001% | |
| Moment at midspan | kN·m | 22.500 | 22.500 | 0.001% | |

### F7. Portal with pinned bases, side load

- As F5, with 10 kN to the right at B and no other load.

By hand:

- Each base takes 5 to the left. Upward pair = 10 × 4 / 6 = 6.667. Moment at each knee = 5 × 4 = 20.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| Reaction at A, to the left | kN | 5.000 | 5.000 | 0.000% | |
| Reaction at A, up | kN | −6.667 | −6.667 | 0.000% | |
| Reaction at D, up | kN | 6.667 | 6.667 | 0.000% | |
| Moment in the beam at B | kN·m | 20.000 | 20.000 | 0.000% | |
| Moment in the beam at C | kN·m | −20.000 | −20.000 | 0.000% | |

### F8. Combination of F5 and F7

- Case 1 is F5, case 2 is F7. Combination: 1.5 × case 1 + 1.5 × case 2.

By hand:

- Add the answers of F5 and F7, and multiply by 1.5.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| Reaction at A, up | kN | 35.000 | 35.000 | 0.000% | |
| Reaction at D, up | kN | 55.000 | 55.000 | 0.000% | |
| Reaction at A, right | kN | 0.288 | 0.288 | 0.023% | |
| Reaction at D, to the left | kN | 15.288 | 15.288 | 0.000% | |
| Moment in the beam at B | kN·m | −1.154 | −1.154 | 0.023% | |
| Moment in the beam at C | kN·m | −61.154 | −61.154 | 0.000% | |

### F9. Pipe rack bent

- The app’s own example, with its combination "Dead + Pipes + Wind" (each × 1).
- A (0, 0) fixed, B (0, 4), C (0, 7), D (6, 7), E (6, 4), F (6, 0) fixed. Columns AB, BC, DE, EF. Beams CD, BE.
- Columns A = 0.0075 m², I = 1.2 × 10⁻⁴ m⁴. Beams A = 0.006 m², I = 9 × 10⁻⁵ m⁴.
- Dead: 3 kN/m down on BE and CD. Pipes: 12 kN/m down on BE, 8 kN/m on CD.
- Wind: 1.5 kN/m to the right along AB and BC, 6 kN to the right at B, 4 kN at C.

By hand:

- There is no short formula for this one. By hand, only the totals can be checked. PyNite 3.4.0 gives the same reactions, beam end moments and movement of C, to three decimals.
- Down: 15 × 6 + 11 × 6 = 156. Across: 1.5 × 7 + 6 + 4 = 20.5.
- About A, anticlockwise: 6 × (F up) + (moments at A and F) = 156 × 3 + 10.5 × 3.5 + 6 × 4 + 4 × 7 = 556.75.

| Quantity | Unit | By hand | App | Difference | STAAD |
|---|---|---|---|---|---|
| A up + F up | kN | 156.000 | 156.000 | 0.000% | |
| A left + F left | kN | 20.500 | 20.500 | 0.000% | |
| 6 × (F up) + moments at A and F | kN·m | 556.750 | 556.750 | 0.000% | |
| Reaction at A, up | kN |  | 70.944 |  | |
| Reaction at A, right | kN |  | −6.546 |  | |
| Moment at A, anticlockwise | kN·m |  | 17.211 |  | |
| Reaction at F, up | kN |  | 85.056 |  | |
| Reaction at F, right | kN |  | −13.954 |  | |
| Moment at F, anticlockwise | kN·m |  | 29.204 |  | |
| Moment in beam BE at B | kN·m |  | −27.580 |  | |
| Moment in beam BE at E | kN·m |  | −55.599 |  | |
| Moment in beam CD at C | kN·m |  | −21.970 |  | |
| Moment in beam CD at D | kN·m |  | −36.285 |  | |
| Movement of C, right | mm |  | 5.646 |  | |
| Largest movement up or down | mm |  | −3.923 |  | |

## Structures the app must refuse

These cannot stand. The app must give a reason and no numbers.

| Structure | What the app says |
|---|---|
| Beam 6 m long on two rollers, at 0 and 6 m, with 12 kN at 2 m | Unstable: every support is a roller. Rollers hold the beam up but let it slide sideways, so nothing stops it rolling away. Change one roller to a pin. |
| Beam 6 m long on one pin at 0, with 12 kN at 2 m | Unstable: with only one pin, the beam can spin around it. Add a second support or make this one fixed. |
| Truss A (0, 0) pin, B (4, 0) roller, C (4, 3), D (0, 3), members AB, BC, CD, DA, with 5 kN down at D | Unstable: the truss can change shape, because joints C and D can move without stretching any member. Add a member to make a triangle there, or add a support. |
| Portal A (0, 0) pin, B (0, 3), C (4, 3), D (4, 0) pin, hinged in the beam at B and C, with 10 kN to the right at B | Unstable: the frame can move, because joints B and C can move without bending or stretching any member. Add a support or a diagonal member, or remove a release. |
