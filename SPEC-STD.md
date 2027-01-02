# Opening .std files (v0.3)

## Goal
An engineer opens one of their own `.std` files. The app says what it read, what it left
out and what it does not support. A plane frame then solves, and its answers can be set
beside STAAD's. Nothing is skipped silently.

## In scope
1. Section area and second moment typed in cm² and cm⁴ for frames
2. A reader for the `.std` text format, into one general 3D model
3. An import report
4. Plane files open as frames and solve. Space files are read and reported only
5. A web version, and Linux installers in the release steps

## Out of scope
Solving in 3D, springs, offsets, rotated members (BETA), shear deformation, section tables,
load generation, design, and saving to `.std`. These belong to later versions in ROADMAP.md.

## The rule that matters most
If a file holds something the app does not support, and it could change the answer, the
report names it with its line number and the model is not solved. An unknown command counts
as one that could change the answer.

## Reading the format
- Free format. Words are separated by blanks, in capitals or not. A keyword may be cut to
  its first three letters
- A line whose first character is `*` is a comment
- A blank and a hyphen at the end of a line continue it on the next
- A semicolon separates data items. It never separates commands
- Lists: `1 3 5 TO 9 BY 2`. `BY` counts in steps, 1 if left out
- Length and force units may change anywhere, and apply to what follows. With no `UNIT`
  command they are feet and kips

## Commands read
| Command | Supported |
|---|---|
| STAAD PLANE, STAAD SPACE | Title kept. Other types are reported and not solved |
| UNIT | INCHES, FEET, CM, METER, MMS, DME, KM; KIP, POUND, KG, MTON, NEWTON, DNS, KNS, MNS |
| JOINT COORDINATES | Joints, and equally spaced joints between two |
| MEMBER INCIDENCES | Members, and members generated in a row |
| MEMBER PROPERTY | PRISMATIC with AX, IX, IY, IZ, AY, AZ, YD, ZD. Named sections are kept by name |
| DEFINE MATERIAL, CONSTANTS | E, G, POISSON, DENSITY, ALPHA, damping, MATERIAL, and BETA of 0 |
| SUPPORTS | FIXED, PINNED, and FIXED BUT with releases |
| MEMBER RELEASE | START, END and BOTH, with whole releases |
| MEMBER TRUSS | Yes |
| LOAD | Number, type and title |
| SELFWEIGHT | Direction, factor and member list |
| JOINT LOAD | FX, FY, FZ, MX, MY, MZ |
| MEMBER LOAD | UNI, CON and CMOM, in local, global and projected directions |
| LOAD COMBINATION | Sums with factors. Not SRSS or ABS |

Output, print, page and job information commands, and design commands after the analysis, do
not change the analysis. They are left out, and the report says so.

## Plane files
- x and y are used. Every joint must have the same z
- A named section has no size in the file. The app asks once for A and I for each name
- SELFWEIGHT becomes a uniform load on each member: density × area × factor
- A member in MEMBER TRUSS is hinged at both ends
- A support has to be fixed, pinned or a roller. Others are reported
- Joints are named J and members M, with their numbers from the file

## Where the theory differs
The app leaves out shear deformation until v0.4. STAAD includes it when a section has shear
areas, unless the file says SET SHEAR. The report says when a file is affected, so a
difference is not a surprise.

## Conventions
As SPEC-FRAMES.md. The general model keeps kN, m and the directions of the file: loads are
positive along the positive axis, so a downward load is negative. They change to the app's
own signs only when a plane file becomes a frame.

## Verification
- SPEC-FRAMES.md cases 1 to 5, written as our own `.std` files, give the same answers
- The same case in kN and m, in kips and inches, and in units that change part way, gives
  the same answers
- Each way of writing a list, a range, a generated row and a continued line is tested
- Damaged files, cut-off files and unknown commands are refused with a line number
- All sample files are our own. No client files, and none of STAAD's

## Done when
Every test above passes and old `.civ` files open with the same values.

**Gate, decided by the engineer and not by this work:** five of their own PLANE models open,
and agree with STAAD within 0.5% on reactions, member forces and deflections, with every
difference explained. Not yet passed.
