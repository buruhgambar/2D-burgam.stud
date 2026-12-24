// Penjaga input: perubahan yang membuat model salah ditolak sebelum tersimpan.
// Hanya masalah BARU yang ditolak, jadi model lama yang terlanjur salah tetap bisa diperbaiki.
import { petaTitik } from './model.js'

export const MAKS_BIDANG = 1600, MAKS_JARING = 2500
const u = (v) => String(v).replace('.', ',')

export function salahPenampang(p) {
  const n = `Penampang ${p.nama || ''}: `
  for (const k of ['h', 'b', 'd', 't', 'tw', 'tf', 'bibir', 'A', 'I']) if (p[k] !== undefined && p[k] !== null && !(p[k] > 0) && !(p.jenis === 'umum' && k === 'h')) return n + `${k} harus lebih besar dari nol.`
  if (p.jenis === 'I') {
    if (p.h <= 2 * (p.tf + (p.r || 0))) return n + 'tinggi harus lebih besar dari dua kali tebal sayap ditambah radiusnya.'
    if (p.b < p.tw + 2 * (p.r || 0)) return n + 'lebar sayap terlalu kecil untuk tebal badan dan radiusnya.'
  }
  if (p.jenis === 'pipa' && p.d <= 2 * p.t) return n + 'tebal pipa harus kurang dari setengah diameternya.'
  if (p.jenis === 'kotak' && Math.min(p.b, p.h) <= 2 * p.t) return n + 'tebal harus kurang dari setengah sisi terpendeknya.'
  if (p.jenis === 'U' && (p.h <= 2 * p.tf || p.b <= p.tw)) return n + 'tebal sayap atau badan terlalu besar.'
  if (p.jenis === 'C' && (p.h <= 2 * p.bibir || p.bibir <= p.t || p.b <= 2 * p.t)) return n + 'bibir harus lebih panjang dari tebalnya dan kurang dari setengah tinggi.'
  return null
}
const lintas = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
export function bentukBidang(p) {
  const s = p.map((a, i) => lintas(a, p[(i + 1) % p.length], p[(i + 2) % p.length]))
  return s.every((v) => v > 1e-9) || s.every((v) => v < -1e-9)
}
// Dua poligon cembung bertumpuk bila tidak ada sisi yang memisahkan keduanya.
export function bertumpuk(p, q) {
  const pisah = (a, b) => a.some((s, i) => {
    const e = a[(i + 1) % a.length], n = [s.y - e.y, e.x - s.x], L = Math.hypot(...n), f = (t) => ((t.x - s.x) * n[0] + (t.y - s.y) * n[1]) / L
    const A = a.map(f), B = b.map(f)
    return Math.max(...A) <= Math.min(...B) + 1e-6 || Math.max(...B) <= Math.min(...A) + 1e-6
  })
  return !pisah(p, q) && !pisah(q, p)
}
const jumlahTitik = (b) => (b.titik.length === 3 ? ((Math.max(b.nx, b.ny) + 1) * (Math.max(b.nx, b.ny) + 2)) / 2 : (b.nx + 1) * (b.ny + 1))

export function masalah(m) {
  const h = new Map(), P = petaTitik(m), tambah = (k, t) => h.set(k, t)
  const pasangan = new Set()
  for (const b of m.batang) {
    const k = [b.i, b.j].sort().join('~')
    if (pasangan.has(k)) tambah('batang' + k, `Sudah ada batang di antara titik ${b.i} dan ${b.j}.`)
    pasangan.add(k)
    for (const s of b.sendi || []) if ((s.pos < 1e-6 && b.lepasI) || (s.pos > 1 - 1e-6 && b.lepasJ)) tambah('sendi' + b.id + s.pos, `Ujung batang ${b.id} sudah berupa sendi, jadi tidak bisa diberi sendi plastis di tempat yang sama.`)
  }
  const sudut = m.bidang.map((b) => b.titik.map((t) => P[t]).filter(Boolean))
  let total = 0
  m.bidang.forEach((b, i) => {
    const n = jumlahTitik(b)
    total += n
    if (n > MAKS_BIDANG) tambah('jaring' + b.id, `Pembagian bidang ${b.id} terlalu rapat: ${n.toLocaleString('id-ID')} titik, maksimal ${MAKS_BIDANG.toLocaleString('id-ID')}.`)
    if (!bentukBidang(sudut[i])) tambah('bentuk' + b.id, `Bidang ${b.id} cekung, menyilang, atau luasnya nol. Klik sudutnya berurutan mengelilingi bidang.`)
    else for (let j = 0; j < i; j++) if (bentukBidang(sudut[j]) && bertumpuk(sudut[i], sudut[j])) tambah(`tumpuk${m.bidang[j].id}~${b.id}`, `Bidang ini bertumpuk dengan bidang ${m.bidang[j].id}.`)
  })
  if (total > MAKS_JARING) tambah('jaringTotal', `Jumlah titik jaring semua bidang ${total.toLocaleString('id-ID')}, maksimal ${MAKS_JARING.toLocaleString('id-ID')}. Kurangi pembagiannya.`)
  for (const q of m.bebanBatang) if (q.tipe === 'trapesium' && !(q.a <= q.c + 1e-9 && q.c <= q.d + 1e-9 && q.d <= q.b + 1e-9 && q.b > q.a)) tambah('trap' + q.id, 'Beban trapesium: urutannya harus awal, akhir bagian naik, awal bagian turun, lalu akhir beban.')
  const ujung = {}
  for (const b of m.batang) { (ujung[b.i] ??= []).push(!b.lepasI); (ujung[b.j] ??= []).push(!b.lepasJ) }
  for (const t of m.titik) {
    const g = t.pegas || {}
    if ((t.tumpuan === 'jepit' && (g.kx || g.ky || g.k || g.kr)) || (t.tumpuan === 'sendi' && (g.kx || g.ky || g.k)) || (t.tumpuan === 'jepitGeser' && g.kr))
      tambah('pegas' + t.id, `Titik ${t.id} sudah ditahan tumpuannya pada arah itu, jadi pegasnya tidak akan bekerja. Hapus tumpuannya dulu.`)
    if (ujung[t.id] && !ujung[t.id].some(Boolean) && !g.kr && t.tumpuan !== 'jepit' && m.bebanTitik.some((q) => q.titik === t.id && q.mz)) tambah('momen' + t.id, `Semua batang di titik ${t.id} berujung sendi, jadi tidak ada yang bisa memikul momen di sana.`)
  }
  for (const p of m.penampang) { const s = salahPenampang(p); if (s) tambah('pen' + p.id + s, s) }
  for (const p of m.penampang) if (p.jenis === 'desain') p.bentuk.forEach((b, i) => { const s = salahPenampang({ ...b, nama: p.nama }); if (s) tambah('pen' + p.id + i + s, s) })
  for (const x of m.material) {
    if (x.jenis === 'beton' && (x.ecu || 0.006) <= (x.e0 || 0.002)) tambah('ecu' + x.id, `${x.nama}: regangan batas harus lebih besar daripada regangan puncak.`)
    if (x.jenis === 'beton' && x.fcu > x.fc) tambah('fcu' + x.id, `${x.nama}: tegangan sisa tidak boleh lebih besar daripada f'c.`)
    if (x.fu && x.fy && x.fu < x.fy) tambah('fu' + x.id, `${x.nama}: fu (${u(x.fu)} MPa) tidak boleh lebih kecil daripada fy (${u(x.fy)} MPa).`)
  }
  const gempa = m.kasus.filter((k) => k.jenis === 'gempa')
  for (const c of m.kombinasi) if (c.faktor.RS && gempa.some((k) => c.faktor[k.id])) tambah('rs' + c.id, `Kombinasi ${c.nama}: gempa statik (${gempa.map((k) => k.id).join(', ')}) dan RS tidak boleh diisi bersamaan, karena gempanya terhitung dua kali. Nolkan salah satunya dulu.`)
  const a = m.analisis.pushover
  if (a.tetap && a.tetap === a.dorong) tambah('dorong', 'Beban tetap dan beban dorong pushover tidak boleh sama, karena bebannya terhitung dua kali.')
  return h
}
export function tolak(baru, lama) {
  const b = masalah(baru)
  if (!b.size) return null
  const l = masalah(lama)
  for (const [k, t] of b) if (!l.has(k)) return t
  return null
}
// Nama yang sudah dipakai diberi nomor.
export function namaUnik(daftar, nama) { let n = nama, i = 2; while (daftar.some((x) => x.nama === n)) n = `${nama} (${i++})`; return n }
