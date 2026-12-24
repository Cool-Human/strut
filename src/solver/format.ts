/** Numbers for reading: two decimals, more only when the value is tiny. */
export function format(value: number): string {
  const size = Math.abs(value)
  if (size < 5e-7) return '0'
  const text =
    size < 0.1
      ? String(Number(size.toPrecision(2)))
      : size.toLocaleString('en-GB', { maximumFractionDigits: 2 })
  return value < 0 ? `−${text}` : text
}
