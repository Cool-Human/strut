# S.T.R.U.T.

Structural Toolkit for Review, Understanding and Testing: a lightweight, open-source, offline beam and truss analysis app for civil engineering students.

> **For learning only.** S.T.R.U.T. is an educational tool for understanding and checking coursework. Do not use it to design or certify anything that will be built.

![A beam built from scratch, with its shear force, bending moment and deflected shape](docs/screenshots/3-built-from-scratch.png)

![A Pratt truss with each member's force, marked tension or compression](docs/screenshots/12-truss-forces.png)

## What it does

Choose **Beam** or **Truss** at the top of the screen.

### Beams

- Straight horizontal beams with one or more spans
- Pin, roller and fixed supports, and free ends
- Point loads, full or partial distributed loads, and applied moments
- Reactions, shear force, bending moment and deflected shape, updated as you drag
- Exact values on hover, with both sides of every jump
- **Show me how**: the working behind the answer. Equilibrium and section equations for statically determinate beams, the stiffness method for the rest

### Trusses

- Pin-jointed 2D trusses, drawn on a grid
- Pin and roller supports, with horizontal and vertical loads at the joints
- Member forces and reactions, updated as you drag
- Tension and compression shown by colour and by letter (T or C), with zero-force members marked
- The deflected shape, scaled up so you can see it
- **Show me how**: the method of joints, one joint at a time. The stiffness method takes over for indeterminate trusses, or when no joint has few enough unknowns

### Both

- Solved examples, undo and redo, and saving to `.civ` files
- A warning before you close with unsaved work
- Says in plain words when something is unstable, and for a truss, which joints can move

It makes no network calls and has no accounts or telemetry.

## Using it

For a beam:

1. Start from a solved example, or press **New beam** and set its length.
2. Add supports, then loads. Drag them along the beam, or click one to type exact values.
3. Read the diagrams, or press **Show me how** to see where the numbers come from.

For a truss:

1. Start from a solved example, or press **New truss** and click the grid to add joints.
2. Choose **Member**, then click two joints to connect them. Do the same for each member.
3. Choose **Pin** and **Roller** to add supports, and **Load** to add a load. Click a joint for each.
4. Read the forces, or press **Show me how**. Choose **Move** to drag joints, or type exact values in the list.

E starts at 200 GPa. I starts at 1 × 10⁻⁴ m⁴ for beams, and the member area A at 1000 mm² for trusses. Change them under **Advanced**.

### Signs and units

| Quantity | Unit | Positive |
|---|---|---|
| Vertical loads | kN, kN/m | Downward |
| Applied moments | kN·m | Anticlockwise |
| Vertical and moment reactions | kN, kN·m | Upward, anticlockwise |
| Shear force | kN | Resultant left of the section acts upward |
| Bending moment | kN·m | Sagging |
| Horizontal loads and reactions | kN | To the right |
| Member force | kN | Tension |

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

The [Build workflow](.github/workflows/build.yml) makes installers for Windows, macOS and Linux. They are attached to each run on the Actions page, under **Artifacts**.

### Opening the installers

You need to be signed in to GitHub to download them. Each one arrives as a `.zip`, so unzip it first.

The installers are not signed with a paid certificate, so Windows and macOS do not know who made them and will warn you. Only continue if you downloaded them from this repository.

**Windows**

1. Run the `.exe` or the `.msi`. Either one works.
2. If you see "Windows protected your PC", choose **More info**, then **Run anyway**.

If there is no **Run anyway** button, your Windows settings block unsigned apps completely. This can happen with Smart App Control on Windows 11, or on a school or work computer. Use the web version instead.

**macOS**

1. Open the `.dmg` and drag STRUT into Applications.
2. Open STRUT. macOS says it cannot check the app. Close that message.
3. Go to **System Settings > Privacy & Security**, scroll down to **Security**, and choose **Open Anyway**. The button is there for about an hour after step 2.
4. Enter your password. After this, STRUT opens normally.

**Linux**

Install the `.deb` or `.rpm` with your package manager. Or make the `.AppImage` executable and run it.

### Tests

```bash
npm test
```

This checks the solver against hand-calculated answers, along with editing, files and the written working. `npm run check` checks types. `npm run test:browser` drives the built app in a headless browser; [the beam script](tests/browser/app.mjs) says what it needs.

## How it is organised

- `src/solver/`: the direct stiffness solver, diagrams and written working, with no interface code
- `src/ui/`: the canvas and controls
- `src/io/`: saving and opening files
- `src-tauri/`: the desktop app
- `tests/`: verification

[SPEC.md](SPEC.md) sets the scope for beams and [SPEC-2A.md](SPEC-2A.md) for trusses, and [DECISIONS.md](DECISIONS.md) records choices made along the way.

## Licence

[MIT](LICENSE)
