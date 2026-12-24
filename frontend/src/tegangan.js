// Tegangan elemen bidang dari perpindahan titik jaring. Dipakai untuk bingkai animasi, yang hanya
// menyimpan perpindahan; rumusnya sama dengan backend/bidang.py.
const simpan = new WeakMap()

function matriks(m, jaring) {
  if (simpan.has(jaring)) return simpan.get(jaring)
  const h = {}
  for (const [id, j] of Object.entries(jaring)) {
    const b = m.bidang.find((x) => x.id === id), t = b && m.material.find((x) => x.id === b.material)
    if (!t) continue
    const E = t.E * 1000 * (b.faktorE || 1), v = t.nu ?? 0.2, reg = b.kondisi === 'regangan'
    const k = reg ? E / (1 + v) / (1 - 2 * v) : E / (1 - v * v), D = reg ? [k * (1 - v), k * v, (k * (1 - 2 * v)) / 2] : [k, k * v, (k * (1 - v)) / 2]
    h[id] = { reg, v, el: j.xy.map((X) => {
      const dN = X.length === 3 ? [[-1, 1, 0], [-1, 0, 1]] : [[-0.25, 0.25, 0.25, -0.25], [-0.25, -0.25, 0.25, 0.25]]
      const J = [0, 1].map((a) => [0, 1].map((c) => dN[a].reduce((s, n, i) => s + n * X[i][c], 0))), det = J[0][0] * J[1][1] - J[0][1] * J[1][0]
      const dx = X.map((_, i) => (J[1][1] * dN[0][i] - J[0][1] * dN[1][i]) / det), dy = X.map((_, i) => (J[0][0] * dN[1][i] - J[1][0] * dN[0][i]) / det)
      return [dx, dy, D]
    }) }
  }
  simpan.set(jaring, h)
  return h
}
export function hitungTegangan(m, jaring, titik) {
  const M = matriks(m, jaring), h = {}
  for (const [id, j] of Object.entries(jaring)) if (M[id]) {
    const { reg, v, el } = M[id]
    h[id] = { teg: el.map(([dx, dy, D], n) => {
      let ex = 0, ey = 0, g = 0
      j.sel[n].forEach((t, i) => { const u = titik[t]; if (u) { ex += dx[i] * u[0]; ey += dy[i] * u[1]; g += dy[i] * u[0] + dx[i] * u[1] } })
      const sx = (D[0] * ex + D[1] * ey) / 1000, sy = (D[1] * ex + D[0] * ey) / 1000, t = (D[2] * g) / 1000, c = (sx + sy) / 2, r = Math.hypot((sx - sy) / 2, t), sz = reg ? v * (sx + sy) : 0
      return [sx, sy, t, c + r, c - r, Math.sqrt(Math.max(0, ((sx - sy) ** 2 + (sy - sz) ** 2 + (sz - sx) ** 2) / 2 + 3 * t * t))]
    }) }
  }
  return h
}
// Tegangan satu set hasil: dari server bila ada, atau dihitung dari perpindahan titik jaringnya.
export function teganganSet(m, jaring, set) {
  if (set?.bidang && Object.keys(set.bidang).length) return set.bidang
  if (!jaring || !set || set.jenis === 'ragam' || set.jenis === 'selubung' || !Object.keys(jaring).length || !set.titik[Object.values(jaring)[0].sel[0][0]]) return null
  return hitungTegangan(m, jaring, set.titik)
}
// Garis luar satu bidang: sisi elemen yang hanya dimiliki satu elemen. Isi: [[titik, x, y], [titik, x, y]].
const batasSimpan = new WeakMap()
export function batasJaring(j) {
  let h = batasSimpan.get(j)
  if (!h) {
    const sisi = new Map()
    j.sel.forEach((s, n) => s.forEach((a, i) => { const q = (i + 1) % s.length, b = s[q], k = a < b ? a + '~' + b : b + '~' + a; sisi.has(k) ? sisi.set(k, null) : sisi.set(k, [[a, ...j.xy[n][i]], [b, ...j.xy[n][q]]]) }))
    batasSimpan.set(j, (h = [...sisi.values()].filter(Boolean)))
  }
  return h
}

export const PADA_BATANG = new Set(['s1', 's2', 'vm', 'sb', 'tb'])
// Tegangan batang (tarik positif, MPa) di tiap potongan dan tiap serat dari bawah ke atas, dengan urutan
// kolom sama seperti TEGANGAN: σ = N/A − M y/I dan τ = V Q/(I b).
let terakhir = {}                                            // cukup satu, supaya ratusan bingkai animasi tidak memenuhi memori
export function teganganBatang(m, sifat, set) {
  if (!sifat || !set || set.jenis === 'ragam' || set.jenis === 'selubung') return null
  if (terakhir.batang === set.batang && terakhir.sifat === sifat) return terakhir.h
  const h = {}
  terakhir = { batang: set.batang, sifat, h }
  const maks = set.jenis === 'spektrum'                       // respons spektrum tidak bertanda: tepi terjauh yang menentukan
  for (const b of m.batang) {
    const r = set.batang[b.id], p = sifat[`${b.penampang}|${b.putar ? 1 : 0}`]
    if (!r?.N || !p) continue
    const n = p.geser.length, H = p.atas - p.bawah
    h[b.id] = { s: r.s, bawah: p.bawah / 1000, atas: p.atas / 1000, teg: r.s.map((_, i) => p.geser.map((f, c) => {
      const y = p.bawah + (H * c) / (n - 1), t = (r.V[i] * 1e3 * (c === 0 || c === n - 1 ? 0 : f)), a = (r.N[i] * 1e3) / p.A, l = (r.M[i] * 1e6 * y) / p.I
      const s = maks ? Math.abs(a) + Math.abs(l) : a - l, R = Math.hypot(s / 2, t)
      return [0, 0, 0, s / 2 + R, s / 2 - R, Math.sqrt(s * s + 3 * t * t), s, t]
    })) }
  }
  return h
}
// Tegangan batang terbesar dan terkecil beserta letaknya.
export function ekstremBatang(teg, k) {
  let maks = null, min = null
  for (const [id, b] of Object.entries(teg || {})) b.teg.forEach((r, i) => r.forEach((t) => { if (!maks || t[k] > maks.v) maks = { v: t[k], b: id, s: b.s[i] }; if (!min || t[k] < min.v) min = { v: t[k], b: id, s: b.s[i] } }))
  return { maks, min }
}

// Rentang warna untuk seluruh animasi, dari paling banyak 40 bingkai supaya cepat.
const rentangSimpan = new WeakMap()
export function rentangTegangan(m, jaring, sets, k, sifat) {
  let c = rentangSimpan.get(sets)
  if (!c) rentangSimpan.set(sets, (c = {}))
  if (!c[k]) {
    let a = -Infinity, i = Infinity
    const l = Math.max(1, Math.floor(sets.length / 40)), uji = (t) => { if (t[k] > a) a = t[k]; if (t[k] < i) i = t[k] }
    sets.forEach((s, n) => {
      if (n % l && n !== sets.length - 1) return
      if (k < 6) for (const b of Object.values(teganganSet(m, jaring, s) || {})) b.teg.forEach(uji)
      if (k > 2) for (const b of Object.values(teganganBatang(m, sifat, s) || {})) b.teg.forEach((r) => r.forEach(uji))
    })
    c[k] = [i, a]
  }
  return c[k]
}
