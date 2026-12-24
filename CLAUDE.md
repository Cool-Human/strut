# CLAUDE.md

## Project
A lightweight, open-source, offline structural analysis app. Audience, in order:
1. Civil students solving coursework
2. Students from other fields who want to build and play
3. Later, a lightweight analysis and design tool

The current scope is in `SPEC.md`. Do not build beyond it without asking.

## Stack
- Tauri (desktop), TypeScript, Vite, Svelte, HTML canvas
- Vitest for tests
- The same UI must also run as a plain web app
- No network calls, accounts or telemetry

## Structure
- `src/solver/`: pure TypeScript, no UI or Tauri imports
- `src/ui/`: canvas and controls
- `src/io/`: project save and load
- `tests/`: solver verification

## Units
kN, m, kN·m, kN/m. E in GPa and I in m⁴ at input; convert to kN·m² inside the solver. Show deflection in mm.

## Sign conventions
- Global axes: x to the right, y upward, rotation anticlockwise positive
- Load inputs: positive means downward; applied moments are positive anticlockwise
- Reactions: upward and anticlockwise positive
- Shear: positive when the resultant of forces left of the section acts upward
- Bending moment: sagging positive
- **BMD is drawn on the tension side**, so sagging plots below the beam

## Engineering rules
- Direct stiffness method, Euler-Bernoulli, linear elastic, prismatic members
- Use node and member data that can extend to 2D frames and 3D
- Handle member loads with fixed-end forces
- Get diagram values from equilibrium, including both sides of every jump
- Find maxima where shear is zero or changes sign, not only at sample points
- Report unstable structures in plain words; never show numbers for them
- Every solver change needs a test with a hand-calculated answer
- Never edit an expected value just to make a test pass. Ask first.

## UI rules
- Minimal, friendly, plain words
- A first-time user gets a BMD in under a minute without help
- Never open on a blank screen
- Advanced settings stay hidden
- Show on screen that this is an educational tool, not for certifying construction
