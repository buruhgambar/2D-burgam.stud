import test from 'node:test'
import assert from 'node:assert/strict'
import * as M from '../model.js'
import { busur, parabola, segerombol, setengah, spline, tambahLengkung } from '../kurva.js'

const dekat = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} != ${b}`)
const A = { x: 0, y: 0 }, B = { x: 10, y: 0 }

test('parabola lewat titik puncak', () => {
  const p = parabola(A, B, { x: 5, y: 3 }, 10)
  assert.equal(p.length, 11); dekat(p[5].y, 3); dekat(p[2].y, (4 * 3 * 2 * 8) / 100); dekat(p[10].x, 10)
  assert.throws(() => parabola(A, B, { x: -1, y: 3 }, 10))
})
test('busur dan setengah lingkaran', () => {
  for (const s of [1, -1]) {
    const p = setengah(A, B, { x: 4, y: s }, 12)
    p.forEach((q) => dekat(Math.hypot(q.x - 5, q.y), 5)); dekat(p[6].y, 5 * s); dekat(p[12].x, 10); dekat(p[12].y, 0)
  }
  const p = busur(A, B, { x: 5, y: 1 }, 8), r = (25 + 1) / 2
  p.forEach((q) => dekat(Math.hypot(q.x - 5, q.y - (1 - r)), r)); assert.ok(p.every((q) => q.y >= -1e-9))
  const besar = busur(A, B, { x: 5, y: 8 }, 40); assert.ok(Math.min(...besar.map((q) => q.x)) < -0.5)     // lebih dari setengah lingkaran
  assert.throws(() => busur(A, B, { x: 5, y: 0 }, 8))
})
test('spline melewati semua titik dan mulus', () => {
  const c = [A, { x: 3, y: 2 }, { x: 6, y: -1 }, { x: 10, y: 1 }], p = spline(c, 60)
  for (const q of c) assert.ok(p.some((r) => Math.hypot(r.x - q.x, r.y - q.y) < 1e-9))
  const s = p.slice(1).map((q, i) => Math.atan2(q.y - p[i].y, q.x - p[i].x))
  assert.ok(s.slice(1).every((v, i) => Math.abs(v - s[i]) < 0.2))
  spline([A, { x: 5, y: 0 }, B], 10).forEach((q) => dekat(q.y, 0))
})
test('batang lengkung bertanda sama dan ujungnya bisa sendi', () => {
  const m = M.modelBaru(), id = tambahLengkung(m, 'parabola', [A, B, { x: 5, y: 3 }], { segmen: 8 }, { penampang: 'P1', lepasI: true, lepasJ: true })
  assert.equal(id.length, 8); assert.deepEqual(segerombol(m, id[3]), id)
  assert.equal(m.batang.filter((b) => b.lepasI || b.lepasJ).length, 2)
  const h = M.gandakan(m, { batang: id, bidang: [] }, 10, 0, 1)
  assert.equal(new Set(m.batang.map((b) => b.lengkung)).size, 2); assert.equal(h.batang.length, 8)
})
