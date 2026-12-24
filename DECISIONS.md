# Decisions

Where the spec left room, the simplest reasonable option was chosen.

## Solver
- **A beam on rollers only is reported as unstable.** It can roll sideways, even
  though vertical loads never push it that way. One support must be a pin or fixed.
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
