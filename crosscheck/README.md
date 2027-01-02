# Cross-check against PyNite

Solves random structures with the app and with [PyNite](https://github.com/JWock82/Pynite), an
independent open-source solver, and lists every difference. It is for testing only: PyNite is
not part of the app.

```bash
pip install PyNiteFEA==3.4.0
npm run engine
node --import ./bench/ts.mjs crosscheck/generate.ts 1500 101 > cases.jsonl
python crosscheck/compare_pynite.py cases.jsonl
```

The numbers are how many structures to make and the seed. A mismatch is a difference of more
than one part in a million of the largest value of that kind on the structure, or a different
answer to whether it is stable.

## Last run

Seeds 101, 202, 303 and 404, 1,500 structures each: 6,000 structures, 2,260,683 values.

| | Beams | Trusses | Frames |
|---|---|---|---|
| Solved by both, and matching | 1,257 | 1,378 | 2,811 |
| Unstable for both | 216 | 120 | 162 |
| Unstable in the app, but PyNite gave numbers | 27 | 2 | 27 |
| Mismatches | 0 | 0 | 0 |

- The largest difference was 1.1e-8, on a frame that is almost a mechanism: it moves
  kilometres, so rounding grows. Most differences are below 1e-10.
- PyNite does not always notice an unstable structure. In the 56 cases in the third row its
  own stiffness matrix is singular, so its numbers mean nothing.
- It covers reactions, axial force, shear, moment, movements and turns, for supports, hinges,
  sloping members, point and uniform loads, load cases and combinations.
- The frames have at most four bays and four storeys. Larger ones are compared with the old
  solver in `tests/engine-match.test.ts`.

## .std files

`generate_std.ts` makes random plane frames, writes each one as a `.std` file in random units,
styles and load directions, and has the app read and solve the file. PyNite solves the frame
the file was made from, so this checks the reader as well as the solver.

```bash
node --import ./bench/ts.mjs crosscheck/generate_std.ts 500 1 > std.jsonl
python crosscheck/compare_pynite.py std.jsonl
```

Last run, seeds 1, 2, 3, 11, 12, 13 and 14, 500 files each: 3,390 solved by both and matching,
87 unstable for both, 23 unstable in the app where PyNite gave numbers from a singular
matrix, no mismatches, 1,836,071 values. The largest difference was 6.2e-9.

It cannot show that the rules for reading the format are right, because the files are
written by the same project. Only a comparison with STAAD can.
