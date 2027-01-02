# CLAUDE.md

## Project
A lightweight, open-source, offline structural analysis app. Audience, in order:
1. Civil students solving coursework
2. Students from other fields who want to build and play
3. Practising structural engineers, for simple frames such as pipe racks
4. Later, a lightweight analysis and design tool

The current scope is in `SPEC-STD.md` (v0.3, opening `.std` files). `SPEC.md` (beams), `SPEC-2A.md` (trusses) and `SPEC-FRAMES.md` (2D frames) are built and must keep working as they do. `ROADMAP.md` lists the versions after this one, and its rules apply to every version. Do not build beyond the current scope without asking. Only the engineer marks a gate as passed.

## Stack
- Tauri (desktop), TypeScript, Vite, Svelte, HTML canvas
- Rust solver engine using `faer`, compiled to WebAssembly and run in a worker. The desktop app uses the same WebAssembly
- Vitest for tests
- The same UI must also run as a plain web app
- No network calls, accounts or telemetry

## Structure
- `crates/engine/`: the Rust engine. All solving arithmetic lives here: stiffness, sparse factorisation, stability, member forces. One model serves beams, trusses and frames. The buffer layouts are at the top of `lib.rs`
- `src/solver/`: pure TypeScript, no UI or Tauri imports. Checks input, packs it for the engine, reads the answer, and writes diagrams and working in plain words
- `src/std/`: reads `.std` files. `read.ts` makes a general 3D model and knows nothing about plane frames, `report.ts` sums up what was found, and `toFrame.ts` turns a plane model into a frame. No UI
- `src/ui/`: canvas and controls
- `src/io/`: project save and load
- `tests/`: solver verification. `tests/reference/` is the old TypeScript solver, kept only to compare against
- `bench/`: timings. Measure before claiming a gain

`npm test`, `npm run dev` and `npm run build` build the engine first. They need Rust with the `wasm32-unknown-unknown` target.

## Units
kN, m, kN·m, kN/m. E in GPa and I in m⁴ at input; convert to kN·m² when packing for the engine. Show deflection in mm. Frames keep A in m² and I in m⁴, and show them in cm² and cm⁴.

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
- Every solver change needs a test with a hand-calculated answer. Engine changes must also pass `cargo test` and `tests/engine-match.test.ts`
- What is on screen is always a structure with its own answer, never one structure beside another's numbers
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
