import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as M from '../model.js'
import { TEMPLATE } from '../template.js'
import { baca, fmt, tulis } from '../format.js'

const dekat = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`)

test('titik di tengah batang memecah batang beserta bebannya', () => {
  const m = M.modelBaru()
  const a = M.tambahTitik(m, 0, 0), b = M.tambahTitik(m, 10, 0)
  M.tambahBatang(m, a, b, { penampang: 'P1', lepasI: true, lepasJ: true, sendi: [{ pos: 0 }, { pos: 0.8 }] })
  m.bebanBatang.push({ id: 'Q1', batang: 'B1', kasus: 'DL', tipe: 'merata', arah: 'Y', a: 0.2, b: 1, q1: -4, q2: -12 },
    { id: 'Q2', batang: 'B1', kasus: 'DL', tipe: 'titik', arah: 'Y', a: 0.7, p: -5 })
  M.tambahTitik(m, 6, 0)
  assert.equal(m.batang.length, 2)
  const [p, q] = m.batang
  assert.deepEqual([p.lepasI, p.lepasJ, q.lepasI, q.lepasJ], [true, false, false, true])
  dekat(q.sendi[0].pos, 0.5)
  const tot = m.bebanBatang.filter((x) => x.tipe === 'merata').reduce((s, x) => s + ((x.q1 + x.q2) / 2) * (x.b - x.a) * (x.batang === 'B1' ? 6 : 4), 0)
  dekat(tot, -64)
  const t = m.bebanBatang.find((x) => x.tipe === 'titik')
  assert.equal(t.batang, q.id); dekat(6 + t.a * 4, 7)
})

test('batang baru terpotong di titik yang dilewati, tanpa ganda', () => {
  const m = M.modelBaru()
  const [a, , c] = [0, 3, 8].map((x) => M.tambahTitik(m, x, 0))
  assert.equal(M.tambahBatang(m, a, c, {}).length, 2)
  assert.equal(M.tambahBatang(m, c, a, {}).length, 0)
})

test('hapus, gabung titik, dan gandakan', () => {
  const m = TEMPLATE.find((t) => t.id === 'portal').buat({ L: 6, H: 4, q: 20, F: 15 })
  const h = M.gandakan(m, { batang: m.batang.map((b) => b.id), bidang: [] }, 6, 0, 2)
  assert.equal(h.batang.length, 4); assert.equal(m.titik.length, 8)
  assert.equal(m.bebanBatang.length, 3); assert.equal(m.titik.filter((t) => t.tumpuan === 'jepit').length, 4)
  M.hapus(m, { titik: [], batang: [m.batang[0].id], bidang: [] })
  assert.equal(m.titik.length, 7)
  M.pindah(m, [m.titik[0].id], 6, 0)
  assert.equal(m.titik.length, 6)
})

test('semua template sah dan ditulis untuk uji mesin', () => {
  const semua = {}
  for (const t of TEMPLATE) {
    const m = t.buat(Object.fromEntries(t.param.map((p) => [p.k, p.awal])))
    const T = new Set(m.titik.map((x) => x.id))
    assert.ok(m.batang.every((b) => T.has(b.i) && T.has(b.j) && m.penampang.some((p) => p.id === b.penampang)), t.id)
    assert.ok(m.titik.length > 1 && (m.bebanTitik.length || m.bebanBatang.length), t.id)
    assert.deepEqual(M.lengkapi(JSON.parse(JSON.stringify(m))), JSON.parse(JSON.stringify(m)))
    semua[t.id] = m
  }
  if (process.env.TULIS_TEMPLATE) fs.writeFileSync(process.env.TULIS_TEMPLATE, JSON.stringify(semua))
})

test('kombinasi SNI', () => {
  const m = M.modelBaru()
  m.kasus.push({ id: 'E', jenis: 'gempa' })
  const k = M.kombinasiSNI(m)
  assert.equal(k.length, 6)
  assert.deepEqual(k[1].faktor, { DL: 1.2, LL: 1.6 })
})

test('data gempa: AT2, dua kolom, satu kolom, koma desimal', () => {
  assert.deepEqual(M.bacaGempa('PEER\nX\nUNITS OF G\nNPTS= 4, DT= .0050 SEC\n .1E-1 -.2\n .3 .4'), { dt: 0.005, data: [0.01, -0.2, 0.3, 0.4] })
  assert.deepEqual(M.bacaGempa('t a\n0 0\n0.02 1.5\n0.04 -2'), { dt: 0.02, data: [0, 1.5, -2] })
  assert.deepEqual(M.bacaGempa('0,00;0,1\n0,01;0,2\n0,02;0,3'), { dt: 0.01, data: [0.1, 0.2, 0.3] })
  assert.deepEqual(M.bacaGempa('0.1\n0.2'), { dt: null, data: [0.1, 0.2] })
  assert.throws(() => M.bacaGempa('abc'))
})

test('format angka', () => {
  assert.equal(fmt(-1250.756, 2), '−1.250,76'); assert.equal(fmt(-0.001, 2), '0,00')
  assert.equal(baca('1.250,75'), 1250.75); assert.equal(baca('0.2'), 0.2); assert.ok(Number.isNaN(baca('12a')))
  assert.equal(baca(''), null); assert.equal(tulis(0.1 + 0.2), '0,3')
})

test('kombinasi SNI dengan respons spektrum', () => {
  const m = M.modelBaru()
  assert.ok(!M.kombinasiSNI(m).some((k) => k.faktor.RS))
  m.analisis.spektrum.aktif = true
  const k = M.kombinasiSNI(m).filter((k) => k.faktor.RS)
  assert.deepEqual(k.map((x) => x.faktor), [{ DL: 1.2, RS: 1, LL: 1 }, { DL: 0.9, RS: 1 }])
  m.kombinasi = k; m.analisis.spektrum.aktif = false
  assert.ok(M.pakaiSpektrum(m))
})
