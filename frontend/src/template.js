// Model siap pakai. Setiap template menghasilkan elemen baru di atas model kosong.
import { modelBaru, tambahTitik, tambahBatang, tambahBidang, cari } from './model.js'
import { PROFIL } from './profil.js'

function rakit(nama, isi) {
  const m = modelBaru()
  m.nama = nama
  const T = (x, y, tumpuan) => { const id = tambahTitik(m, x, y); if (tumpuan) cari(m.titik, id).tumpuan = tumpuan; return id }
  const B = (a, b, k = {}) => tambahBatang(m, a, b, { penampang: 'P1', ...k })
  const Q = (ids, q, kasus = 'DL', k = {}) => ids.forEach((b) => q && m.bebanBatang.push({ id: `Q${m.bebanBatang.length + 1}`, batang: b, kasus, tipe: 'merata', arah: 'Y', a: 0, b: 1, q1: -q, q2: -q, ...k }))
  const F = (t, fx, fy, kasus = 'DL') => (fx || fy) && m.bebanTitik.push({ id: `F${m.bebanTitik.length + 1}`, titik: t, kasus, fx, fy, mz: 0 })
  const lain = (id, nama, jenis) => m.kasus.push({ id, nama, jenis, beratSendiri: 0 })
  isi({ m, T, B, Q, F, lain })
  return m
}
const L = (k, label, satuan, awal, bulat) => ({ k, label, satuan, awal, bulat })
const SENDI = { lepasI: true, lepasJ: true }

function rangka(jenis) {
  return ({ L: W, h, n, P }) => rakit(`Rangka batang ${jenis}`, ({ m, T, B, F }) => {
    n = Math.max(2, 2 * Math.round(n / 2))
    m.penampang.unshift({ id: 'P3', ...PROFIL.find((p) => p.h === 100), material: 'M1', faktorI: 1 })
    const d = W / n, S = { ...SENDI, penampang: 'P3' }
    if (jenis === 'Warren') {
      const b = [], a = []
      for (let i = 0; i <= n; i++) b.push(T(i * d, 0, i === 0 ? 'sendi' : i === n ? 'rol' : ''))
      for (let i = 0; i < n; i++) a.push(T((i + 0.5) * d, h))
      for (let i = 0; i < n; i++) { B(b[i], b[i + 1], S); B(b[i], a[i], S); B(a[i], b[i + 1], S); if (i) B(a[i - 1], a[i], S) }
      a.forEach((t) => F(t, 0, -P))
      return
    }
    const b = [], a = []
    for (let i = 0; i <= n; i++) { b.push(T(i * d, 0, i === 0 ? 'sendi' : i === n ? 'rol' : '')); a.push(T(i * d, h)) }
    for (let i = 0; i <= n; i++) {
      B(b[i], a[i], S)
      if (i === n) break
      B(b[i], b[i + 1], S); B(a[i], a[i + 1], S)
      const kiri = i < n / 2
      if ((jenis === 'Pratt') === kiri) B(a[i], b[i + 1], S)
      else B(b[i], a[i + 1], S)
    }
    a.forEach((t, i) => F(t, 0, i === 0 || i === n ? -P / 2 : -P))
  })
}

export const TEMPLATE = [
  { id: 'balok', nama: 'Balok sederhana', param: [L('L', 'Bentang', 'm', 6), L('q', 'Beban merata', 'kN/m', 10), L('P', 'Beban titik tengah', 'kN', 0)],
    buat: ({ L: W, q, P }) => rakit('Balok sederhana', ({ T, B, Q, F }) => {
      const a = T(0, 0, 'sendi'), c = P ? T(W / 2, 0) : null, b = T(W, 0, 'rol')
      Q(B(a, b), q); if (c) F(c, 0, -P)
    }) },
  { id: 'kantilever', nama: 'Kantilever', param: [L('L', 'Panjang', 'm', 3), L('q', 'Beban merata', 'kN/m', 5), L('P', 'Beban ujung', 'kN', 10)],
    buat: ({ L: W, q, P }) => rakit('Kantilever', ({ T, B, Q, F }) => { const a = T(0, 0, 'jepit'), b = T(W, 0); Q(B(a, b), q); F(b, 0, -P) }) },
  { id: 'menerus', nama: 'Balok menerus', param: [L('n', 'Jumlah bentang', '', 3, true), L('L', 'Bentang', 'm', 5), L('q', 'Beban merata', 'kN/m', 15)],
    buat: ({ n, L: W, q }) => rakit('Balok menerus', ({ T, B, Q }) => {
      let a = T(0, 0, 'sendi')
      for (let i = 1; i <= n; i++) { const b = T(i * W, 0, 'rol'); Q(B(a, b), q); a = b }
    }) },
  { id: 'portal', nama: 'Portal', param: [L('L', 'Bentang', 'm', 6), L('H', 'Tinggi', 'm', 4), L('q', 'Beban merata', 'kN/m', 20), L('F', 'Beban lateral', 'kN', 15)],
    buat: ({ L: W, H, q, F: f }) => rakit('Portal', ({ T, B, Q, F, lain }) => {
      lain('W', 'Beban angin', 'angin')
      const a = T(0, 0, 'jepit'), b = T(0, H), c = T(W, H), d = T(W, 0, 'jepit')
      B(a, b); Q(B(b, c), q); B(d, c); F(b, f, 0, 'W')
    }) },
  { id: 'bertingkat', nama: 'Portal bertingkat', param: [L('nb', 'Jumlah bentang', '', 3, true), L('nl', 'Jumlah lantai', '', 3, true), L('L', 'Bentang', 'm', 6), L('H', 'Tinggi lantai', 'm', 4), L('q', 'Beban mati', 'kN/m', 20), L('ql', 'Beban hidup', 'kN/m', 10), L('F', 'Gempa lantai atas', 'kN', 60)],
    buat: ({ nb, nl, L: W, H, q, ql, F: f }) => rakit('Portal bertingkat', ({ m, T, B, Q, F, lain }) => {
      lain('E', 'Beban gempa', 'gempa')
      m.penampang.push({ id: 'P3', ...PROFIL.find((p) => p.h === 300 && p.b === 300), material: 'M1', faktorI: 1 })
      m.penampang[0] = { id: 'P1', ...PROFIL.find((p) => p.h === 400 && p.b === 200), material: 'M1', faktorI: 1 }
      for (let j = 0; j <= nl; j++) for (let i = 0; i <= nb; i++) {
        T(i * W, j * H, j ? '' : 'jepit')
        if (j) B(T(i * W, (j - 1) * H), T(i * W, j * H), { penampang: 'P3' })
      }
      for (let j = 1; j <= nl; j++) {
        for (let i = 0; i < nb; i++) { const b = B(T(i * W, j * H), T((i + 1) * W, j * H)); Q(b, q); Q(b, ql, 'LL') }
        F(T(0, j * H), (f * j) / nl, 0, 'E')
      }
    }) },
  { id: 'gable', nama: 'Portal gable', param: [L('L', 'Bentang', 'm', 18), L('H', 'Tinggi kolom', 'm', 6), L('f', 'Tinggi atap', 'm', 2), L('q', 'Beban atap', 'kN/m', 5)],
    buat: ({ L: W, H, f, q }) => rakit('Portal gable', ({ T, B, Q }) => {
      const a = T(0, 0, 'sendi'), b = T(0, H), c = T(W / 2, H + f), d = T(W, H), e = T(W, 0, 'sendi')
      B(a, b); Q([...B(b, c), ...B(c, d)], q, 'DL', { arah: 'YP' }); B(e, d)
    }) },
  ...['Pratt', 'Howe', 'Warren'].map((j) => ({ id: j.toLowerCase(), nama: `Rangka ${j}`, param: [L('L', 'Bentang', 'm', 12), L('h', 'Tinggi', 'm', 2), L('n', 'Jumlah panel', '', 6, true), L('P', 'Beban tiap titik', 'kN', 10)], buat: rangka(j) })),
  { id: 'pelengkung', nama: 'Pelengkung parabola', param: [L('L', 'Bentang', 'm', 12), L('f', 'Tinggi busur', 'm', 4), L('n', 'Jumlah segmen', '', 16, true), L('q', 'Beban mendatar', 'kN/m', 10)],
    buat: ({ L: W, f, n, q }) => rakit('Pelengkung parabola', ({ T, B, Q }) => {
      const t = []
      for (let i = 0; i <= n; i++) { const x = (i / n) * W; t.push(T(x, (4 * f * x * (W - x)) / W / W, i === 0 || i === n ? 'sendi' : '')) }
      for (let i = 0; i < n; i++) Q(B(t[i], t[i + 1], { lengkung: 'L1' }), q, 'DL', { arah: 'YP' })
    }) },
  { id: 'dinding', nama: 'Shear wall', param: [L('B', 'Lebar', 'm', 4), L('H', 'Tinggi', 'm', 12), L('t', 'Tebal', 'mm', 250), L('F', 'Gaya di puncak', 'kN', 300)],
    buat: ({ B: W, H, t, F: f }) => rakit('Shear wall', ({ m, T, F, lain }) => {
      lain('E', 'Beban gempa', 'gempa')
      const p = [T(0, 0), T(W, 0), T(W, H), T(0, H)]
      tambahBidang(m, p, { material: 'M2', tebal: t, nx: 8, ny: Math.min(30, Math.max(4, Math.round((8 * H) / W))), tumpuTepi: [true, false, false, false] })
      F(p[2], f / 2, 0, 'E'); F(p[3], f / 2, 0, 'E')
    }) },
  { id: 'plastis', nama: 'Portal pushover', param: [L('L', 'Bentang', 'm', 7), L('H1', 'Tinggi kolom kiri', 'm', 4), L('H2', 'Tinggi kolom kanan', 'm', 5.9), L('G', 'Gravitasi tiap kolom', 'kN', 500), L('H', 'Beban H (λ = 1)', 'kN', 90), L('Q', 'Beban Q (λ = 1)', 'kN', 120)],
    buat: ({ L: W, H1, H2, G, H, Q: q }) => rakit('Portal pushover', ({ m, T, B, F, lain }) => {
      lain('P', 'Beban dorong', 'lain')
      Object.assign(m.material[0], { nama: 'Baja fy 250', fy: 250, b: 0 })
      m.penampang = [['P1', 400, 200, 12, 8], ['P2', 350, 180, 14, 9], ['P3', 400, 180, 12, 9]].map(([id, h, b, tf, tw]) => ({ id, nama: `I ${h}×${b}×${tw}×${tf}`, jenis: 'I', h, b, tw, tf, r: 0, material: 'M1', faktorI: 1 }))
      const s = () => ({ sendi: [{ pos: 0 }, { pos: 1 }] })
      const y = Math.max(H1, H2), a = T(0, y - H1, 'jepit'), b = T(0, y), e = T(W / 2, y), c = T(W, y), d = T(W, y - H2, 'jepit')
      B(a, b, { penampang: 'P2', ...s() }); B(b, e, s()); B(e, c, s()); B(c, d, { penampang: 'P3', ...s() })
      F(b, 0, -G); F(c, 0, -G); F(b, H, 0, 'P'); F(e, 0, -q, 'P')
      Object.assign(m.analisis.pushover, { aktif: true, tetap: 'k:DL', dorong: 'k:P', titik: b, target: 150 })
    }) },
]
