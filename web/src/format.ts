/** Two decimals, with a real minus sign and no "-0.00". */
export function num(v: number, digits = 2): string {
  const s = Math.abs(v).toFixed(digits)
  return v < 0 && Number(s) !== 0 ? `−${s}` : s
}
/** The same, but always showing the sign. */
export function signed(v: number, digits = 2): string {
  const s = num(v, digits)
  return s.startsWith('−') ? s : `+${s}`
}
export const tone = (v: number) => (v < 0 ? 'neg' : 'pos')
