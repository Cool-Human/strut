# S.T.R.U.T.

Structural Toolkit for Review, Understanding and Testing: a lightweight, open-source, offline app for beams, trusses and 2D frames. For civil engineering students, and for practising structural engineers with simple frames such as pipe racks.

> **For learning only.** S.T.R.U.T. is an educational tool for understanding and checking coursework. Do not use it to design or certify anything that will be built.

![A pipe rack bent with its bending moment diagram drawn on the tension side](docs/screenshots/19-frame-pipe-rack-moment.png)

## What it does

Choose Beam, Truss or Frame at the top of the screen. Each one has Show me how, which shows the working behind the answer.

- Beam: straight beams with one or more spans. Gives reactions, shear, moment and deflection.
- Truss: pin-jointed 2D trusses drawn on a grid. Gives reactions, deflection, and member forces marked tension or compression.
- Frame: rigid-jointed 2D frames with hinges, named load cases and combinations. Gives reactions, axial force, shear, moment and deflection.

Frames leave out design checks, a section library, 3D, self-weight, P-delta and dynamics. Enter self-weight as a load.

Open also takes `.std` files. A report says what was read and what is not supported. Plane files then open as frames. Files that hold anything unsupported that could change the answer, and 3D files, are reported but not solved. No comparison with STAAD has been made yet.

Files are saved as `.civ` files. The app makes no network calls and has no accounts or telemetry.

## Signs and units

| Quantity | Unit | Positive |
|---|---|---|
| Vertical loads | kN, kN/m | Downward |
| Applied moments | kN·m | Anticlockwise |
| Reactions | kN, kN·m | Upward and anticlockwise |
| Shear force | kN | Resultant of forces left of the section acts upward |
| Bending moment | kN·m | Sagging, drawn on the tension side (below the beam) |
| Member force | kN | Tension |

| Section | Beam | Truss | Frame |
|---|---|---|---|
| E | GPa | GPa | GPa |
| A | not used | mm² | cm² |
| I | m⁴ | not used | cm⁴ |

Horizontal loads and reactions are positive to the right. Frame members are read from their left end, or from the bottom if vertical. Moment is positive with tension on the underside, or the right side if vertical. Shear is positive when the force on the part already passed acts towards the member's upper side, or its left side if vertical.

## Running from source

You need [Node.js](https://nodejs.org) 22 or newer and [Rust](https://rustup.rs). Add the WebAssembly target once:

```bash
rustup target add wasm32-unknown-unknown
```

Then:

```bash
npm install
npm run dev      # then open http://localhost:5173
npm run build    # web app into dist/
```

For the desktop app, install the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system, then run `npm run tauri dev`.

## Using it

- In a browser, with nothing to install: https://cool-human.github.io/strut/
- On your computer: download an installer for Windows, macOS or Linux from the [Releases page](https://github.com/Cool-Human/strut/releases). They are not signed with a paid certificate, so read [docs/INSTALLING.md](docs/INSTALLING.md) before you open one.

[docs/RELEASING.md](docs/RELEASING.md) says how releases are made.

## Checking it

- `npm test` checks the solver against hand-calculated answers, along with editing, files and the written working.
- [VERIFICATION.md](VERIFICATION.md) lists problems with hand answers, for comparing with other software. No comparison with STAAD has been made yet.
- [crosscheck/](crosscheck/) compares random structures with [PyNite](https://github.com/JWock82/Pynite), an independent open-source solver. It is for testing only.

## Folders

- `crates/engine/`: the solver, in Rust
- `src/solver/`: checks, diagrams and written working, with no interface code
- `src/std/`: the `.std` file reader
- `src/ui/`: the canvas and controls
- `src/io/`: saving and opening files
- `src-tauri/`: the desktop app
- `tests/`: solver verification
- `bench/`: timings

The specs are [SPEC.md](SPEC.md) for beams, [SPEC-2A.md](SPEC-2A.md) for trusses and [SPEC-FRAMES.md](SPEC-FRAMES.md) for 2D frames. [DECISIONS.md](DECISIONS.md) records the choices made along the way.

## Licence

[MIT](LICENSE)
