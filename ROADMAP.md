# Roadmap

## Aim
A structural analysis and design program for Indian practice. It opens STAAD `.std`
files, solves quickly, stays light, and runs on Windows, macOS, Linux and in a browser.

First users: engineers working on iron ore plants, high-rise buildings and water
treatment plants. Students keep the Beam, Truss and Frame screens as they are.

## Starting point (v0.2.0)
- Beams, trusses and 2D frames, with load cases and combinations
- Sparse solver in Rust, compiled to WebAssembly
- Installers for Windows and macOS. Linux is built but not in the release
- No `.std` reader, 3D, section tables, self-weight, design checks, plates or dynamics
- No comparison with STAAD recorded

## Rules for every version
1. **Nothing is skipped silently.** If a file holds a command the program does not
   support, and it could change the answer, say so and do not solve.
2. **Tests come first.** Each feature needs hand-checked cases and, where possible, a
   STAAD comparison. Never change an expected value to make a test pass.
3. **Every design check shows its work:** code, edition, clause, inputs and result.
4. **Code values come from the engineer's own copy** of the standard and are checked by
   a person. None are written from memory. Do not copy code text or tables into the repo
   until their reuse is cleared.
5. **Build from published theory and our own tests.** Do not decompile STAAD or copy its
   code, manuals, screens or sample files. Describe the feature as "opens .std files".
6. **No client data in the repo.** It is public.
7. **Speed and size are measured** in every pull request that touches the solver.
8. **The "do not certify construction" notice stays** until the v1.0 gate is passed.

## Versions

### v0.3: Open a .std file
Why first: your existing models become test cases, and others can try the program on
their own work.
- Reader for the `.std` text format into one general 3D model
- First command set: STAAD PLANE and SPACE, UNIT, JOINT COORDINATES, MEMBER INCIDENCES,
  MEMBER PROPERTY (prismatic), CONSTANTS and DEFINE MATERIAL, SUPPORTS, MEMBER RELEASE,
  MEMBER TRUSS, LOAD, SELFWEIGHT, JOINT LOAD, MEMBER LOAD, LOAD COMBINATION
- An import report: what was read, what was ignored safely, what is not supported
- PLANE files solve. SPACE files are read and reported, but not solved yet
- Named steel sections: ask once for A and I until the section table exists
- Section input in cm² and cm⁴
- Web version, and the Linux installer added to the release

**Gate:** five of your own PLANE models open, and agree with STAAD within 0.5% on
reactions, member forces and deflections. Every difference is explained.

### v0.4: 3D frames
- Six movements per joint, member rotation (beta angle), offsets, releases, springs
- Shear deformation, as an option, so results can be compared like for like
- 3D view: rotate, select, hide, work on one floor or frame at a time
- Member groups, copy and repeat, grid and storey tools
- Save back to `.std`

**Gate:** ten SPACE models agree with STAAD within 0.5%. A file saved to `.std` and
reopened gives the same model. A 10,000-member 3D frame is timed and published.

### v0.5: Sections and Indian loads
- Indian steel section table (IS 808), checked by you against your copy
- Floor and area loads, load generation
- Wind to IS 875 (Part 3), static earthquake load to IS 1893 (Part 1)
- Load combinations as editable templates, with the edition shown
- PDF calculation report

**Gate:** wind and earthquake loads match your hand calculation for one pipe rack and
one building.

### v0.6: Steel design
- Checks to IS 800:2026 for tension, compression, bending, shear, combined forces and
  deflection. IS 800:2007 as a second choice if your projects still need it
- Use ratio for each member, with the governing clause and load case
- Lightest passing section from a list

**Gate:** 20 members worked by hand, covering each check, agree within 1%.

**This is the first version that does a real job for you: a steel pipe rack or conveyor
frame, from `.std` file to design report.**

### v0.7: High-rise analysis
- P-delta, rigid floors, mode shapes and periods
- Response spectrum to IS 1893, storey drift, torsion checks
- Checks from IS 16700 for tall buildings

**Gate:** periods, base shear and drift agree with STAAD or ETABS on three buildings.

### v0.8: Concrete design
- Beams, columns and footings to IS 456, with ductile detailing to IS 13920
- Written so that the next edition of IS 456 can be added beside the 2000 one

**Gate:** 20 members worked by hand agree within 1%.

### v0.9: Plates and tanks
- Plate and shell elements, meshing, shear walls, slabs
- Water and soil pressure, tank walls, crack width to IS 3370
- Foundations on springs

**Gate:** standard plate problems, and two of your tanks, agree with known answers.

### v1.0: Ready for real work
No new features.
- Published verification manual that anyone can rerun
- Review by at least one structural engineer who did not build it
- Used beside STAAD on real projects, with every difference explained
- Then decide, with that reviewer, whether the notice can change

## Later
Machine foundations and vibration, bunkers and silos, connections, moving loads on
conveyor galleries, IFC or DXF export, and the bridge playground for students.

## Code editions (checked January 2027; confirm on the BIS portal)
| Code | Edition to use | Note |
|---|---|---|
| IS 800 | 2026 | 2007 edition due to be withdrawn on 28 April 2027 |
| IS 1893 (Part 1) | 2016 | The 2025 revision was withdrawn in March 2026 |
| IS 456 | 2000 with amendments | A fifth revision is in draft |
| IS 875 (Part 3) | 2015 | |
| IS 808, 3370, 13920, 16700 | To confirm | Check before each version starts |

## What the engineer does, and what Claude Code does
| Engineer | Claude Code |
|---|---|
| Supplies `.std` models and STAAD results, with client details removed | Reader, solver, screens, tests |
| Supplies and checks code values and section tables | Turns them into code, each with a test |
| Works the gate examples by hand | Runs the comparisons and lists differences |
| Decides when a gate is passed | Never marks a gate as passed |

One version at a time. The next spec is written only after the current gate is passed.

## Main risks
- **`.std` is a large format.** Start with the commands your own files use, and let the
  import report show what to add next.
- **Wrong answers that look right.** Gates, outside review and the notice guard
  against this.
- **Codes change.** Keep each edition separate and never edit an old one.
- **Too much at once.** No work on a later version before the current gate is passed.
