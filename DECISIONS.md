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
