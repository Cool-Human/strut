# Version 1: Beams

## Goal
A civil student enters a coursework beam, sees reactions, SFD, BMD and deflected shape, and understands how they were found.

## In scope
- Straight horizontal beams, one or more spans
- Supports: pin, roller, fixed, free end
- Loads: point load, UDL (full or partial), applied moment
- Live update while dragging loads and supports
- Reactions, SFD, BMD, deflected shape, values on hover
- "Show me how": equilibrium and section equations for statically determinate beams. For indeterminate beams, show the stiffness method steps.
- Solved examples on the opening screen
- Undo and redo
- Save and open `.civ` files (JSON with a `version` field)
- Warn before closing with unsaved work
- Defaults: E = 200 GPa, I = 1e-4 m⁴, editable under Advanced

## Out of scope
Frames, trusses, internal hinges, varying loads, self-weight, design codes, 3D.

## Verification cases
Moments are sagging positive. Lengths in m, loads in kN or kN/m.

| # | Beam | Expected |
|---|---|---|
| 1 | Simply supported, L=6, P=12 at midspan | RA=6, RB=6, Mmax=18 |
| 2 | Simply supported, L=4, UDL 10 | RA=20, RB=20, Mmax=20 |
| 3 | Simply supported, L=6, P=12 at x=2 | RA=8, RB=4, M=16 at x=2 |
| 4 | Cantilever, L=3, P=5 at tip, EI=10000 kN·m² | R=5, M=-15 at support, tip deflection 4.5 mm down |
| 5 | Fixed both ends, L=5, UDL 12 | R=30 each, M=-25 at ends, +12.5 at midspan |
| 6 | Propped cantilever (fixed at x=0), L=4, UDL 8 | RA=20, RB=12, M=-16 at x=0, +9 at x=2.5 |
| 7 | Two equal spans of 4, UDL 10 | R=15, 50, 15, M=-20 at middle support |

Also test: a beam on a single roller is reported as unstable.

## Build order
1. Solver and verification tests
2. Canvas drawing and editing
3. Diagrams and hover values
4. "Show me how"
5. Save, open, examples
6. Tauri installers for Windows, macOS and Linux

## Done when
All cases pass, a saved file reopens identically, and a first-time user gets a BMD in under a minute.
