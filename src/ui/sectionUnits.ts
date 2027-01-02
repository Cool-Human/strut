// Frames keep A in m² and I in m⁴, in files and in the solver. Section tables
// give cm² and cm⁴, so that is what the fields show.

const PER_M2 = 1e4
const PER_M4 = 1e8

/** Clears the last digits, where scaling leaves rounding such as 12000.000000000002. */
const tidy = (value: number) => Number(value.toPrecision(14))

export const areaInCm2 = (m2: number) => tidy(m2 * PER_M2)
export const inertiaInCm4 = (m4: number) => tidy(m4 * PER_M4)

// Dividing by a whole number rounds once, so 12000 cm⁴ is exactly the number
// that 0.00012 m⁴ is in a file.
export const areaInM2 = (cm2: number) => cm2 / PER_M2
export const inertiaInM4 = (cm4: number) => cm4 / PER_M4
