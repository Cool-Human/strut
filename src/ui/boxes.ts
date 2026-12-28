// Finds what is near a place on screen without comparing it with everything.

/** Items filed in a grid of cells. Coordinates are in pixels. */
export class Boxes<T> {
  #cells = new Map<number, T[]>()

  constructor(
    private readonly across: number,
    private readonly down: number,
  ) {}

  /** Files an item in every cell its box touches. */
  add(item: T, left: number, right: number, top: number, bottom: number) {
    this.#each(left, right, top, bottom, (key) => {
      const cell = this.#cells.get(key)
      if (cell) cell.push(item)
      else this.#cells.set(key, [item])
      return false
    })
  }

  /** Whether any item filed near this box passes the test. */
  some(left: number, right: number, top: number, bottom: number, test: (item: T) => boolean): boolean {
    return this.#each(left, right, top, bottom, (key) => this.#cells.get(key)?.some(test) ?? false)
  }

  #each(left: number, right: number, top: number, bottom: number, visit: (key: number) => boolean): boolean {
    // Nothing this far off the screen is seen, and counting cells out there never ends.
    if (![left, right, top, bottom].every((px) => Math.abs(px) < 1e9)) return false
    const last = Math.floor(right / this.across)
    const end = Math.floor(bottom / this.down)
    for (let i = Math.floor(left / this.across); i <= last; i++) {
      for (let j = Math.floor(top / this.down); j <= end; j++) if (visit(i * 1000003 + j)) return true
    }
    return false
  }
}
