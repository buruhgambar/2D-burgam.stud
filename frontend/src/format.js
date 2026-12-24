// Angka gaya Indonesia: koma desimal, titik ribuan, tanda minus tipografis.
const simpan = {}
export function fmt(v, d = 2) {
  if (v === null || v === undefined || !Number.isFinite(+v)) return '–'
  const f = (simpan[d] ??= new Intl.NumberFormat('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d }))
  let t = f.format(Math.abs(v))
  return (v < 0 && /[1-9]/.test(t) ? '−' : '') + t
}
// Angka ringkas: jumlah desimal menyesuaikan besarnya.
export function ringkas(v) {
  const a = Math.abs(v)
  if (!Number.isFinite(a)) return '–'
  if (a === 0) return '0'
  if (a !== 0 && a < 0.001) return v.toExponential(2).replace('.', ',').replace(/-/g, '−')
  if (a >= 1e7) return v.toExponential(3).replace('.', ',').replace(/-/g, '−').replace('+', '')
  return fmt(v, a >= 1000 ? 0 : a >= 100 ? 1 : a >= 1 ? 2 : 4)
}
// Isian pengguna: "1.250,75", "1250.75", dan "-3,5" semuanya diterima.
export function baca(t) {
  let s = String(t).trim().replace(/−/g, '-').replace(/\s/g, '')
  if (s === '') return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) ? parseFloat(s) : NaN
}
export const tulis = (v) => (v === null || v === undefined ? '' : String(+(+v).toPrecision(10)).replace('.', ','))
