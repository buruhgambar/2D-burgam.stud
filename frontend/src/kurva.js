// Batang lengkung: titik-titik pada parabola, busur lingkaran, dan spline, dibagi menjadi segmen lurus.
import * as M from './model.js'

const jarak = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const deret = (n) => Array.from({ length: n + 1 }, (_, i) => i / n)

// Parabola dari a ke b melalui c; c menentukan tinggi dan letaknya terhadap garis a-b.
export function parabola(a, b, c, n) {
  const L = jarak(a, b), e = [(b.x - a.x) / L, (b.y - a.y) / L], u = (c.x - a.x) * e[0] + (c.y - a.y) * e[1], v = -(c.x - a.x) * e[1] + (c.y - a.y) * e[0]
  if (u <= 0.02 * L || u >= 0.98 * L) throw new Error('Titik lengkung harus berada di antara kedua ujung.')
  return deret(n).map((t) => { const s = t * L, h = (v * s * (L - s)) / (u * (L - u)); return { x: a.x + e[0] * s - e[1] * h, y: a.y + e[1] * s + e[0] * h } })
}

// Busur lingkaran dari a ke b melalui c.
export function busur(a, b, c, n) {
  const d = 2 * (a.x * (c.y - b.y) + c.x * (b.y - a.y) + b.x * (a.y - c.y)), L = jarak(a, b)
  if (Math.abs(d) < 1e-6 * L * L) throw new Error('Ketiga titik segaris, jadi tidak membentuk busur.')
  const q = (p) => p.x * p.x + p.y * p.y
  const o = { x: (q(a) * (c.y - b.y) + q(c) * (b.y - a.y) + q(b) * (a.y - c.y)) / d, y: (q(a) * (b.x - c.x) + q(c) * (a.x - b.x) + q(b) * (c.x - a.x)) / d }
  const r = jarak(o, a), s = (p) => Math.atan2(p.y - o.y, p.x - o.x), P = 2 * Math.PI, m = (v) => ((v % P) + P) % P
  const s0 = s(a), total = m(s(b) - s0), lewat = m(s(c) - s0) < total ? total : total - P
  return deret(n).map((t) => ({ x: o.x + r * Math.cos(s0 + lewat * t), y: o.y + r * Math.sin(s0 + lewat * t) }))
}
// Setengah lingkaran dari a ke b; arah lengkung mengikuti sisi tempat c berada.
export function setengah(a, b, c, n) {
  const s = Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) || 1, m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  return busur(a, b, { x: m.x - (s * (b.y - a.y)) / 2, y: m.y + (s * (b.x - a.x)) / 2 }, n)
}

// Spline kubik alami melalui semua titik, berparameter panjang tali busur. Titik pengendali selalu menjadi titik model.
export function spline(p, n) {
  if (p.length === 2) return deret(n).map((t) => ({ x: p[0].x + t * (p[1].x - p[0].x), y: p[0].y + t * (p[1].y - p[0].y) }))
  const h = p.slice(1).map((q, i) => jarak(p[i], q)), k = p.length
  const turunan = (f) => {                                    // turunan kedua dari sistem tridiagonal
    const a = Array(k).fill(0), d = Array(k).fill(0), M2 = Array(k).fill(0)
    for (let i = 1; i < k - 1; i++) {
      const w = 2 * (h[i - 1] + h[i]) - h[i - 1] * a[i - 1]
      a[i] = h[i] / w
      d[i] = (6 * ((f[i + 1] - f[i]) / h[i] - (f[i] - f[i - 1]) / h[i - 1]) - h[i - 1] * d[i - 1]) / w
    }
    for (let i = k - 2; i > 0; i--) M2[i] = d[i] - a[i] * M2[i + 1]
    return (i, t) => { const A = 1 - t, B = t; return A * f[i] + B * f[i + 1] + (((A ** 3 - A) * M2[i] + (B ** 3 - B) * M2[i + 1]) * h[i] ** 2) / 6 }
  }
  const X = turunan(p.map((q) => q.x)), Y = turunan(p.map((q) => q.y)), total = h.reduce((a, b) => a + b, 0), hasil = [{ ...p[0] }]
  h.forEach((l, i) => { const m = Math.max(1, Math.round((n * l) / total)); for (let j = 1; j <= m; j++) hasil.push(j === m ? { x: p[i + 1].x, y: p[i + 1].y } : { x: X(i, j / m), y: Y(i, j / m) }) })
  return hasil
}

export const LENGKUNG = new Set(['parabola', 'busur', 'spline'])
export function titikLengkung(alat, p, pr) {
  const n = pr.segmen
  if (alat === 'spline') return spline(p, n)
  return (alat === 'parabola' ? parabola : pr.jenisBusur === 'setengah' ? setengah : busur)(p[0], p[1], p[2], n)
}

// Tambahkan batang lengkung; semua segmennya bertanda sama supaya dipilih dan dibebani bersama.
export function tambahLengkung(m, alat, p, pr, isi) {
  const t = titikLengkung(alat, p, pr).map((q) => M.tambahTitik(m, q.x, q.y))
  const nomor = Math.max(0, ...m.batang.map((b) => +(/^L(\d+)$/.exec(b.lengkung || '')?.[1] || 0))) + 1, baru = []
  for (let i = 1; i < t.length; i++) baru.push(...M.tambahBatang(m, t[i - 1], t[i], { ...isi, lengkung: 'L' + nomor }))
  if (isi.lepasI && baru.length) baru.forEach((id, i) => { const b = M.cari(m.batang, id); b.lepasI = i === 0; b.lepasJ = i === baru.length - 1 })
  return baru
}
export const segerombol = (m, id) => { const l = m.batang.find((b) => b.id === id)?.lengkung; return l ? m.batang.filter((b) => b.lengkung === l).map((b) => b.id) : [id] }
