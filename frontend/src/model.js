// Data model dan operasi penyuntingannya. Fungsi di sini mengubah objek model yang diberikan;
// salinan untuk undo diurus oleh toko.js.
import { PROFIL } from './profil.js'

export const VERSI = 1
export const EPS = 1e-4

export function modelBaru() {
  return {
    versi: VERSI, nama: 'Proyek baru',
    material: [
      { id: 'M1', nama: 'Baja BJ37', jenis: 'baja', E: 200000, gamma: 78.5, alfa: 1.2e-5, nu: 0.3, fy: 240, fu: 370, b: 0.01 },
      { id: 'M2', nama: 'Beton fc 25', jenis: 'beton', E: 23500, gamma: 24, alfa: 1e-5, nu: 0.2, fc: 25, e0: 0.002, fcu: 5, ecu: 0.006 },
      { id: 'M3', nama: 'Tulangan BJTS 420B', jenis: 'tulangan', E: 200000, gamma: 78.5, alfa: 1.2e-5, nu: 0.3, fy: 420, b: 0.01 },
    ],
    penampang: [
      { id: 'P1', ...PROFIL.find((p) => p.h === 300 && p.b === 150), material: 'M1', faktorI: 1 },
      { id: 'P2', nama: 'Beton 300×500', jenis: 'persegi', b: 300, h: 500, material: 'M2', faktorI: 1 },
    ],
    titik: [], batang: [], bidang: [], anotasi: [], catatan: '',
    kasus: [{ id: 'DL', nama: 'Beban mati', jenis: 'mati', beratSendiri: 0 }, { id: 'LL', nama: 'Beban hidup', jenis: 'hidup', beratSendiri: 0 }],
    kombinasi: [], bebanTitik: [], bebanBatang: [], bebanBidang: [],
    desain: { lendutHidup: 360, lendutTotal: 240, selimut: 40, dUtama: 16, dSengkang: 10, kaki: 2, tulangan: '', kayuBasah: false, kayuBerulang: false,
      sistem: 'biasa', Cd: 5.5, Ie: 1, batasSimpangan: 0.02, rho: 1, Ry: null, dDinding: 13, selimutDinding: 20,
      dBaut: 20, mutuBaut: 'A325-N', fyPelat: 240, fuPelat: 370, fexx: 482, fcPondasi: 25, rasioA: 1, fuAngkur: 400 },
    analisis: {
      pdelta: { aktif: false },
      modal: { aktif: false, jumlah: 6, massaBatang: true, sumberMassa: { DL: 1 } },
      spektrum: { aktif: false, Ss: 0.8, S1: 0.4, kelas: 'SD', TL: 12, R: 8, Ie: 1, redaman: 5, arah: 'x', gabung: 'CQC', tipe: 'lain', skalakan: true },
      pushover: { aktif: false, metode: 'sendi', tetap: '', dorong: 'auto-ragam', titik: '', arah: 'x', target: 100, langkah: 100, pdelta: false },
      riwayat: { aktif: false, metode: 'elastik', tetap: '', arah: 'x', redaman: 5, dt: 0.01, dtHitung: null, skala: 1, ekor: 2, data: [], sumber: '', pdelta: false },
    },
  }
}

// Berkas lama atau rusak sebagian dilengkapi dengan nilai awal.
export function lengkapi(m) {
  const d = modelBaru()
  if (!m || typeof m !== 'object' || !Array.isArray(m.titik) || !Array.isArray(m.batang)) throw new Error('Berkas ini bukan model burgam.stud.')
  if ((m.versi || 1) > VERSI) throw new Error('Berkas dibuat dengan versi aplikasi yang lebih baru.')
  const h = { ...d, ...m }
  for (const k of ['material', 'penampang', 'titik', 'batang', 'bidang', 'kasus', 'kombinasi', 'bebanTitik', 'bebanBatang', 'bebanBidang', 'anotasi'])
    if (!Array.isArray(h[k])) h[k] = d[k]
  h.desain = { ...d.desain, ...(m.desain || {}) }
  h.analisis = Object.fromEntries(Object.entries(d.analisis).map(([k, v]) => [k, { ...v, ...(m.analisis?.[k] || {}) }]))
  return h
}

export function idBaru(daftar, awalan) {
  let n = 0
  for (const x of daftar) {
    const c = new RegExp(`^${awalan}(\\d+)$`).exec(x.id)
    if (c) n = Math.max(n, +c[1])
  }
  return awalan + (n + 1)
}
export const cari = (daftar, id) => daftar.find((x) => x.id === id)
export const petaTitik = (m) => Object.fromEntries(m.titik.map((t) => [t.id, t]))

const bulat = (v) => Math.round(v * 1e6) / 1e6

export function letakPada(a, b, p) {
  const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2
  return { t, d: Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y), L: Math.sqrt(L2) }
}

// Titik di (x, y): dipakai yang sudah ada, atau dibuat baru. Batang yang dilewati ikut dipecah.
export function tambahTitik(m, x, y) {
  x = bulat(x); y = bulat(y)
  const ada = m.titik.find((t) => Math.hypot(t.x - x, t.y - y) < EPS)
  if (ada) return ada.id
  const n = { id: idBaru(m.titik, 'N'), x, y, tumpuan: '' }
  m.titik.push(n)
  const P = petaTitik(m)
  for (const b of [...m.batang]) {
    const l = letakPada(P[b.i], P[b.j], n)
    if (l.d < EPS && l.t * l.L > EPS && (1 - l.t) * l.L > EPS) pecah(m, b, l.t, n.id)
  }
  return n.id
}

function pecah(m, b, r, nid) {
  const c = structuredClone(b)
  c.id = idBaru(m.batang, 'B')
  c.i = nid
  b.j = nid
  if (b.sambungan) { const { i, j } = b.sambungan; b.sambungan = i ? { i } : undefined; c.sambungan = j ? { j } : undefined }
  c.lepasI = false
  b.lepasJ = false
  const s = b.sendi || []
  b.sendi = s.filter((h) => h.pos < r).map((h) => ({ ...h, pos: h.pos / r }))
  c.sendi = s.filter((h) => h.pos >= r).map((h) => ({ ...h, pos: (h.pos - r) / (1 - r) }))
  m.batang.splice(m.batang.indexOf(b) + 1, 0, c)
  // beban trapesium diurai dulu supaya tetap tepat setelah batangnya terpotong
  m.bebanBatang = m.bebanBatang.flatMap((q) => (q.batang === b.id && q.tipe === 'trapesium' ? uraiTrapesium(q) : [q]))
  m.bebanBatang.forEach((q, i) => { if (m.bebanBatang.findIndex((x) => x.id === q.id) !== i) q.id = idBaru(m.bebanBatang, 'Q') })
  for (const q of m.bebanBatang.filter((q) => q.batang === b.id)) {
    const baru = (isi) => m.bebanBatang.push({ ...q, ...isi, id: idBaru(m.bebanBatang, 'Q') })
    if (q.tipe === 'suhu') baru({ batang: c.id })
    else if (q.tipe === 'merata') {
      const a = q.a ?? 0, e = q.b ?? 1, q1 = q.q1, q2 = q.q2 ?? q.q1
      const di = (t) => q1 + ((q2 - q1) * (t - a)) / (e - a)
      if (e > r + 1e-9) baru({ batang: c.id, a: Math.max(0, (a - r) / (1 - r)), b: (e - r) / (1 - r), q1: di(Math.max(a, r)), q2 })
      if (a < r - 1e-9) Object.assign(q, { a: a / r, b: Math.min(1, e / r), q1, q2: di(Math.min(e, r)) })
      else m.bebanBatang.splice(m.bebanBatang.indexOf(q), 1)
    } else if (q.a > r) Object.assign(q, { batang: c.id, a: (q.a - r) / (1 - r) })
    else q.a /= r
  }
  return c
}

// Batang baru dari titik a ke b, terpotong di setiap titik yang dilewatinya.
export function tambahBatang(m, a, b, isi) {
  if (a === b) return []
  const P = petaTitik(m)
  const lewat = m.titik.filter((n) => n.id !== a && n.id !== b)
    .map((n) => ({ id: n.id, ...letakPada(P[a], P[b], n) }))
    .filter((q) => q.d < EPS && q.t > 0 && q.t < 1).sort((p, q) => p.t - q.t).map((q) => q.id)
  const urut = [a, ...lewat, b], baru = []
  for (let k = 0; k < urut.length - 1; k++) {
    const [i, j] = [urut[k], urut[k + 1]]
    if (m.batang.some((x) => (x.i === i && x.j === j) || (x.i === j && x.j === i))) continue
    const id = idBaru(m.batang, 'B')
    m.batang.push({ id, i, j, lepasI: false, lepasJ: false, sendi: [], ...isi })
    baru.push(id)
  }
  return baru
}

export function tambahBidang(m, titik, isi) {
  const id = idBaru(m.bidang, 'D')
  m.bidang.push({ id, titik, tebal: 200, elemen: titik.length === 3 ? 'CST' : 'Q4', kondisi: 'tegangan', nx: 6, ny: 6, faktorE: 1, tumpuTepi: titik.map(() => false), ...isi })
  samakanJaring(m, id, true)
  return id
}

// Bidang yang berbagi sisi harus dibagi sama banyak supaya titik jaringnya bertemu. Pembagian bidang `id`
// diteruskan ke tetangganya; bidang yang baru digambar justru mengikuti tetangga yang sudah ada.
export function samakanJaring(m, id, baru = false, arah = null) {
  const grup = (b, k) => `${b.id}|${b.titik.length === 3 || k % 2 === 0 ? 'nx' : 'ny'}`, sisi = {}, tetangga = {}
  for (const b of m.bidang) b.titik.forEach((t, k) => (sisi[[t, b.titik[(k + 1) % b.titik.length]].sort().join('~')] ??= []).push(grup(b, k)))
  for (const g of Object.values(sisi)) for (const a of g) for (const b of g) if (a !== b) (tetangga[a] ??= new Set()).add(b)
  const B = Object.fromEntries(m.bidang.map((b) => [b.id, b])), nilai = (g) => { const [i, k] = g.split('|'); return B[i][k] }
  for (const k of arah ? [arah] : ['nx', 'ny']) {
    if (B[id].titik.length === 3 && k === 'ny') continue
    const isi = new Set([`${id}|${k}`]), antre = [...isi]
    while (antre.length) for (const t of tetangga[antre.pop()] || []) if (!isi.has(t)) { isi.add(t); antre.push(t) }
    const lain = [...isi].filter((g) => !g.startsWith(id + '|')), n = baru && lain.length ? Math.max(...lain.map(nilai)) : nilai(`${id}|${k}`)
    for (const g of isi) { const [i, q] = g.split('|'); B[i][q] = n; if (B[i].titik.length === 3) B[i].nx = B[i].ny = n }
  }
}

// Beban trapesium sebagai beban linear berurutan: naik, rata, turun.
export function uraiTrapesium({ c, d, q, ...b }) {
  return [[b.a, c, 0, q], [c, d, q, q], [d, b.b, q, 0]].filter((x) => x[1] - x[0] > 1e-9).map(([a, e, q1, q2]) => ({ ...b, tipe: 'merata', a, b: e, q1, q2 }))
}

// Buang titik tanpa elemen dan beban yang kehilangan induknya.
export function bersihkan(m) {
  const T = new Set([...m.batang.flatMap((b) => [b.i, b.j]), ...m.bidang.flatMap((b) => b.titik)])
  m.titik = m.titik.filter((t) => T.has(t.id))
  const B = new Set(m.batang.map((b) => b.id)), D = new Set(m.bidang.map((b) => b.id)), K = new Set(m.kasus.map((k) => k.id))
  m.bebanTitik = m.bebanTitik.filter((q) => T.has(q.titik) && K.has(q.kasus))
  m.bebanBatang = m.bebanBatang.filter((q) => B.has(q.batang) && K.has(q.kasus))
  m.bebanBidang = m.bebanBidang.filter((q) => D.has(q.bidang) && K.has(q.kasus))
  for (const k of ['pushover', 'riwayat']) {
    const a = m.analisis[k]
    if (a.titik && !T.has(a.titik)) a.titik = ''
    for (const f of ['tetap', 'dorong']) {
      const [j, i] = (a[f] || '').split(':')
      if (i && !(j === 'k' ? K.has(i) : m.kombinasi.some((c) => c.id === i))) a[f] = ''
    }
  }
  return m
}

export function hapus(m, pilih) {
  m.anotasi = m.anotasi.filter((x) => !(pilih.anotasi || []).includes(x.id))
  const t = new Set(pilih.titik), b = new Set(pilih.batang), d = new Set(pilih.bidang)
  m.batang = m.batang.filter((x) => !b.has(x.id) && !t.has(x.i) && !t.has(x.j))
  m.bidang = m.bidang.filter((x) => !d.has(x.id) && !x.titik.some((n) => t.has(n)))
  return bersihkan(m)
}

// Pindahkan titik; titik yang jatuh tepat di titik lain digabung.
export function pindah(m, ids, dx, dy) {
  const S = new Set(ids)
  for (const t of m.titik) if (S.has(t.id)) { t.x = bulat(t.x + dx); t.y = bulat(t.y + dy) }
  for (const id of ids) {
    const a = cari(m.titik, id)
    const c = a && m.titik.find((t) => t !== a && Math.hypot(t.x - a.x, t.y - a.y) < EPS)
    if (!c) continue
    const g = (x) => (x === id ? c.id : x)
    for (const b of m.batang) { b.i = g(b.i); b.j = g(b.j) }
    for (const b of m.bidang) b.titik = b.titik.map(g)
    for (const q of m.bebanTitik) q.titik = g(q.titik)
    c.tumpuan ||= a.tumpuan
    m.titik = m.titik.filter((t) => t !== a)
  }
  // batang yang menjadi ganda disatukan; bebannya yang ganda ikut dibuang
  const ada = new Set()
  m.batang = m.batang.filter((b) => { const k = [b.i, b.j].sort().join('~'); if (b.i === b.j || ada.has(k)) return false; ada.add(k); return true })
  // titik yang mendarat di tengah batang lain langsung disambung
  for (const id of ids) {
    const n = cari(m.titik, id), P = petaTitik(m)
    if (n) for (const b of [...m.batang]) if (b.i !== id && b.j !== id) { const l = letakPada(P[b.i], P[b.j], n); if (l.d < EPS && l.t * l.L > EPS && (1 - l.t) * l.L > EPS) pecah(m, b, l.t, id) }
  }
  m.bidang = m.bidang.filter((b) => new Set(b.titik).size === b.titik.length)
  return bersihkan(m)
}

// Gandakan elemen terpilih n kali dengan jarak (dx, dy), termasuk tumpuan dan bebannya.
export function gandakan(m, pilih, dx, dy, n) {
  const P = petaTitik(m), hasil = { titik: [], batang: [], bidang: [] }
  const asalB = m.batang.filter((b) => pilih.batang.includes(b.id)).map((b) => structuredClone(b))
  const asalD = m.bidang.filter((b) => pilih.bidang.includes(b.id)).map((b) => structuredClone(b))
  const bebT = structuredClone(m.bebanTitik), bebB = structuredClone(m.bebanBatang), bebD = structuredClone(m.bebanBidang)
  const asalT = structuredClone(P)
  const nomor = () => Math.max(0, ...m.batang.map((b) => +(/^L(\d+)$/.exec(b.lengkung || '')?.[1] || 0))) + 1
  for (let k = 1; k <= n; k++) {
    const peta = {}, lk = {}
    const salin = (id) => {
      if (peta[id]) return peta[id]
      const o = asalT[id], jumlah = m.titik.length
      const b = tambahTitik(m, o.x + k * dx, o.y + k * dy)
      if (m.titik.length > jumlah) {
        const t = cari(m.titik, b)
        Object.assign(t, { ...structuredClone(o), id: b, x: t.x, y: t.y })
        for (const q of bebT.filter((q) => q.titik === id)) m.bebanTitik.push({ ...q, titik: b, id: idBaru(m.bebanTitik, 'F') })
      }
      return (peta[id] = b)
    }
    for (const b of asalB) {
      const { id, i, j, ...isi } = b
      if (isi.lengkung) isi.lengkung = lk[isi.lengkung] ??= 'L' + nomor()
      const baru = tambahBatang(m, salin(i), salin(j), structuredClone(isi))
      if (baru.length === 1) for (const q of bebB.filter((q) => q.batang === id)) m.bebanBatang.push({ ...q, batang: baru[0], id: idBaru(m.bebanBatang, 'Q') })
      hasil.batang.push(...baru)
    }
    for (const b of asalD) {
      const { id, titik, ...isi } = b
      const sudut = titik.map(salin), sama = m.bidang.find((x) => x.titik.length === sudut.length && x.titik.every((t) => sudut.includes(t)))
      if (sama) continue
      const baru = tambahBidang(m, sudut, structuredClone(isi))
      for (const q of bebD.filter((q) => q.bidang === id)) m.bebanBidang.push({ ...q, bidang: baru, id: idBaru(m.bebanBidang, 'E') })
      hasil.bidang.push(baru)
    }
  }
  return hasil
}

// Respons spektrum ikut kombinasi lewat kunci faktor RS.
export const pakaiSpektrum = (m) => m.kombinasi.some((c) => c.faktor.RS)

// Kombinasi beban terfaktor SNI 1727:2020 menurut jenis kasus beban.
export function kombinasiSNI(m) {
  const per = (j) => m.kasus.filter((k) => k.jenis === j).map((k) => k.id)
  const [D, L, W, E] = ['mati', 'hidup', 'angin', 'gempa'].map(per)
  const isi = (d) => Object.fromEntries(d.flatMap(([ids, f]) => ids.map((i) => [i, f])))
  const h = []
  const tambah = (nama, f) => h.push({ nama, faktor: isi(f) })
  if (D.length) tambah('1,4D', [[D, 1.4]])
  if (L.length) tambah('1,2D + 1,6L', [[D, 1.2], [L, 1.6]])
  for (const w of W) for (const [t, s] of [['+', 1], ['−', -1]]) {
    tambah(`1,2D ${t} 1,0${w} + 1,0L`, [[D, 1.2], [[w], s], [L, 1]])
    tambah(`0,9D ${t} 1,0${w}`, [[D, 0.9], [[w], s]])
  }
  for (const e of E) for (const [t, s] of [['+', 1], ['−', -1]]) {
    tambah(`1,2D ${t} 1,0${e} + 1,0L`, [[D, 1.2], [[e], s], [L, 1]])
    tambah(`0,9D ${t} 1,0${e}`, [[D, 0.9], [[e], s]])
  }
  if (pakaiSpektrum(m) || m.analisis.spektrum.aktif) {                 // hasil spektrum sudah bolak-balik, jadi cukup satu tanda
    tambah('1,2D + 1,0RS + 1,0L', [[D, 1.2], [['RS'], 1], [L, 1]])
    tambah('0,9D + 1,0RS', [[D, 0.9], [['RS'], 1]])
  }
  return h.map((k, i) => ({ id: `K${i + 1}`, ...k }))
}

export function batasModel(m) {
  if (!m.titik.length) return { x0: 0, y0: 0, x1: 10, y1: 6 }
  const x = m.titik.map((t) => t.x), y = m.titik.map((t) => t.y)
  return { x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y) }
}

// Percepatan gempa dari teks: format PEER AT2, dua kolom (t, a), atau satu kolom.
export function bacaGempa(teks) {
  const baris = teks.split(/\r?\n/)
  let dt = null, mulai = 0
  for (let i = 0; i < Math.min(baris.length, 12); i++) {
    const c = /DT\s*=\s*(\d*\.?\d+(?:e[-+]?\d+)?)/i.exec(baris[i])
    if (c) { dt = +c[1]; mulai = i + 1 }
  }
  // koma desimal hanya dikenali bila pemisah kolomnya bukan koma
  const komaDesimal = !/\d\.\d/.test(teks) && /\d,\d/.test(teks) && !/,\s*[-\d.]+\s*,/.test(teks) && /[;\t ]\s*-?\d+,\d|^-?\d+,\d+\s*$/m.test(teks)
  const isi = []
  for (const b of baris.slice(mulai)) {
    const s = (komaDesimal ? b.replace(/,/g, '.') : b.replace(/,/g, ' ')).replace(/;/g, ' ').trim()
    if (!s) continue
    const v = s.split(/\s+/).map(Number)
    if (v.some(Number.isNaN)) { if (isi.length) throw new Error('Ada baris data gempa yang bukan angka.'); continue }
    isi.push(v)
  }
  if (!isi.length) throw new Error('Tidak ada angka yang terbaca di data gempa.')
  if (dt === null && isi.every((v) => v.length === 2) && isi.length > 2) {
    dt = isi[1][0] - isi[0][0]
    if (!(dt > 0) || isi.some((v, i) => i && Math.abs(v[0] - isi[i - 1][0] - dt) > 0.02 * dt + 1e-6))
      throw new Error('Selang waktu data gempa harus tetap.')
    return { dt: bulat(dt), data: isi.map((v) => v[1]) }
  }
  return { dt, data: isi.flat() }
}
