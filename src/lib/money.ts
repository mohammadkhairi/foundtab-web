/** Convert cents integer to display string: 1500 → "15.00" */
export function centsToRm(cents: number | null | undefined): string {
  if (cents == null) return '0.00'
  return (cents / 100).toFixed(2)
}

/** Convert RM string from input to cents integer: "15.00" → 1500 */
export function rmToCents(rm: string | number | null | undefined): number {
  if (rm == null || rm === '') return 0
  return Math.round(parseFloat(String(rm)) * 100)
}
