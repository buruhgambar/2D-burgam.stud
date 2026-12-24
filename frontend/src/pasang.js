// Memasang tumpuan, pegas, sendi, dan beban pada elemen tempat kursor menempel.
// Fungsi yang sama dipakai untuk pratinjau dan untuk pemasangan sungguhan.
import * as M from './model.js'
import { segerombol } from './kurva.js'

export const ARAH = { bawah: ['Y', -1, 'Ke bawah'], atas: ['Y', 1, 'Ke atas'], kanan: ['X', 1, 'Ke kanan'], kiri: ['X', -1, 'Ke kiri'], tegak: ['y', -1, 'Tegak lurus batang'], searah: ['x', 1, 'Searah batang'], atap: ['YP', -1, 'Ke bawah, per meter mendatar'] }
export const BERARAH = new Set(['jepit', 'sendi', 'rol', 'jepitGeser', 'pegas', 'bebanTitik'])
export const DI_BATANG = new Set(['sendiDalam', 'sendiPlastis', 'bebanMerata', 'bebanLinear', 'bebanTrapesium', 'bebanSuhu'])
export const DI_TITIK = new Set(['jepit', 'sendi', 'rol', 'jepitGeser', 'pegas', 'pegasPutar', 'bebanTitik', 'bebanMomen'])
export const NEMPEL = new Set([...DI_BATANG, ...DI_TITIK, 'bebanTepi'])

// Sudut: 0 = ke bawah, positif berlawanan jarum jam, -180 < s <= 180.
export const vektor = (s) => { const r = (s * Math.PI) / 180, f = (v) => Math.round(v * 1e12) / 1e12; return [f(Math.sin(r)), f(-Math.cos(r))] }
export const sudutDari = (dx, dy) => (Math.atan2(dx, -dy) * 180) / Math.PI
export const bulatSudut = (s, k) => { const b = Math.round(s / k) * k; return b <= -180 ? b + 360 : b }

// L: tempat menempel {jenis, id, t, x, y, tepi}; g: gerakan {sudut, t2}
export function pasang(m, alat, L, g, pr, kasus) {
  const simpul = () => (L.jenis === 'titik' ? L.id : M.tambahTitik(m, L.x, L.y))
  const s = g.sudut ?? 0
  if (['jepit', 'sendi', 'rol', 'jepitGeser'].includes(alat)) {
    const t = M.cari(m.titik, simpul())
    t.tumpuan = alat; t.sudut = s
    // pegas pada arah yang kini ditahan tumpuan tidak bekerja lagi, jadi dibuang
    if (t.pegas && alat === 'jepit') delete t.pegas
    else if (t.pegas && alat === 'sendi') t.pegas = { kx: 0, ky: 0, kr: t.pegas.kr || 0 }
    else if (t.pegas && alat === 'jepitGeser') t.pegas.kr = 0
    return { titik: [t.id] }
  }
  if (alat === 'pegas') {
    const t = M.cari(m.titik, simpul()), p = { kx: 0, ky: 0, kr: 0, ...t.pegas }, [x, y] = vektor(s)
    if (Math.abs(x) < 1e-9) { p.ky = pr.k; p.arahY = y > 0 ? 180 : 0 } else if (Math.abs(y) < 1e-9) { p.kx = pr.k; p.arahX = x > 0 ? 90 : -90 } else { p.k = pr.k; p.sudut = s }
    t.pegas = p
    return { titik: [t.id] }
  }
  if (alat === 'pegasPutar') { const t = M.cari(m.titik, simpul()); t.pegas = { kx: 0, ky: 0, ...t.pegas, kr: pr.kr }; return { titik: [t.id] } }
  if (alat === 'bebanTitik') {
    const [x, y] = vektor(s)
    if (!(pr.P > 0)) throw new Error('Isi besar beban di panel kanan lebih dulu.')
    if (L.jenis === 'titik') {
      const f = { fx: pr.P * x, fy: pr.P * y }
      const ada = m.bebanTitik.find((q) => q.titik === L.id && q.kasus === kasus && !q.mz && Math.abs(q.fx * y - q.fy * x) < 1e-9 && q.fx * x + q.fy * y > 0)
      ada ? Object.assign(ada, f) : m.bebanTitik.push({ id: M.idBaru(m.bebanTitik, 'F'), titik: L.id, kasus, ...f, mz: 0 })
    } else {
      const ada = m.bebanBatang.find((q) => q.batang === L.id && q.kasus === kasus && q.tipe === 'titik' && q.arah === 'S' && q.sudut === s && Math.abs(q.a - L.t) < 1e-4)
      ada ? (ada.p = pr.P) : m.bebanBatang.push({ id: M.idBaru(m.bebanBatang, 'Q'), batang: L.id, kasus, tipe: 'titik', arah: 'S', sudut: s, a: L.t, p: pr.P })
    }
    return { titik: L.jenis === 'titik' ? [L.id] : [], batang: L.jenis === 'batang' ? [L.id] : [] }
  }
  if (alat === 'bebanMomen') {
    if (!(pr.M > 0)) throw new Error('Isi besar momen di panel kanan lebih dulu.')
    const v = pr.putar === 'searah' ? -pr.M : pr.M
    if (L.jenis === 'titik') {
      const ada = m.bebanTitik.find((q) => q.titik === L.id && q.kasus === kasus && q.mz && !q.fx && !q.fy)
      ada ? (ada.mz = v) : m.bebanTitik.push({ id: M.idBaru(m.bebanTitik, 'F'), titik: L.id, kasus, fx: 0, fy: 0, mz: v })
    } else taruh(m, { batang: L.id, kasus, tipe: 'momen', a: L.t, p: v })
    return { titik: L.jenis === 'titik' ? [L.id] : [], batang: L.jenis === 'batang' ? [L.id] : [] }
  }
  if (alat === 'bebanTepi') {
    if (!(pr.q > 0)) throw new Error('Isi besar beban di panel kanan lebih dulu.')
    const [x, y] = vektor(s)
    m.bebanBidang = m.bebanBidang.filter((q) => !(q.bidang === L.id && q.tepi === L.tepi && q.kasus === kasus))
    m.bebanBidang.push({ id: M.idBaru(m.bebanBidang, 'E'), bidang: L.id, tepi: L.tepi, kasus, qx: pr.q * x, qy: pr.q * y })
    return { bidang: [L.id] }
  }
  const b = M.cari(m.batang, L.id)
  if (alat === 'sendiDalam') { const k = L.t < 0.5 ? 'lepasI' : 'lepasJ'; b[k] = !b[k]; return { batang: [b.id] } }
  if (alat === 'sendiPlastis') {
    const pos = L.t < 0.08 ? 0 : L.t > 0.92 ? 1 : Math.round(L.t * 1e6) / 1e6
    b.sendi ||= []
    const i = b.sendi.findIndex((h) => Math.abs(h.pos - pos) < 0.02)
    i >= 0 ? b.sendi.splice(i, 1) : b.sendi.push({ pos })
    return { batang: [b.id] }
  }
  // beban sepanjang bentang pada batang lengkung dipasang di semua segmennya
  bebanBatang(m, g.t2 === undefined ? segerombol(m, L.id) : [L.id], alat, pr, kasus, g, L.t)
  return { batang: [L.id] }
}

// Beban sejenis di tempat, arah, dan kasus yang sama menggantikan yang lama, bukan menumpuk.
function taruh(m, d) {
  const dekat = (a, b) => Math.abs((a ?? 0) - (b ?? 0)) < 1e-4
  const ada = m.bebanBatang.find((q) => q.batang === d.batang && q.kasus === d.kasus && q.tipe === d.tipe && (d.tipe === 'suhu' || ((q.arah || 'Y') === (d.arah || 'Y') && dekat(q.sudut, d.sudut) && dekat(q.a, d.a) && dekat(q.b ?? 1, d.b ?? 1))))
  ada ? Object.assign(ada, d) : m.bebanBatang.push({ id: M.idBaru(m.bebanBatang, 'Q'), ...d })
}

export function bebanBatang(m, ids, alat, pr, kasus, g = {}, t1 = 0) {
  // beban linear pada satu gerombol lengkung dibagi menerus dari segmen pertama ke terakhir
  const P = M.petaTitik(m), panjang = ids.map((id) => { const b = M.cari(m.batang, id); return Math.hypot(P[b.j].x - P[b.i].x, P[b.j].y - P[b.i].y) }), total = panjang.reduce((a, b) => a + b, 0), satu = ids.length > 1 && new Set(ids.map((id) => M.cari(m.batang, id).lengkung || id)).size === 1
  let jalan = 0
  for (const [no, id] of ids.entries()) {
    const d = { batang: id, kasus }
    if (alat === 'bebanSuhu') {
      if (!pr.atas && !pr.bawah) throw new Error('Isi perubahan suhu di panel kanan lebih dulu.')
      Object.assign(d, { tipe: 'suhu', atas: pr.atas, bawah: pr.bawah })
    } else {
      let [q1, q2] = alat === 'bebanLinear' ? [pr.q1, pr.q2] : [pr.q, pr.q]
      if (!q1 && !q2) throw new Error('Isi besar beban di panel kanan lebih dulu.')
      if (satu && alat === 'bebanLinear') { const q = (s) => pr.q1 + ((pr.q2 - pr.q1) * s) / total; q1 = q(jalan); q2 = q(jalan + panjang[no]); jalan += panjang[no] }
      let a = 0, e = 1
      if (g.t2 !== undefined && Math.abs(g.t2 - t1) > 1e-6) { a = t1; e = g.t2; if (a > e) { [a, e] = [e, a]; [q1, q2] = [q2, q1] } }
      if (g.sudut !== undefined && g.sudut !== null) Object.assign(d, { arah: 'S', sudut: g.sudut })
      else { const [arah, t] = ARAH[pr.arah] || ARAH.bawah; d.arah = arah; q1 *= t; q2 *= t }
      if (alat === 'bebanTrapesium') {
        // bagian naik dan turun diisi dalam meter; pada batang lengkung dihitung sepanjang seluruh lengkungan
        const Lb = satu ? total : panjang[no] * (e - a), naik = pr.naik || 0, turun = pr.turun || 0
        if (naik + turun > Lb + 1e-9) throw new Error(`Bagian naik dan turun (${String(+(naik + turun).toFixed(3)).replace('.', ',')} m) melebihi panjang beban (${String(+Lb.toFixed(3)).replace('.', ',')} m).`)
        if (!satu) { taruh(m, { ...d, tipe: 'trapesium', a, b: e, c: a + naik / panjang[no], d: e - turun / panjang[no], q: q1 }); continue }
        const di = (s) => q1 * Math.min(1, naik ? s / naik : 1, turun ? (total - s) / turun : 1), s0 = jalan, s1 = jalan + panjang[no]
        const patah = [s0, naik, total - turun, s1].filter((s) => s >= s0 && s <= s1).sort((x, y) => x - y)
        patah.slice(1).forEach((s, i) => { if (s - patah[i] > 1e-9) taruh(m, { ...d, tipe: 'merata', a: (patah[i] - s0) / panjang[no], b: (s - s0) / panjang[no], q1: di(patah[i]), q2: di(s) }) })
        jalan = s1
        continue
      }
      Object.assign(d, { tipe: 'merata', a, b: e, q1, q2 })
    }
    taruh(m, d)
  }
}

// Tempat menempel terdekat dari kursor. `lama` dipertahankan sampai kursor cukup jauh, supaya terasa magnetis.
export const DEKAT = 18, LEPAS = 46
export function cariTempel(m, P, p, s, alat, lama, langkah) {
  const px = (d) => d * s
  if (alat === 'bebanTepi') {
    let h = null
    for (const d of m.bidang) d.titik.forEach((n, i) => {
      const l = M.letakPada(P[n], P[d.titik[(i + 1) % d.titik.length]], p), j = l.t < 0 || l.t > 1 ? Infinity : px(l.d)
      const batas = lama?.id === d.id && lama.tepi === i ? LEPAS : DEKAT
      if (j < batas && (!h || j < h.j)) h = { jenis: 'tepi', id: d.id, tepi: i, t: l.t, j, x: P[n].x + l.t * (P[d.titik[(i + 1) % d.titik.length]].x - P[n].x), y: P[n].y + l.t * (P[d.titik[(i + 1) % d.titik.length]].y - P[n].y) }
    })
    return h
  }
  if (DI_TITIK.has(alat)) {
    let h = null
    for (const t of m.titik) {
      const j = px(Math.hypot(t.x - p.x, t.y - p.y)), batas = lama?.jenis === 'titik' && lama.id === t.id ? 26 : 15
      if (j < batas && (!h || j < h.j)) h = { jenis: 'titik', id: t.id, x: t.x, y: t.y, j }
    }
    if (h) return h
  }
  let h = null
  for (const b of m.batang) {
    const a = P[b.i], c = P[b.j], l = M.letakPada(a, c, p), t0 = Math.min(1, Math.max(0, l.t))
    const j = px(Math.hypot(a.x + t0 * (c.x - a.x) - p.x, a.y + t0 * (c.y - a.y) - p.y)), sama = lama?.jenis === 'batang' && lama.id === b.id
    // batang yang sedang ditempeli diberi keuntungan jarak supaya tidak berpindah-pindah
    if (j < (sama ? LEPAS : DEKAT) && (!h || j - (sama ? 12 : 0) < h.n)) h = { b, a, c, L: l.L, t: t0, j, n: j - (sama ? 12 : 0) }
  }
  if (!h) return null
  let t = h.t
  if (langkah) { const r = Math.round((t * h.L) / langkah) * langkah / h.L; if (r >= 0 && r <= 1) t = r }
  if (Math.abs(h.t - 0.5) * px(h.L) < 9) t = 0.5
  t = Math.round(t * 1e7) / 1e7
  if (DI_TITIK.has(alat) && (t < 1e-6 || t > 1 - 1e-6)) { const n = P[t < 0.5 ? h.b.i : h.b.j]; return { jenis: 'titik', id: n.id, x: n.x, y: n.y, j: h.j } }
  return { jenis: 'batang', id: h.b.id, t, L: h.L, x: h.a.x + t * (h.c.x - h.a.x), y: h.a.y + t * (h.c.y - h.a.y), j: h.j }
}
