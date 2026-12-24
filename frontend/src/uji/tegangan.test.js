import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { hitungTegangan } from '../tegangan.js'

test('tegangan dari perpindahan sama dengan hasil Python', () => {
  for (const { m, jaring, set } of JSON.parse(fs.readFileSync(new URL('../../../uji/tegangan.json', import.meta.url)))) {
    const t = hitungTegangan(m, jaring, set.titik).D1.teg
    set.bidang.D1.teg.forEach((r, i) => r.forEach((v, k) => assert.ok(Math.abs(v - t[i][k]) < 1e-6 * Math.max(1, Math.abs(v)), `${i},${k}: ${v} ${t[i][k]}`)))
  }
})
