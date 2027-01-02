# Decisions

Where the spec left room, the simplest reasonable option was chosen.

## Solver
- **A beam on rollers only is reported as unstable.** It can roll sideways, even
  though vertical loads never push it that way. Confirmed for version 1. The message
  says why and suggests changing one roller to a pin.
- **Members have no axial freedom.** All loads are vertical and the spec has no
  cross-section area, so each node solves for deflection and rotation. Nodes
  already store x, y and a sideways restraint, ready for frames.
- **Nodes sit only at beam ends and supports.** Loads between them are handled with
  fixed-end forces, which matches the way the method is taught.
- **Supports can go anywhere on the beam**, including a fixed support mid-span.
- **Two supports closer than one millionth of the beam length** count as being in
  the same place, which is reported as a mistake.
- **"Maximum deflection" is the point that moves furthest**, up or down.
- **Equal peaks report the leftmost one.**

## Verification
- All seven expected values in SPEC.md were checked by hand and are correct. The
  working is in the comments of `tests/spec-cases.test.ts`.

## Interface
- **"New beam" starts with a bare 6 m beam** and a message saying what it needs.
- **Adding is one click**, which places the item in the next free spot. It can then
  be dragged, or given an exact position in the list on the right.
- **Dragging snaps to 0.1 m** (0.05 m up to 2 m long, 0.5 m over 20 m). Typed
  positions are exact.
- **Changing the length keeps items at the far end at the far end.** Anything else
  left beyond the new end moves to it.
- **Examples, "New beam" and opening a file can all be undone**, so there is no "are
  you sure?" box.
- **On hover, a jump shows both sides**, and the pointer catches on nearby jumps
  and peaks.
- **"Show me how" for indeterminate beams also ends with section equations**, using
  the reactions from the stiffness method.

## Files
- **A `.civ` file holds only the version and the beam**, not results, which are
  worked out again on opening. Fields are always written in the same order, so saving
  a reopened file gives an identical file.
- **Unfinished or unstable beams can be saved.** Damaged files, and files from a newer
  version, are refused with a reason and leave the current beam alone.
- **Closing warns only if the beam on screen has changes that are not saved.** An
  untouched example, a new empty beam, or a file just opened closes quietly, and so
  does undoing back to one. Browsers show their own wording for this warning.
- **On a Mac, Quit closes the window rather than ending the app at once**, so that
  Cmd+Q asks too.
- **On the web, Save downloads the file**, because browsers cannot write to a chosen
  folder everywhere. The desktop app shows a normal save window.

## Desktop app and builds
- **The desktop app can only reach files picked in an open or save window**, and its
  security policy blocks outside connections.
- **Installers are not signed with a certificate.** Those are paid for, and this was
  accepted for version 1. The Mac app carries a free ad-hoc signature, which Apple
  silicon Macs need before they will open a downloaded app at all.
- **One Mac installer covers Apple silicon and Intel.**
- **Linux builds use Ubuntu 22.04**, the oldest system Tauri 2 supports, so they also
  run on newer ones.
- **The browser tests run by hand, not in the workflow.** Playwright is a large
  download and is not a project dependency.

# Phase 2A: trusses

## Solver
- **Beams and trusses share one equation solver** and nothing else. Beam results were
  compared with version 1 on 3000 generated beams and are identical to the last digit.
- **Every joint has a name**, given when it is added and kept when others are deleted.
- **A joint nobody connected is a mistake to fix, not an instability**, so half-drawn
  trusses get a hint about the next step.
- **A member may not run through a joint without connecting to it.** The drawing would
  look connected when it is not. The message says what to do.
- **Members that cross away from a joint are not connected.**
- **Unstable trusses name the joints that can move**, found from the stiffness matrix
  rather than by counting members. The count can look right for a mechanism.

## Verification
- All expected values in SPEC-2A.md were checked by hand and are correct. The working
  is in the comments of `tests/truss-spec.test.ts`.

## Drawing trusses
- **Beam or Truss is a switch at the top of the opening screen**, not a separate
  page, so the app still opens on a solved example. Each side keeps its own work, undo
  history and file name while you switch.
- **Pick a tool, then click the grid**: Move, Joint, Member, Pin, Roller, Load. A line
  at the top of the canvas says what a click will do. Clicking a pin or roller again
  with the same tool removes it.
- **The grid is 0.5 m.** Typed positions can be anything.
- **A joint placed on a member splits it, and a member drawn through joints connects
  to each one**, because that is what the drawing shows.
- **The view stays still while you edit** and refits only when the truss outgrows it or
  becomes small in it. There are no zoom controls.
- **A load arrow pushes on its joint**, unless a member is in the way. Then it pulls
  from the other side. Supports are drawn above a joint whose members hang below it.
- **The deflected shape is on by default** and can be switched off. Its scale is a
  round number, shown next to it.

## Working for trusses
- **With one pin and one roller, the reactions come first**, from the whole truss.
  With two pins, they come out of the joints along the way.
- **Joints are taken in the order they were added**, choosing the next one with at most
  two unknowns that its two equations can separate.
- **If the joints get stuck, all the working switches to the stiffness method**, with
  the reason in the first step.

## Truss files
- **Trusses use file version 2. Beams are still saved as version 1**, so older copies
  of the app can open them. An older copy that meets a truss says it needs updating.
- **Opening a file switches to Beam or Truss to suit it**, and leaves the other alone.
- **The unsaved work warning covers both sides of the switch**, and names the one that
  is out of sight.

# 2D frames

## Solver
- **A in m² and I in m⁴, as SPEC-FRAMES.md gives them.** Trusses keep mm² for area, so
  their files mean the same as before.
- **Members are read from the left end, or the bottom if vertical, whichever way they
  were drawn.** Signs then do not depend on the order of drawing.
- **Hinges use exact formulas rather than very small stiffness.** A released end has
  exactly zero moment, so a mechanism is still found as unstable.
- **Where every member end at a joint is hinged, and its support is not fixed, the joint
  has no turning of its own.** A moment applied there has nothing to act on, so the app
  asks for it to be removed or a hinge to be cleared.
- **Shear deformation is ignored, as in Euler-Bernoulli theory.** Joints are points with
  no size.
- **A combination is solved with its factored loads.** The frame is linear, so this
  gives the same answer as adding the factored results of each case.
- **Frames and trusses share the checks on joints and members**, so half-drawn frames get
  the same hints about the next step.

## Verification
- All expected values in SPEC-FRAMES.md were checked by hand and are correct. The working
  is in the comments of `tests/frame-spec.test.ts`.
- The three examples were also compared with a separate solver, written in another
  language for this check. It cuts each member into eight pieces and gives each hinge
  its own rotation. All 933 values, over every case and combination, agreed to within
  rounding. That solver is not in the repository.

## Loads
- **Uniform loads are per metre of member, not per metre across.** A sloping member is
  longer than its span, so it carries more in total than the same load on plan.
- **Loads act right and down on the frame, not square to the member.** The solver splits
  each load into parts along and across the member.
- **Factors in combinations are typed by the user.** The user sees every factor, and no
  IS code factors are built in.
- **The examples use factors of 0 or 1 only.** This keeps them easy to check by hand.

## Drawing
- **One diagram at a time.** Examples start on Moment. A blank frame starts on Loads, so
  the joints and loads are easy to see while drawing. Choosing any tool except Move also
  switches to Loads.
- **Trusses and frames share one drawing canvas**, so both draw and drag in the same way.
- **The loads being edited belong to the case on screen.** While a combination is on
  screen, its factored loads are shown and cannot be edited. Loads from different cases
  on the same joint or member are shown as one total.

## Results
- **Largest movements are found anywhere along the members, not only at joints.** The
  search looks for where the movement stops growing.
- **Moment labels show the size only.** The side of the member shows which way it bends.
- **A new combination starts with factor 1 for every case. A case added later starts at
  0 in existing combinations.** Adding a case does not change old results until a factor
  is typed.

## Files
- **Frames use file version 3. Beams stay at version 1 and trusses at version 2.** An
  older copy of the app says it needs updating rather than misreading the file.
- **A file with a mistake the app can explain still opens.** For example, a load placed
  past the end of its member. The app says what is wrong when it solves the frame.
- **A frame file opens on its first combination**, or its first case if it has none.

# Speed

- **Long lists show their first 100 items**, with a count of the rest. Clicking a joint or
  member on the drawing opens it in the list, wherever it is.
- **"Show me how" writes out the first 40 of anything repeated**, then says how many
  follow in the same way. Stiffness tables stop at 30 free movements, or 12 for frames.
- **The structure is drawn once and kept.** Moving the pointer copies it and draws only
  what follows the pointer.
- **One Rust engine solves beams, trusses and frames**, as one model with hinges and
  held directions. TypeScript keeps the checks, names and words.
- **The engine uses sparse Cholesky with node reordering, then corrects the answer
  against the members themselves** in double-length arithmetic. Results are good to
  nearly full precision even when axial stiffness is far larger than bending.
- **It runs in a worker.** The screen always shows a structure with its own answer. If an
  answer takes over 150 ms the numbers go and it says "Solving…". A drag that outruns
  the solver follows a step behind.
- **The WebAssembly file is built, not stored in the repository.** SIMD was tried and made
  no difference.
- **The old TypeScript solver is kept in `tests/reference/`** to compare against. It is not
  in the app.
- **The two solvers agree within 1e-9 of the largest value of each kind** on 3,303
  generated structures. Two cases need care: where every value is zero there is nothing
  to be relative to, and where two peaks are equal the solvers may pick different ones,
  so the values are compared at the same place.
- **"Show me how" for beams no longer writes a line for a shear zero that rounding puts at
  the very end of a segment**, such as "−7.48x = 0, so x = 0 m".
- **The desktop app uses the WebAssembly engine too, not a native call.** A Tauri command
  running the same crate was timed inside the desktop app, copying included. It was
  slower in 11 of 12 cases, and won only for a 10,000-member frame, by 98 ms to 108 ms.
  The numbers are in `bench/native-call.json`.
- **A truss or frame is zoomed out when the middle member length is under 28 px on
  screen.** Joints become dots, supports and releases small marks, loads short arrows with
  no heads or labels, and only the 20 largest values are written. What is selected is drawn
  in full. All the built-in examples stay above 28 px on a narrow phone.
- **Zoomed out, members are drawn thinner, and a click has to be right by a joint to take
  it.** Otherwise the lines merge, and no member could be clicked.
- **A beam is crowded when its supports and loads average under 3 px apart.** It gets the
  same small marks and 20 largest values, and dense diagrams are drawn one bar to a pixel.
- **Peak searches skip a segment only when an upper bound shows it is more than a
  millionth short of a value already reached**, so equal peaks are named as before.

# Bad input

- **Everything has to be within 100 km of the origin.** No structure is larger, and far
  beyond that rounding hides whether it is stable. Files outside this still open, but show
  a message instead of numbers.
- **An answer with any number that is not finite is refused**, in the same words as other
  values too large or too small to solve.
- **Only the first finger or the main mouse button drags.** A second finger is ignored.
- **A file that connects two joints twice still opens** and says so, instead of being refused.

# Verification

- **`VERIFICATION.md` is written by a script, and a test compares it with the app**, so its
  numbers cannot go out of date. Hand values are worked out separately from the app.

# Appearance

- **The interface is laid out like a calculation sheet**: white, ruled, square corners, one
  accent colour, figures right aligned.
- **Shear and moment are filled with ordinates**, the lines used when diagrams are drawn by
  hand, instead of a tint. Very dense drawings keep the tint, which is quicker to draw.
- **Axial diagrams keep red for compression and blue for tension**, as in trusses.
- **`docs/screenshots/before/` holds the old look** for comparison. It can be deleted.

# Opening .std files (v0.3)

## Section units
- **Frames show A in cm² and I in cm⁴, and still keep m² and m⁴.** Files and the solver do
  not change, so old `.civ` files open with the same values and new ones open in version 0.2.
- **Only frames changed.** ROADMAP.md keeps the Beam and Truss screens as they are, so beams
  still take I in m⁴ and trusses A in mm².

## Reading .std files
- **The format was learned from the public help pages, and every sample file is our own.**
  The pages could only be read through a web search, because this project's build machine
  cannot reach them. Where they did not settle a point, the reader refuses it.
- **An unknown command stops the model being solved.** So does a command with nothing under
  it, a file with no FINISH, and a block closed by another block's END.
- **The reader carries on after a mistake**, so one reading lists everything.
- **Numbers in a range need not all exist, but a number written on its own must.** The help
  pages do not say what STAAD does with a missing one.
- **Joints and members made by REPEAT are not read.** Files saved from the STAAD screens list
  them all.
- **A section's sizes come from YD and ZD only where AX or IZ are not given.** T and trapezium
  shapes need AX and IZ.
- **Built-in material names such as E STEEL are refused**, because their values would have to
  come from STAAD's own tables.
- **LIN, TRAP and UMOM loads, springs, offsets and partial releases are named and refused.**
- **Later commands win.** A section, constant or support given twice takes the last one.
- **The lines under a command that is not read are counted in the report**, and an unknown
  command after one is named on its own. Nothing is passed over without being mentioned.

## Import report
- **Opening a `.std` file always shows its report first**, in place of the workspace. The work
  behind it is untouched, and cannot be changed by a stray key while the report is up.
- **The report lists what stops the file first**, then what to check, what was left out and
  what was read, each with its line number. The same finding on several lines is listed once.

## Plane files as frames
- **A plane file opens in Frame mode**, where it can be read, edited and saved as a `.civ`
  file. The `.std` file itself is never written to.
- **Joint 12 is called J12 and member 5 is called M5**, so results can be found by number.
- **Frames can now hold a load on part of a member and a moment on a member.** The engine had
  both. They come only from opened files: there is no button to add one.
- **Frames with either, or with named members, are saved as file version 4.** Any other
  frame is still saved as version 3, which version 0.2.0 opens.
- **Shear deformation is a note, not a reason to refuse.** STAAD includes it by default for
  sections with a depth and for table sections. Refusing those would refuse most real files,
  and ROADMAP.md puts shear deformation in version 0.4. The report says which files are
  affected and how to compare like for like.
- **Local y points up on a member drawn either way.** On an upright member local z stays along
  global Z. This follows the help pages for a BETA of 0.
- **A projected load's distances are measured along the member**, as the help pages say for
  the same load entered on screen.
- **A support held sideways only, or free to slide but not turn, is refused.** Frames have no
  such support.
- **Joints that join nothing are left out with a note.** Two members between the same two
  joints are refused.
- **A truss member with no I gets a large one.** It is hinged at both ends, so this only
  affects its own sag.
- **Section sizes are asked for once, and nothing is filled in.** Table values have to come
  from the engineer.

## Web version and releases
- **The web version follows `main`, and is published only after its tests pass.** It is the
  same app as on the desktop, and everything still runs on the person's own computer.
- **Pages has to be turned on by hand once**, in the repository settings. The workflow cannot
  do it.
- **Releases are still made by hand.** `docs/RELEASING.md` lists the steps, now with the Linux
  files.
