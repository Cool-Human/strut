// One formatter: building it each time is slow when thousands are written.
const grouped = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 })

/** Numbers for reading: two decimals, more only when the value is tiny. */
export function format(value: number): string {
  // Clear rounding dust first, or 10.875 can show as 10.87 in one place and
  // 10.88 in another.
  const size = Number(Math.abs(value).toPrecision(10))
  if (size < 5e-7) return '0'
  const text =
    size < 0.1
      ? String(Number(size.toPrecision(2)))
      : grouped.format(size)
  return value < 0 ? `−${text}` : text
}
