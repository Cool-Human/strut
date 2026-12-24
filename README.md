# S.T.R.U.T.

Structural Toolkit for Review, Understanding and Testing: a lightweight, open-source, offline beam analysis app for civil engineering students.

> **For learning only.** S.T.R.U.T. is an educational tool for understanding and checking coursework. Do not use it to design or certify anything that will be built.

![A beam built from scratch, with its shear force, bending moment and deflected shape](docs/screenshots/3-built-from-scratch.png)

## What it does

- Straight horizontal beams with one or more spans
- Pin, roller and fixed supports, and free ends
- Point loads, full or partial distributed loads, and applied moments
- Reactions, shear force, bending moment and deflected shape, updated as you drag
- Exact values on hover, with both sides of every jump
- **Show me how**: the working behind the answer. Equilibrium and section equations for statically determinate beams, the stiffness method for the rest
- Solved examples, undo and redo, and saving to `.civ` files
- Says in plain words when a beam is unstable

It makes no network calls and has no accounts or telemetry.

## Using it

1. Start from a solved example, or press **New beam** and set its length.
2. Add supports, then loads. Drag them along the beam, or click one to type exact values.
3. Read the diagrams, or press **Show me how** to see where the numbers come from.

E and I start at 200 GPa and 1 × 10⁻⁴ m⁴. Change them under **Advanced**.

### Signs and units

| Quantity | Unit | Positive |
|---|---|---|
| Loads | kN, kN/m | Downward |
| Applied moments | kN·m | Anticlockwise |
| Reactions | kN, kN·m | Upward, anticlockwise |
| Shear force | kN | Resultant left of the section acts upward |
| Bending moment | kN·m | Sagging |

The bending moment diagram is drawn on the tension side, so sagging plots below the beam.

## Running and building

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

To build the web app into `dist/`, ready for any static web host:

```bash
npm run build
```

### Desktop app

You also need [Rust and the Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system. To run it:

```bash
npm run tauri dev
```

To build an installer for the system you are on, into `src-tauri/target/release/bundle/`:

```bash
npm run tauri build
```

The [Build workflow](.github/workflows/build.yml) makes installers for Windows, macOS and Linux. They are attached to each run on the Actions page. They are not signed, so Windows and macOS will warn you before opening them.

### Tests

```bash
npm test
```

This checks the solver against hand-calculated answers, along with editing, files and the written working. `npm run check` checks types. `npm run test:browser` drives the built app in a headless browser; [the script](tests/browser/app.mjs) says what it needs.

## How it is organised

- `src/solver/`: the direct stiffness solver, diagrams and written working, with no interface code
- `src/ui/`: the canvas and controls
- `src/io/`: saving and opening files
- `src-tauri/`: the desktop app
- `tests/`: verification

[SPEC.md](SPEC.md) sets the scope, and [DECISIONS.md](DECISIONS.md) records choices made along the way.

## Licence

[MIT](LICENSE)
