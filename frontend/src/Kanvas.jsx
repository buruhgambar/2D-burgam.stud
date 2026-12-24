import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Gambar, { Tumpuan } from './Gambar.jsx'
import * as M from './model.js'
import { ambil, atur, pesan, pilihKosong, pilihSatu, ubah, useToko } from './toko.js'
import { ambilSet, setSekeluarga } from './hasil.js'
import { fmt } from './format.js'
import { PETUNJUK } from './Properti.jsx'
import { nis, nil, sat } from './satuan.js'
import { LENGKUNG, segerombol, tambahLengkung, titikLengkung } from './kurva.js'
import { BERARAH, NEMPEL, bulatSudut, cariTempel, pasang, sudutDari, vektor } from './pasang.js'

const Tampilan3D = lazy(() => import('./Tampilan3D.jsx'))
const GAMBAR = new Set(['batang', 'parabola', 'busur', 'spline', 'bidang', 'segitiga', 'dimensi', 'panah', 'pindah', 'salin'])
const HANYA_LIHAT = new Set(['pilih', 'geser'])
// Alat yang tetap boleh dipakai saat model terkunci: keterangan gambar tidak memengaruhi analisis.
export const KETERANGAN = new Set(['teks', 'dimensi', 'panah', 'catatan'])
const jarak2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

export default function Kanvas({ svgRef }) {
  const m = useToko((s) => s.model), pilih = useToko((s) => s.pilih), alat = useToko((s) => s.alat), kisi = useToko((s) => s.kisi), snap = useToko((s) => s.snap)
  const hasil = useToko((s) => s.hasil), tampil = useToko((s) => s.tampil), kasus = useToko((s) => s.kasus), paskan = useToko((s) => s.paskan), kunci = useToko((s) => s.terkunci), param = useToko((s) => s.param), setelan = useToko((s) => s.setelan), desain = useToko((s) => s.desain)
  const kotak = useRef(), [uk, setUk] = useState({ w: 800, h: 500 }), [v, setV] = useState({ ox: 100, oy: 400, s: 60 })
  const [kursor, setKursor] = useState(null), [awal, setAwal] = useState([]), [seret, aturSeret] = useState(null), [fase, setFase] = useState(1), [tempelan, setTempel] = useState(null)
  const jari = useRef(new Map()), cubit = useRef(null), sentuh = useRef(false), pasDulu = useRef(null), banyak = useToko((s) => s.pilihBanyak)
  const spasi = useRef(false), lama = useRef(null), tarikan = useRef(null)
  // disimpan juga di ref supaya kejadian beruntun cepat tidak membaca keadaan lama
  const setSeret = (x) => { tarikan.current = x; aturSeret(x) }
  const lihat = HANYA_LIHAT.has(alat) || (kunci && !KETERANGAN.has(alat))

  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => setUk({ w: Math.max(200, e.contentRect.width), h: Math.max(200, e.contentRect.height) }))
    o.observe(kotak.current)
    return () => o.disconnect()
  }, [])
  const siap = uk.w !== 800 || uk.h !== 500
  useLayoutEffect(() => {
    const b = M.batasModel(ambil().model), dx = Math.max(1, b.x1 - b.x0), dy = Math.max(1, b.y1 - b.y0)
    const tepi = ambil().hasil ? 270 : 190, s = Math.min((uk.w - Math.min(tepi, uk.w * 0.36)) / dx, (uk.h - Math.min(tepi, uk.h * 0.4)) / dy, 160)
    const baru = { s, ox: uk.w / 2 - ((b.x0 + b.x1) / 2) * s, oy: uk.h / 2 + ((b.y0 + b.y1) / 2) * s }
    pasDulu.current = { v: baru, w: uk.w, h: uk.h }
    setV(baru)
  }, [paskan, siap, kunci])
  // ukuran kanvas berubah (layar diputar atau panel dibuka): dipaskan lagi, kecuali gambarnya sudah digeser sendiri
  useLayoutEffect(() => {
    const p = pasDulu.current
    if (!p || (p.w === uk.w && p.h === uk.h)) return
    if (v === p.v) { atur({ paskan: ambil().paskan + 1 }); return }
    setV({ ...v, ox: v.ox + (uk.w - p.w) / 2, oy: v.oy + (uk.h - p.h) / 2 })
    pasDulu.current = { ...p, w: uk.w, h: uk.h }
  }, [uk])
  useEffect(() => { setAwal([]); setTempel(null); lama.current = null }, [alat, kunci])

  useEffect(() => {
    const turun = (e) => {
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || document.querySelector('dialog[open]')) return
      if (e.key === ' ' && e.target.tagName !== 'BUTTON') { spasi.current = true; e.preventDefault() }
      if (e.key === 'Escape') { if (tarikan.current?.jenis === 'pasang') setSeret(null); setAwal((a) => { if (!a.length) atur({ alat: 'pilih', pilih: pilihKosong }); return [] }) }
      if (e.key === 'Enter' && ambil().alat === 'spline') setAwal((a) => { if (a.length > 1) selesaiLengkung(a); return a.length > 1 ? [] : a })
      if (e.key === 'Enter' && ambil().alat === 'bidang') setAwal((a) => { if (a.length === 3) selesaiBidang(a); return a.length === 3 ? [] : a })
    }
    const naik = (e) => { if (e.key === ' ') spasi.current = false }
    addEventListener('keydown', turun); addEventListener('keyup', naik)
    return () => { removeEventListener('keydown', turun); removeEventListener('keyup', naik) }
  }, [])

  // Riwayat waktu dan pushover diputar sepanjang bingkainya; ragam getar bergerak bolak-balik; beban statik tumbuh dari nol.
  const jenisSumber = tampil.sumber.split('|')[0]
  useEffect(() => {
    if (!tampil.animasi || !hasil) { setFase(1); return }
    let id, t0, lalu
    const bingkai = jenisSumber === 'riwayat' ? hasil.riwayat?.bingkai : jenisSumber === 'pushover' ? hasil.pushover?.langkah : null
    if (bingkai) {
      setFase(1)
      // riwayat waktu: detik sebenarnya; pushover: seluruh langkah dalam enam detik
      const akhir = jenisSumber === 'riwayat' ? bingkai.at(-1).t : 6, saat = (i) => (jenisSumber === 'riwayat' ? bingkai[i].t : (i / (bingkai.length - 1)) * akhir)
      let ke = Math.min(ambil().tampil.langkah, bingkai.length - 1), t = ke >= bingkai.length - 1 ? 0 : saat(ke)
      if (t === 0) ke = 0
      const f = (kini) => {
        const s = ambil().tampil
        if (lalu !== undefined && s.langkah !== ke) { ke = Math.min(s.langkah, bingkai.length - 1); t = saat(ke) }         // bilah digeser saat diputar
        else if (lalu !== undefined) t += (Math.min(kini - lalu, 250) / 1000) * (s.kecepatan || 1)
        lalu = kini
        if (t > akhir) t = 0
        let i = Math.min(bingkai.length - 1, Math.floor((t / akhir) * (bingkai.length - 1)))
        while (i < bingkai.length - 1 && saat(i + 1) <= t) i++
        while (i > 0 && saat(i) > t) i--
        ke = i
        if (i !== s.langkah) atur({ tampil: { ...s, langkah: i } })
        id = requestAnimationFrame(f)
      }
      id = requestAnimationFrame(f)
      return () => cancelAnimationFrame(id)
    }
    const f = (t) => { t0 ??= t; const w = ((t - t0) / 1000) * 2.4; setFase(jenisSumber === 'modal' ? Math.sin(w) : (1 - Math.cos(w)) / 2); id = requestAnimationFrame(f) }
    id = requestAnimationFrame(f)
    return () => cancelAnimationFrame(id)
  }, [tampil.animasi, hasil, jenisSumber])

  const dunia = (e) => { const r = svgRef.current.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top; return { px, py, x: (px - v.ox) / v.s, y: (v.oy - py) / v.s } }
  const S = (p) => [v.ox + p.x * v.s, v.oy - p.y * v.s]
  const P = useMemo(() => M.petaTitik(m), [m])
  // jari kurang teliti dibanding tetikus, jadi jangkauannya diperlebar
  const dekatTitik = (p, r = sentuh.current ? 22 : 10) => {
    let h = null
    for (const t of m.titik) { const d = jarak2(t, p) * v.s; if (d < r && (!h || d < h.d)) h = { t, d } }
    return h?.t
  }
  const dekatBatang = (p, r = sentuh.current ? 18 : 8) => {
    let h = null
    for (const b of m.batang) { const l = M.letakPada(P[b.i], P[b.j], p); if (l.t >= 0 && l.t <= 1 && l.d * v.s < r && (!h || l.d < h.d)) h = { b, ...l } }
    return h
  }
  const dalamBidang = (p) => [...m.bidang].reverse().find((d) => {
    const q = d.titik.map((t) => P[t])
    let c = false
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i].y > p.y !== q[j].y > p.y && p.x < ((q[j].x - q[i].x) * (p.y - q[i].y)) / (q[j].y - q[i].y) + q[i].x) c = !c
    return c
  })
  const keKisi = (p) => (snap ? { x: Math.round(p.x / kisi) * kisi, y: Math.round(p.y / kisi) * kisi } : { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 })
  function tempel(p, e) {
    const t = dekatTitik(p)
    if (t) return { x: t.x, y: t.y, jenis: 'titik' }
    let q = keKisi(p)
    const b = dekatBatang(p)
    if (b) {
      const a = P[b.b.i], c = P[b.b.j], lk = M.letakPada(a, c, q)
      if (lk.d < 1e-6 && lk.t > 0 && lk.t < 1) return { ...q, jenis: 'batang' }
      const r = Math.abs(b.t - 0.5) * b.L * v.s < 12 ? 0.5 : b.t
      return { x: a.x + r * (c.x - a.x), y: a.y + r * (c.y - a.y), jenis: 'batang' }
    }
    const a = awal.at(-1)
    if (a && e?.shiftKey) {
      const u = Math.round(Math.atan2(p.y - a.y, p.x - a.x) / (Math.PI / 4)) * (Math.PI / 4), dx = q.x - a.x, dy = q.y - a.y
      if (Math.abs(Math.cos(u)) < 1e-6) q = { x: a.x, y: q.y }
      else if (Math.abs(Math.sin(u)) < 1e-6) q = { x: q.x, y: a.y }
      else { const l = Math.max(Math.abs(dx), Math.abs(dy)); q = { x: a.x + l * Math.sign(Math.cos(u)), y: a.y + l * Math.sign(Math.sin(u)) } }
    }
    return { ...q, jenis: 'kisi' }
  }
  function ujung(q) {
    const a = awal.at(-1), L = ambil().param.panjang
    if (alat !== 'batang' || !a || !L) return q
    const d = jarak2(q, a)
    return d < 1e-9 ? q : { ...q, x: a.x + ((q.x - a.x) * L) / d, y: a.y + ((q.y - a.y) * L) / d }
  }
  function selesaiBidang(a) {
    const pr = ambil().param
    ubah((m) => {
      const t = a.map((p) => M.tambahTitik(m, p.x, p.y))
      if (new Set(t).size !== t.length) throw new Error('Sudut bidang tidak boleh berimpit.')
      M.tambahBidang(m, t, { material: pr.materialBidang && M.cari(m.material, pr.materialBidang) ? pr.materialBidang : (m.material.find((x) => x.jenis === 'beton') || m.material[0]).id, tebal: pr.tebal })
    })
  }
  function selesaiLengkung(a) {
    const { alat, param: pr } = ambil(), pen = M.cari(ambil().model.penampang, pr.penampang) ? pr.penampang : ambil().model.penampang[0]?.id
    ubah((m) => tambahLengkung(m, alat, a, pr, { penampang: pen, ...(pr.rangka ? { lepasI: true, lepasJ: true } : {}) }))
  }
  const jumlahPilih = pilih.titik.length + pilih.batang.length + pilih.bidang.length
  // titik yang ikut bergerak ketika pilihan dipindah
  const titikPilihan = () => [...new Set([...pilih.titik, ...m.batang.filter((b) => pilih.batang.includes(b.id)).flatMap((b) => [b.i, b.j]), ...m.bidang.filter((b) => pilih.bidang.includes(b.id)).flatMap((b) => b.titik)])]
  const keterangan = (isi) => { let id; ubah((m) => { id = M.idBaru(m.anotasi, 'A'); m.anotasi.push({ id, ...isi }) }, null, true); atur({ alat: 'pilih', pilih: { ...pilihKosong, anotasi: [id] } }) }

  function gambarAlat(p, e) {
    const pr = ambil().param, q = ujung(tempel(p, e))
    if (alat === 'batang') {
      const a = awal.at(-1)
      if (!a) { setAwal([q]); return }
      if (jarak2(a, q) < 1e-6) return
      const pen = M.cari(m.penampang, pr.penampang) ? pr.penampang : m.penampang[0]?.id
      ubah((m) => { const i = M.tambahTitik(m, a.x, a.y), j = M.tambahTitik(m, q.x, q.y); M.tambahBatang(m, i, j, { penampang: pen, ...(pr.rangka ? { lepasI: true, lepasJ: true } : {}) }) })
      setAwal([q])
    } else if (LENGKUNG.has(alat)) {
      const a = awal.at(-1)
      if (alat === 'spline' && a && jarak2(a, q) < 1e-6) { if (awal.length > 1) { selesaiLengkung(awal); setAwal([]) } return }
      if (awal.some((t) => jarak2(t, q) < 1e-6)) return
      const b = [...awal, awal.length === 2 && alat !== 'spline' ? bebasKe(p, q) : q]
      if (alat !== 'spline' && b.length === 3) { selesaiLengkung(b); setAwal([]) } else setAwal(b)
    } else if (alat === 'bidang' || alat === 'segitiga') {
      const a = [...awal, q]
      if (a.length >= (alat === 'segitiga' ? 3 : 4)) { selesaiBidang(a); setAwal([]) } else setAwal(a)
    } else if (alat === 'dimensi') {
      if (awal.length < 2) { if (!awal.length || jarak2(awal[0], q) > 1e-6) setAwal([...awal, q]); return }
      keterangan({ jenis: 'dimensi', x: awal[0].x, y: awal[0].y, x2: awal[1].x, y2: awal[1].y, jarak: jarakDimensi(p) })
      setAwal([])
    } else if (alat === 'panah') {
      if (!awal.length) { setAwal([{ x: p.x, y: p.y, ...(dekatTitik(p) || dekatBatang(p) ? q : {}) }]); return }
      keterangan({ jenis: 'panah', x: awal[0].x, y: awal[0].y, x2: p.x, y2: p.y, teks: 'Keterangan' }); setAwal([])
    } else if (alat === 'teks' || alat === 'catatan') keterangan({ jenis: alat, x: p.x, y: p.y, teks: alat === 'teks' ? 'Teks' : 'Catatan' })
    else if (alat === 'pindah' || alat === 'salin') {
      if (!awal.length) {
        if (!jumlahPilih) { const t = dekatTitik(p), b = !t && dekatBatang(p), d = !t && !b && dalamBidang(p); if (t) pilihSatu('titik', t.id); else if (b) pilihSatu('batang', b.b.id); else if (d) pilihSatu('bidang', d.id); else pesan('Pilih dulu yang mau dipindah atau disalin.', true); return }
        setAwal([q]); return
      }
      const dx = q.x - awal[0].x, dy = q.y - awal[0].y
      if (Math.hypot(dx, dy) < 1e-9) return
      if (alat === 'pindah') { const t = titikPilihan(); ubah((m) => M.pindah(m, t, dx, dy)); setAwal([]); atur({ alat: 'pilih' }) } else ubah((m) => M.gandakan(m, ambil().pilih, dx, dy, 1))
    }
  }
  // titik pengatur lengkungan mengikuti kursor bila tidak sedang menempel ke kisi
  const bebasKe = (p, q) => (snap ? { x: Math.round(p.x / (kisi / 4)) * (kisi / 4), y: Math.round(p.y / (kisi / 4)) * (kisi / 4) } : q)
  function jarakDimensi(p) { const [a, b] = awal, L = jarak2(a, b); return Math.round(((-(b.y - a.y) * (p.x - a.x) + (b.x - a.x) * (p.y - a.y)) / L) * 1000) / 1000 }

  // gerakan tarik setelah menempel: arah untuk tumpuan dan beban titik, panjang atau arah untuk beban terbagi
  function gerakan(p, e, t) {
    const [ax, ay] = S(t), dx = p.px - ax, dy = -(p.py - ay), r = Math.hypot(dx, dy), langkah = e.altKey ? 1 : 15
    if (BERARAH.has(alat) || alat === 'bebanTepi') return r < 14 ? (alat === 'bebanTepi' ? { sudut: 0 } : {}) : { sudut: bulatSudut(sudutDari(dx, dy), langkah), tarik: true }
    if (alat === 'bebanMerata' || alat === 'bebanLinear' || alat === 'bebanTrapesium') {
      const b = M.cari(m.batang, t.id), a = P[b.i], c = P[b.j], L = jarak2(a, c), ex = [(c.x - a.x) / L, (c.y - a.y) / L]
      const sejajar = Math.abs(dx * ex[0] + dy * ex[1]), tegak = Math.abs(-dx * ex[1] + dy * ex[0])
      if (r < 12) return {}
      if (tegak > sejajar && tegak > 26) return { sudut: bulatSudut(sudutDari(dx, dy), langkah), tarik: true }
      let t2 = Math.min(1, Math.max(0, t.t + (dx * ex[0] + dy * ex[1]) / v.s / L))
      const lk = snap ? kisi / 10 : 0.01
      t2 = Math.min(1, Math.max(0, (Math.round((t2 * L) / lk) * lk) / L))
      if (Math.abs(1 - t2) * L * v.s < 10) t2 = 1
      if (t2 * L * v.s < 10) t2 = 0
      return { t2, tarik: true }
    }
    return {}
  }
  const cari = (p) => (lama.current = cariTempel(m, P, p, v.s * (sentuh.current ? 0.6 : 1), alat, lama.current, snap ? kisi / 10 : 0.01))

  // dua jari: cubit untuk memperbesar sekaligus menggeser
  const ukurJari = () => { const [a, b] = [...jari.current.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)) } }
  const lepasJari = (e) => {
    jari.current.delete(e.pointerId)
    if (cubit.current && !jari.current.size) { cubit.current = null; return true }
    return !!cubit.current
  }
  const turun = (e) => {
    if (e.target.closest('button')) return
    const p = dunia(e)
    svgRef.current.setPointerCapture(e.pointerId)
    sentuh.current = e.pointerType === 'touch'
    if (sentuh.current) {
      jari.current.set(e.pointerId, { x: p.px, y: p.py })
      if (jari.current.size === 2) { cubit.current = { v, ...ukurJari() }; setSeret(null); setTempel(null); return }
      if (cubit.current || jari.current.size > 2) return
    }
    if (e.button === 1 || e.button === 2 || spasi.current || alat === 'geser') { setSeret({ jenis: 'layar', px: p.px, py: p.py, ox: v.ox, oy: v.oy, tombol: e.button }); return }
    if (e.button !== 0) return
    if (!lihat) {
      // dengan jari, titik baru ditaruh saat jari diangkat supaya letaknya bisa diatur dulu
      if (!NEMPEL.has(alat)) { if (sentuh.current) { setSeret({ jenis: 'ketuk', p }); setKursor({ ...tempel(p, e), px: p.px, py: p.py, wx: p.x, wy: p.y }) } else gambarAlat(p, e); return }
      const t = cari(p)
      if (!t) return pesan(alat === 'bebanTepi' ? 'Dekatkan kursor ke tepi bidang.' : 'Dekatkan kursor ke batang atau titik sampai menempel.', true)
      // jari jarang tepat di batangnya, jadi arah dan panjang baru dibaca setelah jarinya benar-benar digeser
      setSeret({ jenis: 'pasang', tempat: t, g: sentuh.current ? {} : gerakan(p, e, t), mulai: sentuh.current ? p : null })
      return
    }
    const an = e.target.closest?.('[data-anotasi]')?.dataset.anotasi
    if (an) { pilihSatu('anotasi', an, e.shiftKey || banyak); const n = M.cari(m.anotasi, an); setSeret({ jenis: 'anotasi', id: an, p, awal: n, dx: 0, dy: 0 }); return }
    const t = dekatTitik(p), b = !t && dekatBatang(p)
    if (t) {
      const tambah = e.shiftKey || banyak, sudah = pilih.titik.includes(t.id)
      if (!sudah || tambah) pilihSatu('titik', t.id, tambah)
      if (!kunci && !tambah && (!sentuh.current || sudah)) setSeret({ jenis: 'titik', id: t.id, x: t.x, y: t.y, dx: 0, dy: 0 })
    } else if (b) {
      const g = e.ctrlKey || e.metaKey ? [b.b.id] : segerombol(m, b.b.id)      // Ctrl: satu segmen lengkung saja
      const tambah = e.shiftKey || banyak
      if (g.length === 1) pilihSatu('batang', g[0], tambah)
      else atur({ pilih: { ...(tambah ? pilih : pilihKosong), batang: tambah ? [...new Set([...pilih.batang, ...g])] : g } })
    }
    else if (sentuh.current && !banyak) setSeret({ jenis: 'layar', px: p.px, py: p.py, ox: v.ox, oy: v.oy, tombol: 0, ketuk: p })
    else setSeret({ jenis: 'kotak', x0: p.px, y0: p.py, x1: p.px, y1: p.py, tambah: e.shiftKey || banyak, p })
  }
  const gerak = (e) => {
    const p = dunia(e)
    if (jari.current.has(e.pointerId)) {
      jari.current.set(e.pointerId, { x: p.px, y: p.py })
      if (cubit.current) {
        if (jari.current.size === 2) { const c = cubit.current, j = ukurJari(), s = Math.min(3000, Math.max(1, (c.v.s * j.d) / c.d)), q = s / c.v.s; setV({ s, ox: j.x - (c.x - c.v.ox) * q, oy: j.y - (c.y - c.v.oy) * q }) }
        return
      }
    }
    if (tarikan.current && e.buttons === 0) setSeret(null)          // tombol dilepas di luar jendela
    const seret = tarikan.current
    if (seret?.jenis === 'layar') setV({ ...v, ox: seret.ox + p.px - seret.px, oy: seret.oy + p.py - seret.py })
    else if (seret?.jenis === 'kotak') setSeret({ ...seret, x1: p.px, y1: p.py })
    else if (seret?.jenis === 'ketuk') setSeret({ ...seret, p })
    else if (seret?.jenis === 'pasang') { if (seret.mulai && Math.hypot(p.px - seret.mulai.px, p.py - seret.mulai.py) < 16) return; setSeret({ ...seret, mulai: null, g: gerakan(p, e, seret.tempat) }) }
    else if (seret?.jenis === 'anotasi') setSeret({ ...seret, dx: p.x - seret.p.x, dy: p.y - seret.p.y })
    else if (seret?.jenis === 'titik') { const q = keKisi(p), t = m.titik.find((t) => t.id !== seret.id && jarak2(t, p) * v.s < 10) || q; if (jarak2(p, seret) * v.s > 5 || seret.dx || seret.dy) setSeret({ ...seret, dx: t.x - seret.x, dy: t.y - seret.y }) }
    if (!lihat && NEMPEL.has(alat) && seret?.jenis !== 'pasang') setTempel(cari(p))
    setKursor({ ...tempel(p, e), px: p.px, py: p.py, wx: p.x, wy: p.y })
  }
  const naik = (e) => {
    if (e.pointerType === 'touch' && lepasJari(e)) return
    const seret = tarikan.current
    if (seret?.jenis === 'ketuk') gambarAlat(seret.p, e)
    if (seret?.ketuk && Math.hypot(v.ox - seret.ox, v.oy - seret.oy) < 6) { const d = dalamBidang(seret.ketuk); d ? pilihSatu('bidang', d.id) : atur({ pilih: pilihKosong }) }
    if (seret?.jenis === 'pasang') { ubah((m) => pasang(m, alat, seret.tempat, seret.g, ambil().param, ambil().kasus)); setTempel(null); lama.current = null }
    if (seret?.jenis === 'anotasi' && Math.hypot(seret.dx, seret.dy) * v.s > 3) ubah((m) => { const n = M.cari(m.anotasi, seret.id); geserAnotasi(n, seret.dx, seret.dy) }, null, true)
    if (seret?.jenis === 'titik' && (seret.dx || seret.dy)) ubah((m) => M.pindah(m, pilih.titik.includes(seret.id) ? pilih.titik : [seret.id], seret.dx, seret.dy))
    if (seret?.jenis === 'layar' && seret.tombol === 2 && Math.hypot(v.ox - seret.ox, v.oy - seret.oy) < 3) setAwal([])
    if (seret?.jenis === 'kotak') {
      const [x0, x1] = [Math.min(seret.x0, seret.x1), Math.max(seret.x0, seret.x1)], [y0, y1] = [Math.min(seret.y0, seret.y1), Math.max(seret.y0, seret.y1)]
      if (x1 - x0 < 4 && y1 - y0 < 4) {
        const d = dalamBidang(seret.p)
        d ? pilihSatu('bidang', d.id, seret.tambah) : !seret.tambah && atur({ pilih: pilihKosong })
      } else {
        const dl = (t) => { const [x, y] = S(t); return x >= x0 && x <= x1 && y >= y0 && y <= y1 }
        const h = { titik: m.titik.filter(dl).map((t) => t.id), batang: m.batang.filter((b) => dl(P[b.i]) && dl(P[b.j])).map((b) => b.id), bidang: m.bidang.filter((d) => d.titik.every((t) => dl(P[t]))).map((d) => d.id), anotasi: m.anotasi.filter(dl).map((n) => n.id) }
        atur({ pilih: seret.tambah ? Object.fromEntries(Object.keys(h).map((k) => [k, [...new Set([...pilih[k], ...h[k]])]])) : h })
      }
    }
    setSeret(null)
  }
  useEffect(() => {
    const el = svgRef.current, f = (e) => {
      e.preventDefault()
      const r = el.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, k = Math.exp(-e.deltaY * 0.0014)
      setV((v) => { const s = Math.min(3000, Math.max(1, v.s * k)), q = s / v.s; return { s, ox: px - (px - v.ox) * q, oy: py - (py - v.oy) * q } })
    }
    el.addEventListener('wheel', f, { passive: false })
    return () => el.removeEventListener('wheel', f)
  }, [])

  // ---- pratinjau: fungsi pemasangan yang sama dijalankan pada salinan model
  const q = kursor && ujung(kursor), menggambar = GAMBAR.has(alat) && !lihat
  const tempat = seret?.jenis === 'pasang' ? seret.tempat : tempelan, g = seret?.jenis === 'pasang' ? seret.g : {}
  const pra = !lihat && NEMPEL.has(alat) && tempat
  const tampakM = useMemo(() => {
    if (seret?.jenis === 'titik' && (seret.dx || seret.dy)) { const T = new Set(pilih.titik.includes(seret.id) ? pilih.titik : [seret.id]); return { ...m, titik: m.titik.map((t) => (T.has(t.id) ? { ...t, x: t.x + seret.dx, y: t.y + seret.dy } : t)) } }
    if (seret?.jenis === 'anotasi') return { ...m, anotasi: m.anotasi.map((n) => { if (n.id !== seret.id) return n; const c = { ...n }; geserAnotasi(c, seret.dx, seret.dy); return c }) }
    try {
      if (pra) { const c = structuredClone(m); pasang(c, alat, tempat, g, param, kasus); return c }
      if ((alat === 'pindah' || alat === 'salin') && awal.length && q) { const c = structuredClone(m), dx = q.x - awal[0].x, dy = q.y - awal[0].y; if (dx || dy) { alat === 'pindah' ? M.pindah(c, titikPilihan(), dx, dy) : M.gandakan(c, pilih, dx, dy, 1) } return c }
      if (alat === 'dimensi' && awal.length === 2 && kursor) return { ...m, anotasi: [...m.anotasi, { id: '-', jenis: 'dimensi', x: awal[0].x, y: awal[0].y, x2: awal[1].x, y2: awal[1].y, jarak: jarakDimensi({ x: kursor.wx, y: kursor.wy }) }] }
    } catch { /* isian belum lengkap: tampilkan model apa adanya */ }
    return m
  }, [m, seret, pra && `${tempat.jenis}${tempat.id}${tempat.t}${tempat.tepi}`, g.sudut, g.t2, alat, param, kasus, pilih, awal, menggambar && q?.x, menggambar && q?.y, alat === 'dimensi' && kursor?.wx, alat === 'dimensi' && kursor?.wy])

  const set = useMemo(() => ambilSet(hasil, tampil), [hasil, tampil.sumber, tampil.langkah])
  const keluarga = useMemo(() => (hasil ? setSekeluarga(hasil, tampil) : []), [hasil, tampil.sumber])
  const vv = { ...v, lebar: uk.w, tinggi: uk.h }, bersih = tampil.desain && desain ? { ...tampil, diagram: '', lendutan: false, reaksi: false, beban: false, bidang: null } : tampil
  const gambar = useMemo(() => <Gambar m={tampakM} v={vv} set={set} sekeluarga={keluarga} tampil={bersih} kasus={hasil ? bebanTampil(tampil, kasus) : kasus} pilih={pilih} jaring={hasil?.jaring} sifat={hasil?.sifatBatang} fase={fase} desain={desain} />, [tampakM, v, uk, set, keluarga, tampil, kasus, pilih, hasil, fase, desain, setelan.satuan])

  let gk = kisi
  while (gk * v.s < 14) gk *= 2
  let lengkung = null
  if (menggambar && LENGKUNG.has(alat) && awal.length && kursor) try { const t = alat === 'spline' ? [...awal, q] : awal.length === 2 ? [...awal, bebasKe({ x: kursor.wx, y: kursor.wy }, q)] : null; if (t && t.every((u, i) => !i || jarak2(u, t[i - 1]) > 1e-6)) lengkung = titikLengkung(alat, t, param) } catch { /* belum membentuk lengkungan */ }
  const lk = gk * v.s, geserKisi = `translate(${v.ox % lk},${v.oy % lk})`
  const a = awal.at(-1), [tx, ty] = tempat ? S(tempat) : [0, 0]
  const bt = pra && tempat.jenis === 'batang' && M.cari(m.batang, tempat.id)
  return <div className={`kanvas lembar-${setelan.kanvas}`} ref={kotak}>
    <svg ref={svgRef} width={uk.w} height={uk.h} style={tampil.tiga ? { visibility: 'hidden' } : null} className={'alat-' + (seret?.jenis === 'layar' ? 'geser' : lihat && alat !== 'geser' ? 'pilih' : alat)} onPointerDown={turun} onPointerMove={gerak} onPointerUp={naik} onPointerCancel={(e) => { lepasJari(e); setSeret(null) }} onPointerLeave={(e) => { if (e.pointerType === 'touch' && menggambar) return; setKursor(null); if (seret?.jenis !== 'pasang') { setTempel(null); lama.current = null } }} onContextMenu={(e) => e.preventDefault()} role="application" aria-label="Kanvas gambar struktur">
      {setelan.kisiTampil && <g className="kisi"><defs><pattern id="kisi" width={lk} height={lk} patternUnits="userSpaceOnUse" patternTransform={geserKisi}>
        {setelan.kisiJenis === 'garis' && <path d={`M${lk},0H0V${lk}`} fill="none" stroke="var(--g-kisi)" strokeWidth="1" />}
        {setelan.kisiJenis === 'titik' && [[0, 0], [lk, 0], [0, lk], [lk, lk]].map(([x, y]) => <circle key={x + '-' + y} cx={x} cy={y} r="1.5" fill="var(--g-kisi2)" />)}
        {setelan.kisiJenis === 'silang' && [[0, 0], [lk, 0], [0, lk], [lk, lk]].map(([x, y]) => <path key={x + '-' + y} d={`M${x - 4},${y}h8M${x},${y - 4}v8`} stroke="var(--g-kisi2)" />)}</pattern></defs>
        <rect width={uk.w} height={uk.h} fill="url(#kisi)" /><path d={`M0,${v.oy}H${uk.w}M${v.ox},0V${uk.h}`} stroke="var(--g-kisi)" strokeWidth="1.6" /></g>}
      <g id="isi-gambar">{gambar}</g>
      {pra && <g pointerEvents="none"><circle cx={tx} cy={ty} r="6" fill="none" stroke="var(--seri1)" strokeWidth="2" />
        {g.sudut !== undefined && g.tarik && (() => { const [x, y] = vektor(g.sudut); return <><line x1={tx} y1={ty} x2={tx + x * 78} y2={ty - y * 78} stroke="var(--seri1)" strokeWidth="1.8" strokeDasharray="7 5" /><text className="g-baca biru" x={tx + x * 96} y={ty - y * 92 + 4} textAnchor="middle">{fmt(Math.abs(g.sudut), Number.isInteger(g.sudut) ? 0 : 1)}°</text></> })()}
        {bt && (() => {
          const A = P[bt.i], B = P[bt.j], L = jarak2(A, B), n = [-(B.y - A.y) / L, (B.x - A.x) / L], t = g.t2 === undefined ? [tempat.t] : [Math.min(tempat.t, g.t2), Math.max(tempat.t, g.t2)], batas = [0, ...t, 1]
          return batas.slice(1).map((e, i) => { const d = (e - batas[i]) * L; if (d < 1e-6) return null; const c = (e + batas[i]) / 2, [x, y] = S({ x: A.x + c * (B.x - A.x), y: A.y + c * (B.y - A.y) }); return <text key={i} className="g-baca biru" x={x + n[0] * -16} y={y - n[1] * -16 + 4} textAnchor="middle">{nis(d, 'm', 2)}</text> })
        })()}</g>}
      {!lihat && NEMPEL.has(alat) && !pra && kursor && <g pointerEvents="none" opacity="0.45">{['jepit', 'sendi', 'rol', 'jepitGeser', 'pegas'].includes(alat) ? <Tumpuan t={alat === 'pegas' ? { pegas: { ky: 1 } } : { tumpuan: alat }} x={kursor.px} y={kursor.py} /> : <circle cx={kursor.px} cy={kursor.py} r="6" fill="none" stroke="var(--g-beban)" strokeWidth="2" strokeDasharray="3 3" />}</g>}
      {menggambar && awal.length > 0 && q && !(alat === 'dimensi' && awal.length === 2) && <g pointerEvents="none">{lengkung && <polyline points={lengkung.map(S).join(' ')} fill="none" stroke="var(--seri1)" strokeWidth="2.6" />}<polyline points={[...awal, alat === 'panah' ? { x: kursor.wx, y: kursor.wy } : q].map(S).join(' ')} fill="none" stroke="var(--seri1)" strokeWidth="2" strokeDasharray="6 4" />
        <text x={S(q)[0] + 14} y={S(q)[1] - 14} className="g-baca">{nis(jarak2(q, a), 'm', 2)} ; {fmt((Math.atan2(q.y - a.y, q.x - a.x) * 180) / Math.PI, 1)}°</text></g>}
      {q && menggambar && <g pointerEvents="none" stroke="var(--seri1)" fill="none" strokeWidth="1.5">{q.jenis === 'titik' ? <rect x={S(q)[0] - 7} y={S(q)[1] - 7} width="14" height="14" /> : <circle cx={S(q)[0]} cy={S(q)[1]} r="5" />}</g>}
      {seret?.jenis === 'kotak' && <rect x={Math.min(seret.x0, seret.x1)} y={Math.min(seret.y0, seret.y1)} width={Math.abs(seret.x1 - seret.x0)} height={Math.abs(seret.y1 - seret.y0)} fill="var(--seri1)" fillOpacity="0.1" stroke="var(--seri1)" strokeDasharray="4 3" />}
    </svg>
    {tampil.tiga && <Suspense fallback={<div className="kosong">Memuat tampilan 3D…</div>}><Tampilan3D m={m} jaring={hasil?.jaring} sifat={hasil?.sifatBatang} set={set} sekeluarga={keluarga} tampil={tampil} desain={tampil.desain ? desain : null} pilih={pilih} tema={setelan.tema + setelan.kanvas} /></Suspense>}
    {!m.batang.length && !m.bidang.length && alat === 'pilih' && !tampil.tiga && <div className="kosong"><p>Kanvas masih kosong.</p><div><button className="tombol" onClick={() => atur({ dialog: { nama: 'template' } })}>Pilih template</button> <button className="tombol" onClick={() => atur({ alat: 'batang' })}>Gambar batang</button></div></div>}
    {!lihat && PETUNJUK[alat] && <p className="petunjuk-sentuh">{PETUNJUK[alat].replaceAll('Klik', 'Ketuk').replaceAll('klik', 'ketuk').split(/(?<=\.) /).filter((t) => !/Shift|Esc|Alt|Enter/.test(t))[0]}</p>}
    {menggambar && awal.length > 0 && <button className="tombol selesai-sentuh" onClick={() => { if (alat === 'spline' && awal.length > 1) selesaiLengkung(awal); setAwal([]) }}>{alat === 'spline' && awal.length > 1 ? 'Selesai' : alat === 'batang' ? 'Akhiri garis' : 'Batal'}</button>}
    <div className="koordinat">{q && !tampil.tiga ? `X ${nil(q.x, 'm', 2)}  Y ${nil(q.y, 'm', 2)} ${sat('m')}` : ''}</div>
  </div>
}

function geserAnotasi(n, dx, dy) { n.x += dx; n.y += dy; if (n.x2 !== undefined) { n.x2 += dx; n.y2 += dy } }

// Beban yang digambar bersama hasil: hanya kasus beban tunggal yang punya gambar beban sendiri.
export const bebanTampil = (t) => (t.sumber.startsWith('linear|k:') ? t.sumber.slice(9) : null)
