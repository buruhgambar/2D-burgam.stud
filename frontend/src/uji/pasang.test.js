import test from 'node:test'
import assert from 'node:assert/strict'
import * as M from '../model.js'
import { bulatSudut, cariTempel, pasang, sudutDari, vektor } from '../pasang.js'
import { dari, ke, nis, setSatuan } from '../satuan.js'

const dekat = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`)
const balok = (L = 8) => { const m = M.modelBaru(), a = M.tambahTitik(m, 0, 0), b = M.tambahTitik(m, L, 0); M.tambahBatang(m, a, b, { penampang: 'P1' }); return m }
const PR = { P: 10, M: 5, putar: 'lawan', q: 4, q1: 0, q2: 6, arah: 'bawah', atas: 20, bawah: 0, k: 1000, kr: 50 }

test('sudut tarikan', () => {
  assert.equal(sudutDari(0, -1), 0); dekat(sudutDari(1, 0), 90); dekat(sudutDari(-1, -1), -45); dekat(sudutDari(0, 1), 180)
  assert.equal(bulatSudut(-178, 15), 180); assert.deepEqual(vektor(90), [1, -0]); assert.deepEqual(vektor(180).map((v) => v + 0), [0, 1])
})

test('menempel dekat, bertahan, lalu lepas', () => {
  const m = balok(), P = M.petaTitik(m), s = 50, c = (x, y, alat, lama) => cariTempel(m, P, { x, y }, s, alat, lama, 0.1)
  assert.equal(c(3, 0.5, 'bebanTitik'), null)                     // 25 px: belum menempel
  const a = c(3.02, 0.2, 'bebanTitik')
  assert.equal(a.jenis, 'batang'); dekat(a.x, 3)
  assert.equal(c(3, 0.8, 'bebanTitik', a).id, a.id)               // 40 px: masih menempel
  assert.equal(c(3, 1.1, 'bebanTitik', a), null)                  // 55 px: lepas
  assert.equal(c(0.1, 0.1, 'jepit').jenis, 'titik')
  assert.equal(c(-0.2, 0, 'bebanMerata').t, 0)                    // sedikit lewat ujung tetap menempel
})

test('tumpuan di tengah batang membuat titik dan menyimpan sudut', () => {
  const m = balok(), t = cariTempel(m, M.petaTitik(m), { x: 3, y: 0 }, 50, 'rol', null, 0.1)
  pasang(m, 'rol', t, { sudut: 45 }, PR, 'DL')
  assert.equal(m.titik.length, 3); assert.equal(m.batang.length, 2)
  assert.deepEqual([m.titik[2].tumpuan, m.titik[2].sudut], ['rol', 45])
})

test('satu beban satu arah; arah sama diganti, arah lain ditambah', () => {
  const m = balok(), t = { jenis: 'titik', id: 'N1' }
  pasang(m, 'bebanTitik', t, { sudut: -30 }, PR, 'DL')
  dekat(m.bebanTitik[0].fx, -5); dekat(m.bebanTitik[0].fy, -10 * Math.cos(Math.PI / 6))
  pasang(m, 'bebanTitik', t, { sudut: -30 }, { ...PR, P: 20 }, 'DL')
  assert.equal(m.bebanTitik.length, 1); dekat(m.bebanTitik[0].fx, -10)
  pasang(m, 'bebanTitik', t, { sudut: 90 }, PR, 'DL')
  assert.equal(m.bebanTitik.length, 2); assert.equal(m.bebanTitik[1].fy + 0, 0)
})

test('beban merata: penuh, sebagian terbalik, dan berarah', () => {
  const m = balok(), t = { jenis: 'batang', id: 'B1', t: 0.75 }
  pasang(m, 'bebanMerata', t, {}, PR, 'DL')
  pasang(m, 'bebanLinear', t, { t2: 0.25 }, PR, 'DL')
  pasang(m, 'bebanMerata', t, { sudut: 45 }, PR, 'DL')
  const [a, b, c] = m.bebanBatang
  assert.deepEqual([a.a, a.b, a.q1, a.arah], [0, 1, -4, 'Y'])
  assert.deepEqual([b.a, b.b, b.q1 + 0, b.q2 + 0], [0.25, 0.75, -6, 0])
  assert.deepEqual([c.arah, c.sudut, c.q1], ['S', 45, 4])
})

test('pegas tegak, mendatar, dan miring', () => {
  const m = balok(), t = { jenis: 'titik', id: 'N1' }
  pasang(m, 'pegas', t, {}, PR, 'DL'); assert.equal(m.titik[0].pegas.ky, 1000)
  pasang(m, 'pegas', t, { sudut: 90 }, PR, 'DL'); assert.equal(m.titik[0].pegas.kx, 1000)
  pasang(m, 'pegas', t, { sudut: -30 }, PR, 'DL'); assert.deepEqual([m.titik[0].pegas.k, m.titik[0].pegas.sudut], [1000, -30])
})

test('satuan bolak-balik', () => {
  for (const s of ['SI', 'kgf', 'tf', 'Nmm', 'US']) { setSatuan(s); for (const u of ['m', 'mm', 'kN', 'kN/m', 'kN·m', 'MPa', 'lain']) dekat(dari(ke(12.5, u), u), 12.5) }
  setSatuan('US'); dekat(ke(6.89475729, 'MPa'), 1, 1e-6); dekat(ke(4.4482216, 'kN'), 1, 1e-6); dekat(ke(14.593903, 'kN/m'), 1, 1e-5)
  setSatuan('tf'); dekat(ke(9.80665, 'kN'), 1, 1e-6); setSatuan('SI'); assert.equal(nis(3, 'm', 2), '3,00 m')
})
