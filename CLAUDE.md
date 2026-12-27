# CLAUDE.md

## Project
A lightweight, open-source, offline structural analysis app. Audience, in order:
1. Civil students solving coursework
2. Students from other fields who want to build and play
3. Practising structural engineers, for simple frames such as pipe racks
4. Later, a lightweight analysis and design tool

The current scope is in `SPEC-FRAMES.md` (2D frames). `SPEC.md` (beams) and `SPEC-2A.md` (trusses) are built and must keep working as they do. Do not build beyond these without asking.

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
kN, m, kN·m, kN/m. E in GPa and I in m⁴ at input; convert to kN·m² inside the solver. Show deflection in mm. Frames take A in m².

## Sign conventions
- Global axes: x to the right, y upward, rotation anticlockwise positive
- Load inputs: positive means downward; applied moments are positive anticlockwise
- Reactions: upward and anticlockwise positive
- Shear: positive when the resultant of forces left of the section acts upward
- Bending moment: sagging positive
- **BMD is drawn on the tension side**, so sagging plots below the beam
- Trusses and frames: member tension positive; horizontal loads and reactions positive to the right
- Frames: each member is read from its left end, or the bottom if vertical; moment is positive with tension on the underside, or the right side if vertical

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

## Workflow
- The main session plans, makes engineering decisions, briefs `builder` and `scribe` (in `.claude/agents/`), and reviews their diffs and tests
- Only the main session commits and pushes

## Style
- Plain, direct writing. No emojis, marketing words or filler
- Short comments that explain why
- In the UI, no gradients, glow effects or decorative icons

## Commits
- Author and committer must both be `Hari Sharan <115358626+Cool-Human@users.noreply.github.com>`. Set this in the repo's local git config, never globally, and keep commit signing off for this repo:
  - `git config --local user.name "Hari Sharan"`
  - `git config --local user.email "115358626+Cool-Human@users.noreply.github.com"`
  - `git config --local commit.gpgsign false`
- No `Co-Authored-By`, `Claude-Session` or "Generated with Claude Code" lines in commits or pull requests
- Before every push, run `git log origin/main..HEAD --format=fuller` and check the author, committer and message of each commit. If any names Claude, stop and tell me before pushing
