import test from 'node:test'
import assert from 'node:assert/strict'
import * as M from '../model.js'
import { masalah, namaUnik, tolak } from '../validasi.js'
import { pasang, bebanBatang } from '../pasang.js'
import { TEMPLATE } from '../template.js'

const PR = { P: 10, M: 5, putar: 'lawan', q: 4, q1: 0, q2: 6, arah: 'bawah', atas: 20, bawah: 0, k: 1000, kr: 50 }
const dasar = () => { const m = M.modelBaru(), t = [[0, 0], [4, 0], [4, 3], [0, 3]].map(([x, y]) => M.tambahTitik(m, x, y)); M.tambahBatang(m, t[0], t[1], { penampang: 'P1' }); return [m, t] }
const coba = (f) => { const [m, t] = dasar(), n = structuredClone(m); f(n, t); return tolak(n, m) }

test('semua template bersih', () => { for (const t of TEMPLATE) assert.deepEqual([...masalah(t.buat(Object.fromEntries(t.param.map((p) => [p.k, p.awal]))))], [], t.id) })

test('batang dan bidang ganda atau bertumpuk ditolak', () => {
  assert.match(coba((m, t) => m.batang.push({ ...m.batang[0], id: 'B9', i: t[1], j: t[0] })), /Sudah ada batang/)
  const [m, t] = dasar()
  M.tambahBidang(m, t, { material: 'M2' })
  const k = (f) => { const n = structuredClone(m); f(n); return tolak(n, m) }
  assert.match(k((n) => M.tambahBidang(n, t, { material: 'M2' })), /bertumpuk/)
  assert.match(k((n) => M.tambahBidang(n, [[2, 1], [6, 1], [6, 5], [2, 5]].map(([x, y]) => M.tambahTitik(n, x, y)), { material: 'M2' })), /bertumpuk/)
  assert.equal(k((n) => M.tambahBidang(n, [t[1], M.tambahTitik(n, 8, 0), M.tambahTitik(n, 8, 3), t[2]], { material: 'M2' })), null)      // berdampingan boleh
  assert.match(k((n) => M.tambahBidang(n, [[10, 0], [14, 3], [14, 0], [10, 3]].map(([x, y]) => M.tambahTitik(n, x, y)), { material: 'M2' })), /menyilang/)
  assert.match(k((n) => { n.bidang[0].nx = n.bidang[0].ny = 40 }), /terlalu rapat/)
  assert.equal(k((n) => { n.bidang[0].nx = 30; n.bidang[0].ny = 40 }), null)
})
test('pegas, sendi, dan momen yang tidak mungkin bekerja ditolak', () => {
  assert.match(coba((m, t) => { const n = M.cari(m.titik, t[0]); n.tumpuan = 'jepit'; n.pegas = { ky: 10 } }), /ditahan tumpuannya/)
  assert.match(coba((m) => { m.batang[0].lepasI = true; m.batang[0].sendi = [{ pos: 0 }] }), /sendi plastis/)
  assert.match(coba((m, t) => { m.batang[0].lepasI = true; m.bebanTitik.push({ id: 'F1', titik: t[0], kasus: 'DL', mz: 5 }) }), /memikul momen/)
})
test('penampang, material, dan kombinasi yang salah ditolak', () => {
  assert.match(coba((m) => { m.penampang[0].tf = 200 }), /tebal sayap/)
  assert.match(coba((m) => { m.material[0].fu = 100 }), /fu/)
  assert.match(coba((m) => { m.material[1].ecu = 0.001 }), /regangan batas/)
  const [m] = dasar()
  m.kasus.push({ id: 'E', nama: 'Gempa', jenis: 'gempa' }); m.kombinasi.push({ id: 'K1', nama: 'A', faktor: { DL: 1, E: 1 } })
  const n = structuredClone(m); n.kombinasi[0].faktor.RS = 1
  assert.match(tolak(n, m), /dua kali/)
  const p = structuredClone(n); p.nama = 'lain'; assert.equal(tolak(p, n), null)                 // masalah lama tidak menghalangi perubahan lain
})
test('beban yang sama diganti, bukan ditumpuk', () => {
  const [m, t] = dasar(), L = { jenis: 'batang', id: 'B1', t: 0.5 }
  for (const q of [4, 7]) pasang(m, 'bebanMerata', L, {}, { ...PR, q }, 'DL')
  pasang(m, 'bebanMerata', L, {}, PR, 'LL'); pasang(m, 'bebanMerata', L, { t2: 1 }, PR, 'DL')
  assert.deepEqual(m.bebanBatang.map((q) => q.q1), [-7, -4, -4])
  for (const atas of [20, 30]) bebanBatang(m, ['B1'], 'bebanSuhu', { ...PR, atas }, 'DL')
  for (const M_ of [5, 8]) pasang(m, 'bebanMomen', L, {}, { ...PR, M: M_ }, 'DL')
  assert.deepEqual(m.bebanBatang.slice(3).map((q) => q.atas ?? q.p), [30, 8])
  pasang(m, 'jepit', { jenis: 'titik', id: t[0] }, {}, PR, 'DL')
  M.cari(m.titik, t[1]).pegas = { kx: 1, ky: 2, kr: 3 }
  pasang(m, 'sendi', { jenis: 'titik', id: t[1] }, {}, PR, 'DL')
  assert.deepEqual(M.cari(m.titik, t[1]).pegas, { kx: 0, ky: 0, kr: 3 })
})
test('memindah titik: batang ganda dihapus, batang yang dilewati tersambung', () => {
  const [m, t] = dasar()
  M.tambahBatang(m, t[3], t[2], { penampang: 'P1' }); M.tambahBatang(m, t[0], t[3], { penampang: 'P1' })
  M.pindah(m, [t[3], t[2]], 0, -3)
  assert.equal(m.batang.length, 1); assert.equal(tolak(m, M.modelBaru()), null)
  const [n, s] = dasar()
  M.tambahBatang(n, s[3], s[2], { penampang: 'P1' }); M.pindah(n, [s[2]], -2, -3)
  assert.equal(n.batang.length, 3)
})
test('nama unik', () => assert.equal(namaUnik([{ nama: 'A' }, { nama: 'A (2)' }], 'A'), 'A (3)'))
