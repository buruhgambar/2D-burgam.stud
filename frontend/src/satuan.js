// Satuan tampilan. Model selalu disimpan dalam kN, m, mm (penampang), dan MPa;
// konversi hanya terjadi saat angka ditulis atau dibaca.
import { fmt, ringkas } from './format.js'

const kgf = 101.971621, tf = 0.101971621, kip = 0.224808943, ft = 3.28083990
export const SISTEM = {
  SI: { nama: 'SI (kN, m)', u: {} },
  kgf: { nama: 'Metrik (kgf, m)', u: { kN: [kgf, 'kgf'], 'kN/m': [kgf, 'kgf/m'], 'kN·m': [kgf, 'kgf·m'], 'kN/m³': [kgf, 'kgf/m³'], MPa: [kgf / 10, 'kgf/cm²'], 'kN·m/rad': [kgf, 'kgf·m/rad'] } },
  tf: { nama: 'Metrik (tf, m)', u: { kN: [tf, 'tf'], 'kN/m': [tf, 'tf/m'], 'kN·m': [tf, 'tf·m'], 'kN/m³': [tf, 'tf/m³'], MPa: [kgf / 10, 'kgf/cm²'], 'kN·m/rad': [tf, 'tf·m/rad'] } },
  Nmm: { nama: 'N, mm', u: { m: [1000, 'mm'], kN: [1000, 'N'], 'kN/m': [1, 'N/mm'], 'kN·m': [1e6, 'N·mm'], 'kN/m³': [1e-6, 'N/mm³'], 'kN·m/rad': [1e6, 'N·mm/rad'] } },
  US: { nama: 'Amerika (kip, ft)', u: { m: [ft, 'ft'], mm: [1 / 25.4, 'in'], kN: [kip, 'kip'], 'kN/m': [kip / ft, 'kip/ft'], 'kN·m': [kip * ft, 'kip·ft'], 'kN/m³': [6.36587, 'pcf'], MPa: [0.145037738, 'ksi'], 'kN·m/rad': [kip * ft, 'kip·ft/rad'] } },
}
let kini = 'SI'
export const setSatuan = (k) => { kini = SISTEM[k] ? k : 'SI' }
const u = (s) => SISTEM[kini].u[s]
export const sat = (s) => u(s)?.[1] ?? s
export const ke = (v, s) => (v === null || v === undefined ? v : v * (u(s)?.[0] ?? 1))
export const dari = (v, s) => (v === null || Number.isNaN(v) ? v : v / (u(s)?.[0] ?? 1))
// Angka berformat dalam satuan tampilan; d = desimal pada satuan dasar.
export function nil(v, s, d = 2) {
  const f = u(s)?.[0]
  return f === undefined ? fmt(v, d) : fmt(v * f, Math.min(6, Math.max(0, d - Math.round(Math.log10(f)))))
}
export const nis = (v, s, d) => `${nil(v, s, d)} ${sat(s)}`
export const rks = (v, s) => `${ringkas(ke(v, s))} ${sat(s)}`
