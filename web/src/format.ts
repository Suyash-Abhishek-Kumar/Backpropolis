/** Two decimals, with a real minus sign and no "-0.00". Huge numbers look like 2.5e40. */
export function num(v: number, digits = 2): string {
  // Training that blows up reaches numbers far too long to write out.
  if (Math.abs(v) >= 1e6) return v.toExponential(1).replace('e+', 'e').replace('-', '−')
  const s = Math.abs(v).toFixed(digits)
  return v < 0 && Number(s) !== 0 ? `−${s}` : s
}
/** The same, but always showing the sign. */
export function signed(v: number, digits = 2): string {
  const s = num(v, digits)
  return s.startsWith('−') ? s : `+${s}`
}
export const tone = (v: number) => (v < 0 ? 'neg' : 'pos')
