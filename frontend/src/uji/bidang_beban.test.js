import test from 'node:test'
import assert from 'node:assert/strict'
import * as M from '../model.js'
import { bebanBatang } from '../pasang.js'
import { tolak } from '../validasi.js'
import { batasJaring, teganganBatang } from '../tegangan.js'

const dasar = { q: 12, naik: 1, turun: 2, arah: 'bawah' }
test('pembagian bidang yang berbagi sisi disamakan', () => {
  const m = M.modelBaru(), t = (x, y) => M.tambahTitik(m, x, y)
  const [a, b, c, d, e, f] = [t(0, 0), t(4, 0), t(4, 3), t(0, 3), t(2, 5), t(8, 0)]
  M.tambahBidang(m, [a, b, c, d], { nx: 8, ny: 5 })
  M.tambahBidang(m, [d, c, e], {}); M.tambahBidang(m, [b, f, c], {})
  assert.deepEqual(m.bidang.map((x) => [x.nx, x.ny, x.elemen]), [[8, 5, 'Q4'], [8, 8, 'CST'], [5, 5, 'CST']])
  m.bidang[1].nx = m.bidang[1].ny = 10; M.samakanJaring(m, 'D2', false, 'nx')
  assert.deepEqual(m.bidang.map((x) => [x.nx, x.ny]), [[10, 5], [10, 10], [5, 5]])
})
test('beban trapesium dipasang, diurai saat batang terpotong, dan ditolak bila kepanjangan', () => {
  const m = M.modelBaru(), a = M.tambahTitik(m, 0, 0), b = M.tambahTitik(m, 8, 0)
  M.tambahBatang(m, a, b, { penampang: 'P1' })
  bebanBatang(m, ['B1'], 'bebanTrapesium', dasar, 'DL')
  const q = m.bebanBatang[0]
  assert.deepEqual([q.tipe, q.a, q.c, q.d, q.b, q.q], ['trapesium', 0, 0.125, 0.75, 1, -12])
  assert.throws(() => bebanBatang(m, ['B1'], 'bebanTrapesium', { ...dasar, naik: 7 }, 'DL'), /melebihi/)
  const s = structuredClone(m); s.bebanBatang[0].c = 0.9
  assert.match(tolak(s, m), /trapesium/)
  M.tambahTitik(m, 4, 0)
  const luas = (d) => d.reduce((p, x) => p + ((x.q1 + x.q2) / 2) * (x.b - x.a) * 4, 0)
  assert.ok(Math.abs(luas(m.bebanBatang) + 12 * (8 + 5) / 2) < 1e-9)
  assert.equal(new Set(m.bebanBatang.map((x) => x.id)).size, m.bebanBatang.length)
})
test('tegangan batang: N/A, M y/I, dan geser persegi', () => {
  const m = { batang: [{ id: 'B1', penampang: 'P' }] }, sifat = { 'P|0': { A: 150000, I: 300 * 500 ** 3 / 12, bawah: -250, atas: 250, geser: [0, 0, 0, 1e-5, 1e-5, 0, 0, 0] } }
  const t = teganganBatang(m, sifat, { jenis: 'statik', batang: { B1: { s: [0, 1], N: [-150, 0], V: [100, 0], M: [125, 0] } } }).B1.teg
  assert.ok(Math.abs(t[0][0][6] - (-1 + 10)) < 1e-9 && Math.abs(t[0][7][6] - (-1 - 10)) < 1e-9)   // sisi bawah tertarik oleh momen positif
  assert.ok(Math.abs(t[0][3][7] - 1) < 1e-9 && t[0][0][7] === 0)
})
test('garis luar jaring', () => {
  const j = { sel: [['a', 'b', 'c'], ['a', 'c', 'd']], xy: [[[0, 0], [1, 0], [1, 1]], [[0, 0], [1, 1], [0, 1]]] }
  assert.equal(batasJaring(j).length, 4)
})
