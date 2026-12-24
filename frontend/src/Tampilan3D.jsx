// Tampilan 3D: penampang asli diekstrusi sepanjang batang, bidang setebal aslinya.
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { bagianPenampang } from './bentuk.js'
import { batasModel, petaTitik } from './model.js'
import { Legenda, skalaOtomatis, warnaKontur, warnaRasio } from './Gambar.jsx'
import { TEGANGAN } from './hasil.js'
import { PADA_BATANG, rentangTegangan, teganganBatang, teganganSet } from './tegangan.js'
import { nil, sat } from './satuan.js'

const WARNA = { baja: 0x7d9cbf, ringan: 0xa9b8c6, beton: 0xb9b9b4, kayu: 0xc99a62, tulangan: 0xc0392b }

// Pita warna sebagai tekstur, supaya peralihan antar titik tetap mengikuti skala warnanya.
function pita(dua) {
  const n = 256, c = document.createElement('canvas')
  c.width = n; c.height = 1
  const x = c.getContext('2d')
  for (let i = 0; i < n; i++) { x.fillStyle = warnaKontur(i / (n - 1), dua); x.fillRect(i, 0, 1, 1) }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false
  return t
}
// Sisi penampang dipecah supaya tegangan yang tidak linear terhadap tinggi (geser) ikut tergambar.
const rapatkan = (p, d) => p.flatMap((a, i) => { const b = p[(i + 1) % p.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / d)); return Array.from({ length: n }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]) })
const N = 16                                                   // potongan sepanjang batang yang melendut atau berwarna
// Garis tepi: sudut tajam penampang diteruskan sepanjang batang, ditambah keliling kedua ujungnya.
function garisTepi(p, n) {
  const h = []
  p.forEach((b, i) => {
    const a = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length], u = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.atan2(c[1] - b[1], c[0] - b[0])
    if (Math.cos(u) < 0.85) for (let k = 0; k < n; k++) h.push([...b, k / n], [...b, (k + 1) / n])
    for (const z of [0, 1]) h.push([...b, z], [...c, z])
  })
  return h
}

export default function Tampilan3D({ m, jaring, sifat, set, sekeluarga, tampil, desain, pilih, tema }) {
  const el = useRef(), adegan = useRef(null)
  const kontur = useMemo(() => {
    const k = desain || !set ? -1 : TEGANGAN.findIndex((b) => b[0] === tampil.bidang)
    if (k < 0) return null
    const bidang = (k < 6 && jaring && teganganSet(m, jaring, set)) || {}, batang = (PADA_BATANG.has(tampil.bidang) && teganganBatang(m, sifat, set)) || {}
    if (!Object.keys(bidang).length && !Object.keys(batang).length) return null
    const [i, a] = rentangTegangan(m, jaring, sekeluarga, k, sifat), dua = a > 0 && i < 0, puncak = Math.max(a, -i), lo = dua ? -puncak : i, hi = dua ? puncak : a
    return { k, bidang, batang, dua, z: (v) => Math.min(0.999, Math.max(0.001, (v - lo) / (hi - lo || 1))),
      legenda: { judul: `${TEGANGAN[k][1]} (${sat('MPa')})`, warna: Array.from({ length: 24 }, (_, n) => warnaKontur(1 - n / 23, dua)), nilai: [0, 0.25, 0.5, 0.75, 1].map((f) => nil(hi - f * (hi - lo), 'MPa', 2)) } }
  }, [m, jaring, sifat, set, sekeluarga, tampil.bidang, desain])
  useEffect(() => {
    const w = el.current, r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }), s = new THREE.Scene(), k = new THREE.PerspectiveCamera(35, 1, 0.01, 5000), o = new OrbitControls(k, r.domElement)
    r.setPixelRatio(Math.min(2, devicePixelRatio))
    w.append(r.domElement)
    s.add(new THREE.HemisphereLight(0xffffff, 0x777777, 2.2))
    const l = new THREE.DirectionalLight(0xffffff, 2)
    l.position.set(3, 6, 8); s.add(l)
    const isi = new THREE.Group()
    s.add(isi)
    const gambar = () => r.render(s, k)
    gambar.kanvas = r.domElement
    o.addEventListener('change', gambar)
    const ukur = new ResizeObserver(([e]) => { const { width: a, height: b } = e.contentRect; if (!a || !b) return; r.setSize(a, b); k.aspect = a / b; k.updateProjectionMatrix(); gambar() })
    ukur.observe(w)
    adegan.current = { isi, k, o, gambar, pas: true }
    return () => { ukur.disconnect(); o.dispose(); buang(isi); r.dispose(); r.domElement.remove(); adegan.current = null }
  }, [])

  // Bentuk dibangun sekali; saat animasi hanya posisi titik dan warnanya yang diperbarui.
  const sempit = innerWidth < 640 || innerHeight < 520
  const kunciWarna = kontur ? `${kontur.k}|${kontur.dua}|${Object.keys(kontur.batang)}|${Object.keys(kontur.bidang)}` : '', melendut = !!(set && tampil.lendutan && set.jenis !== 'selubung' && !desain)
  useEffect(() => {
    const A = adegan.current
    if (!A) return
    buang(A.isi)
    A.ubah = []
    const P = petaTitik(m), xs = m.titik.map((t) => t.x), ys = m.titik.map((t) => t.y)
    if (!xs.length) { A.gambar(); return }
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), besar = Math.max(1, x1 - x0, y1 - y0)
    const css = getComputedStyle(el.current), warna = (n) => new THREE.Color(css.getPropertyValue(n).trim() || '#888')
    const mat = Object.fromEntries(m.material.map((q) => [q.id, q])), tekstur = kontur && pita(kontur.dua), cache = {}
    const garis = (n) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); return g }
    for (const b of m.batang) {
      const p = m.penampang.find((q) => q.id === b.penampang), a = P[b.i], c = P[b.j]
      if (!p) continue
      const L = Math.hypot(c.x - a.x, c.y - a.y), e = [(c.x - a.x) / L, (c.y - a.y) / L], d = desain && (desain.batang[b.id]?.ikut ? desain.batang[desain.batang[b.id].ikut] : desain.batang[b.id])
      const bagian = (cache[p.id] ??= bagianPenampang(p)), teg = kontur?.batang[b.id], n = melendut || teg ? N : 1
      // letak serat dihitung dari tepi bawah penampang, supaya cocok dengan tegangan yang mengacu ke titik beratnya
      const tinggi = bagian.flatMap((g) => g.luar.map((q) => q[b.putar ? 0 : 1])), bawah = Math.min(...tinggi), H = Math.max(...tinggi) - bawah
      bagian.forEach((g) => {
        if (teg && g.jenis === 'tulangan') return
        const luar = teg ? rapatkan(g.luar, H / 10) : g.luar, lubang = g.lubang && (teg ? rapatkan(g.lubang, H / 10) : g.lubang), V = ([x, y]) => new THREE.Vector2(x / 1000, y / 1000), s = new THREE.Shape(luar.map(V))
        if (lubang) s.holes.push(new THREE.Path(lubang.map(V)))
        const geo = new THREE.ExtrudeGeometry(s, { depth: 1, steps: n, bevelEnabled: false }), q = geo.attributes.position, j = g.jenis === 'tulangan' ? 'tulangan' : mat[g.material]?.jenis, tembus = j === 'beton' && bagian.length > 1
        // sumbu penampang (u, w) menjadi arah keluar bidang dan sumbu lokal y; z menjadi panjang batang
        const daftar = (jumlah, ambil) => { const o = { k: new Uint8Array(jumlah), y: new Float32Array(jumlah), z: new Float32Array(jumlah) }; for (let i = 0; i < jumlah; i++) { const [u, w, t] = ambil(i); o.k[i] = Math.round(t * n); o.y[i] = b.putar ? u : w; o.z[i] = b.putar ? w : -u } return o }
        const isi = daftar(q.count, (i) => [q.getX(i), q.getY(i), q.getZ(i)]), color = d ? warna(/--[\w-]+/.exec(warnaRasio(d))[0]) : pilih.batang.includes(b.id) ? warna('--seri1') : new THREE.Color(WARNA[j] ?? 0x9aa5b0)
        if (teg) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(q.count * 2).fill(0.5), 2))
        A.isi.add(new THREE.Mesh(geo, teg ? new THREE.MeshBasicMaterial({ map: tekstur, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.05, side: THREE.DoubleSide, transparent: tembus, opacity: tembus ? 0.45 : 1, depthWrite: !tembus })))
        A.ubah.push({ jenis: 'batang', id: b.id, geo, isi, a, e, L, n, teg: !!teg, bawah: bawah / 1000, H: H / 1000 })
        const t = [...garisTepi(g.luar, n), ...(g.lubang ? garisTepi(g.lubang, n) : [])], gt = garis(t.length)
        A.isi.add(new THREE.LineSegments(gt, new THREE.LineBasicMaterial({ color: teg ? 0x222222 : warna('--g-str'), transparent: true, opacity: 0.45 })))
        A.ubah.push({ jenis: 'batang', id: b.id, geo: gt, isi: daftar(t.length, (i) => [t[i][0] / 1000, t[i][1] / 1000, t[i][2]]), a, e, L, n })
      })
    }
    for (const b of m.bidang) {
      const teg = kontur?.bidang[b.id], j = (melendut || teg) && jaring?.[b.id], t = b.tebal / 1000
      if (j) {                                              // bidang yang berpindah atau berwarna digambar per elemen
        const titik = [], sisi = []                         // [elemen, sudut, z]
        j.xy.forEach((q, n) => {
          for (const z of [t / 2, -t / 2]) for (let i = 1; i < q.length - 1; i++) titik.push([n, 0, z], [n, i, z], [n, i + 1, z])
          q.forEach((_, i) => sisi.push([n, i, t / 2], [n, (i + 1) % q.length, t / 2]))
        })
        const geo = garis(titik.length), tepi = garis(sisi.length)
        if (teg) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(titik.length * 2).fill(0.5), 2))
        A.isi.add(new THREE.Mesh(geo, teg ? new THREE.MeshBasicMaterial({ map: tekstur, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ color: pilih.bidang.includes(b.id) ? warna('--seri1') : new THREE.Color(WARNA[mat[b.material]?.jenis] ?? 0xb9b9b4), roughness: 0.9, side: THREE.DoubleSide })), new THREE.LineSegments(tepi, new THREE.LineBasicMaterial({ color: warna('--g-str'), transparent: true, opacity: 0.35 })))
        A.ubah.push({ jenis: 'bidang', id: b.id, geo, titik, j, teg: !!teg }, { jenis: 'bidang', id: b.id, geo: tepi, titik: sisi, j })
        continue
      }
      const s = new THREE.Shape(b.titik.map((t) => new THREE.Vector2(P[t].x, P[t].y))), geo = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false })
      geo.translate(0, 0, -t / 2)
      A.isi.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: pilih.bidang.includes(b.id) ? warna('--seri1') : new THREE.Color(WARNA[mat[b.material]?.jenis] ?? 0xb9b9b4), roughness: 0.9, side: THREE.DoubleSide })))
      A.isi.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: warna('--g-str') })))
    }
    const u = Math.min(0.35, besar * 0.03)
    for (const t of m.titik) if (t.tumpuan) {
      const g = t.tumpuan.startsWith('jepit') ? new THREE.BoxGeometry(u * 2, u * 0.5, u * 2) : new THREE.ConeGeometry(u, u * 1.4, 4), s = ((t.sudut || 0) * Math.PI) / 180, h = t.tumpuan.startsWith('jepit') ? u * 0.25 : u * 0.7
      const q = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: warna('--seri3') }))
      q.position.set(t.x + Math.sin(s) * h, t.y - Math.cos(s) * h, 0); q.rotation.z = s
      A.isi.add(q)
    }
    if (A.pas) {
      const c = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, 0)
      A.o.target.copy(c); A.k.position.set(c.x + besar * 0.9, c.y + besar * 0.55, besar * 1.75); A.o.update(); A.pas = false
    }
  }, [m, jaring, kunciWarna, melendut, desain, pilih, tema])

  useEffect(() => {
    const A = adegan.current
    if (!A?.ubah) return
    A.gambar.kanvas.legenda = kontur?.legenda || null
    const b = batasModel(m), besar = Math.max(1, b.x1 - b.x0, b.y1 - b.y0), kU = melendut ? skalaOtomatis(sekeluarga, besar * 0.07, 'u') * tampil.skalaU : 0
    for (const g of A.ubah) {
      const pos = g.geo.attributes.position, uv = g.teg && g.geo.attributes.uv
      if (g.jenis === 'batang') {
        const { k, y, z } = g.isi, r = kU && set.batang[g.id]?.dx ? set.batang[g.id] : null, S = Array.from({ length: g.n + 1 }, (_, i) => { const t = (i / g.n) * g.L; return [g.a.x + g.e[0] * t + (r ? antara(r.s, r.dx, t) * kU : 0), g.a.y + g.e[1] * t + (r ? antara(r.s, r.dy, t) * kU : 0)] })
        for (let i = 0; i < k.length; i++) { const p = S[k[i]]; pos.setXYZ(i, p[0] - g.e[1] * y[i], p[1] + g.e[0] * y[i], z[i]) }
        const q = uv && kontur?.batang[g.id]
        if (q) {
          const nf = q.teg[0].length, T = Array.from({ length: g.n + 1 }, (_, i) => Array.from({ length: nf }, (_, c) => antara(q.s, null, (i / g.n) * g.L, (n) => q.teg[n][c][kontur.k])))
          for (let i = 0; i < k.length; i++) { const v = Math.min(1, Math.max(0, (y[i] - g.bawah) / g.H)) * (nf - 1), c = Math.min(nf - 2, Math.floor(v)), t = T[k[i]]; uv.setX(i, kontur.z(t[c] + (v - c) * (t[c + 1] - t[c]))) }
        }
      } else {
        const q = uv && kontur?.bidang[g.id]
        g.titik.forEach(([n, i, z], x) => { const u = (kU && set.titik[g.j.sel[n][i]]) || [0, 0], p = g.j.xy[n][i]; pos.setXYZ(x, p[0] + u[0] * kU, p[1] + u[1] * kU, z); if (q) uv.setX(x, kontur.z(q.teg[n][kontur.k])) })
      }
      pos.needsUpdate = true
      if (uv) uv.needsUpdate = true
      else if (!tampil.animasi && g.geo.index === null) g.geo.computeVertexNormals()
      g.geo.computeBoundingSphere()
    }
    A.gambar()
  }, [m, jaring, kunciWarna, melendut, desain, pilih, tema, set, kontur, tampil.skalaU, tampil.animasi])
  return <div className="tiga-d" ref={el}>{kontur && <svg className={'legenda-3d' + (sempit ? ' datar' : '')} width={sempit ? 230 : 112} height={sempit ? 52 : 250} role="img" aria-label={`Skala warna ${kontur.legenda.judul}`}><g transform={sempit ? 'translate(14,24)' : 'translate(0,60)'}><Legenda l={kontur.legenda} datar={sempit} /></g></svg>}<p>{matchMedia('(pointer: coarse)').matches ? 'Satu jari memutar, dua jari memperbesar dan menggeser.' : 'Seret untuk memutar, roda untuk memperbesar, klik kanan untuk menggeser.'}</p></div>
}
function buang(g) { for (const c of [...g.children]) { c.geometry.dispose(); c.material.map?.dispose(); c.material.dispose(); g.remove(c) } }
function antara(s, y, x, f = (i) => y[i]) { let i = 1; while (i < s.length - 1 && s[i] < x) i++; const d = s[i] - s[i - 1]; return d < 1e-12 ? f(i) : f(i - 1) + ((f(i) - f(i - 1)) * (x - s[i - 1])) / d }
