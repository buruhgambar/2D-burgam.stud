// Gambar struktur dan diagram dalam SVG. Komponen murni: dipakai kanvas, unduhan PNG, dan laporan.
import { petaTitik } from './model.js'
import { fmt } from './format.js'
import { nil, rks, sat } from './satuan.js'
import { garisSamping } from './bentuk.js'
import { sudutDari } from './pasang.js'
import { batasJaring, PADA_BATANG, rentangTegangan, teganganBatang, teganganSet } from './tegangan.js'
import { SATUAN, TEGANGAN, TINGKAT } from './hasil.js'

const D = 180 / Math.PI
const HURUF = { fontFamily: '"Times New Roman",serif', fontSize: 13 }

// Penempat label: yang lebih penting dulu, yang bertabrakan dibuang.
class Label {
  constructor() { this.d = [] }
  tambah(x, y, teks, bobot = 0, k = {}) { this.d.push({ x, y, teks, bobot, ...k }) }
  susun() {
    const kotak = [], hasil = []
    for (const l of [...this.d].sort((a, b) => b.bobot - a.bobot)) {
      const w = l.teks.length * 6.4 + 4, h = 13
      const x0 = l.jangkar === 'start' ? l.x : l.jangkar === 'end' ? l.x - w : l.x - w / 2, y0 = l.y - 11
      if (kotak.some((k) => x0 < k[2] && x0 + w > k[0] && y0 < k[3] && y0 + h > k[1])) continue
      kotak.push([x0, y0, x0 + w, y0 + h]); hasil.push(l)
    }
    return hasil.map((l, i) => <text key={i} x={l.x} y={l.y} textAnchor={l.jangkar || 'middle'} fill={l.warna || 'var(--g-teks)'} style={HURUF} stroke="var(--g-latar)" strokeWidth="3" paintOrder="stroke" fontWeight={l.tebal ? 700 : 400}>{l.teks}</text>)
  }
}

const Panah = ({ x1, y1, x2, y2, warna, t = 1.4 }) => {
  const a = Math.atan2(y2 - y1, x2 - x1), k = Math.min(8, Math.hypot(x2 - x1, y2 - y1) * 0.6)
  const p = (s) => `${x2 - k * Math.cos(a + s)},${y2 - k * Math.sin(a + s)}`
  return <g stroke={warna} fill={warna}><line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={t} /><polygon points={`${x2},${y2} ${p(0.38)} ${p(-0.38)}`} stroke="none" /></g>
}
// Panah momen; positif berlawanan jarum jam
const PanahPutar = ({ x, y, v, warna, r = 15 }) => {
  const s = v >= 0 ? 1 : -1, a0 = -0.6, a1 = a0 + s * 4.4
  const P = (a) => [x + r * Math.cos(a), y - r * Math.sin(a)]
  const [x0, y0] = P(a0), [x1, y1] = P(a1), [xb, yb] = P(a1 - s * 0.35)
  const th = Math.atan2(y1 - yb, x1 - xb), k = 8
  const u = (d) => `${x1 - k * Math.cos(th + d)},${y1 - k * Math.sin(th + d)}`
  return <g fill="none" stroke={warna} strokeWidth="1.5"><path d={`M${x0},${y0}A${r},${r} 0 1 ${s > 0 ? 0 : 1} ${x1},${y1}`} /><polygon points={`${x1},${y1} ${u(0.42)} ${u(-0.42)}`} fill={warna} stroke="none" /></g>
}

const Arsir = ({ y, w = 13 }) => <g strokeWidth="1"><line x1={-w} y1={y} x2={w} y2={y} strokeWidth="1.4" />{[-2, -1, 0, 1, 2].map((i) => <line key={i} x1={i * 5 + 3} y1={y} x2={i * 5 - 2} y2={y + 6} />)}</g>
export function Tumpuan({ t, x, y }) {
  const g = t.pegas || {}
  const pegas = (r) => <g transform={`rotate(${r})`}><polyline points="0,0 0,5 -5,8 5,13 -5,18 5,23 0,26 0,30" fill="none" /><line x1="-8" y1="30" x2="8" y2="30" /></g>
  const sudut = -(t.sudut || 0)
  return <g transform={`translate(${x},${y})`} stroke="var(--g-str)" fill="var(--g-latar)" strokeWidth="1.4">
    <g transform={`rotate(${sudut})`}>
      {t.tumpuan === 'sendi' && <><polygon points="0,0 -9,15 9,15" /><Arsir y={15} /></>}
      {t.tumpuan === 'rol' && <><polygon points="0,0 -8,12 8,12" /><circle cx="-4.5" cy="15.5" r="3.2" /><circle cx="4.5" cy="15.5" r="3.2" /><Arsir y={19} /></>}
      {t.tumpuan === 'jepit' && <Arsir y={0} w={14} />}
      {t.tumpuan === 'jepitGeser' && <><line x1="-12" y1="0" x2="12" y2="0" /><circle cx="-5" cy="4" r="3.2" /><circle cx="5" cy="4" r="3.2" /><Arsir y={8} /></>}
    </g>
    {!!g.ky && pegas(-(g.arahY ?? 0))}{!!g.kx && pegas(-(g.arahX ?? -90))}{!!g.k && pegas(-(g.sudut || 0))}
    {!!g.kr && <path d="M0,0 m0,-3 a3,3 0 1 1 -3,3 a7,7 0 1 0 7,-7 a11,11 0 0 1 11,11" fill="none" />}
  </g>
}

export function warnaKontur(t, dua) {
  // dua arah (tarik merah, tekan biru, nol netral) atau satu arah
  const P = dua ? [[33, 82, 156], [122, 168, 214], [236, 236, 230], [232, 150, 130], [170, 36, 40]] : [[240, 243, 235], [160, 208, 190], [64, 156, 176], [36, 92, 150], [30, 38, 92]]
  const z = Math.min(0.9999, Math.max(0, t)) * 4, i = Math.floor(z), f = z - i
  return `rgb(${P[i].map((a, k) => Math.round(a + (P[i + 1][k] - a) * f)).join(',')})`
}

// bentuk semula, digambar tipis di belakang elemen yang melendut
const BAYANG = { fill: 'none', stroke: 'var(--g-kedua)', strokeWidth: 1, strokeOpacity: 0.45 }

const jaringAwal = (p, nx, ny, cst) => {
  // garis bantu pembagian elemen sebelum analisis
  const g = []
  const di = p.length === 4 ? (u, v) => [0, 1].map((k) => (1 - u) * (1 - v) * p[0][k] + u * (1 - v) * p[1][k] + u * v * p[2][k] + (1 - u) * v * p[3][k]) : (u, v) => [0, 1].map((k) => p[0][k] + u * (p[1][k] - p[0][k]) + v * (p[2][k] - p[0][k]))
  if (p.length === 4) {
    for (let i = 1; i < nx; i++) g.push([di(i / nx, 0), di(i / nx, 1)])
    for (let j = 1; j < ny; j++) g.push([di(0, j / ny), di(1, j / ny)])
    if (cst) for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) g.push([di(i / nx, j / ny), di((i + 1) / nx, (j + 1) / ny)])
  } else {
    const n = Math.max(nx, ny)
    for (let i = 1; i < n; i++) { const r = i / n; g.push([di(r, 0), di(r, 1 - r)], [di(0, r), di(1 - r, r)], [di(r, 0), di(0, r)]) }
  }
  return g
}

export const warnaRasio = (d) => (d.rasio === null ? 'var(--g-kedua)' : d.rasio > 1.0005 ? 'var(--r-gagal)' : d.rasio > 0.9 ? 'var(--r-ketat)' : d.rasio > 0.5 ? 'var(--r-baik)' : 'var(--r-longgar)')

// Nilai terbesar dihitung sekali per kumpulan hasil; saat animasi fungsi ini dipanggil di setiap bingkai.
const terbesarSimpan = new WeakMap()
export function skalaOtomatis(sets, ukuran, q) {
  let c = terbesarSimpan.get(sets)
  if (!c) terbesarSimpan.set(sets, (c = {}))
  if (c[q] === undefined) {
    let a = 0
    for (const s of sets) {
      if (q === 'u') {
        for (const b of Object.values(s.batang)) if (b.dx) for (let i = 0; i < b.dx.length; i++) a = Math.max(a, Math.abs(b.dx[i]), Math.abs(b.dy[i]))
        for (const t of Object.values(s.titik)) a = Math.max(a, Math.abs(t[0]), Math.abs(t[1]))
      } else for (const b of Object.values(s.batang)) for (const k of [q, q + 'maks', q + 'min']) if (b[k]) for (const v of b[k]) a = Math.max(a, Math.abs(v))
    }
    c[q] = a
  }
  return c[q] > 1e-12 ? ukuran / c[q] : 0
}

// Skala warna tegangan: tegak di layar lebar, mendatar di layar sempit supaya tidak menutupi struktur.
export const Legenda = ({ l, datar }) => datar
  ? <g style={{ ...HURUF, fontSize: 12 }} fill="var(--g-teks)" stroke="var(--g-latar)" strokeWidth="3" paintOrder="stroke"><text y="-7" fontWeight="700">{l.judul}</text>{[...l.warna].reverse().map((w, i) => <rect key={i} x={i * 8} width="8.5" height="8" fill={w} stroke="none" />)}{[4, 2, 0].map((n, i) => <text key={n} x={i * 96} y="20" textAnchor={['start', 'middle', 'end'][i]}>{l.nilai[n]}</text>)}</g>
  : <g style={HURUF} fill="var(--g-teks)"><text y="-15" fontWeight="700">{l.judul}</text>{l.warna.map((w, i) => <rect key={i} y={i * 7} width="14" height="7.5" fill={w} />)}{l.nilai.map((n, i) => <text key={i} x="20" y={i * 42 + 4}>{n}</text>)}</g>

export default function Gambar({ m, v, set = null, sekeluarga = null, tampil, kasus, pilih, jaring, sifat = null, fase = 1, desain = null }) {
  const P = petaTitik(m), X = (x) => v.ox + x * v.s, Y = (y) => v.oy - y * v.s
  const S = Object.fromEntries(m.titik.map((t) => [t.id, [X(t.x), Y(t.y)]]))
  const label = new Label(), pilB = new Set(pilih?.batang), pilT = new Set(pilih?.titik), pilD = new Set(pilih?.bidang)
  const geo = m.batang.map((b) => {
    const [a, c] = [P[b.i], P[b.j]], L = Math.hypot(c.x - a.x, c.y - a.y)
    return { b, a, c, L, e: [(c.x - a.x) / L, (c.y - a.y) / L] }
  })
  const batas = m.titik.reduce((r, t) => [Math.min(r[0], t.x), Math.max(r[1], t.x), Math.min(r[2], t.y), Math.max(r[3], t.y)], [1e9, -1e9, 1e9, -1e9])
  const ukuran = Math.max(1, batas[1] - batas[0], batas[3] - batas[2]) * v.s
  const semua = sekeluarga || (set ? [set] : [])
  const kU = set && tampil.lendutan && set.jenis !== 'selubung' ? skalaOtomatis(semua, ukuran * 0.07, 'u') * tampil.skalaU * fase : 0
  const kT = tampil.bidang, k = TEGANGAN.findIndex((b) => b[0] === kT)
  const tegB = kT && k < 6 ? teganganSet(m, jaring, set) : null, adaKontur = !!tegB && Object.keys(tegB).length > 0
  const tegF = PADA_BATANG.has(kT) ? teganganBatang(m, sifat, set) : null, adaTegF = !!tegF && Object.keys(tegF).length > 0
  // letak titik setelah berpindah; elemen, tumpuan, beban, dan diagram semuanya mengikuti letak ini
  const pindahT = (id) => { const u = kU && set.titik[id]; return u ? [u[0] * kU, -u[1] * kU] : [0, 0] }
  const SP = kU ? Object.fromEntries(m.titik.map((t) => { const [a, b] = pindahT(t.id); return [t.id, [S[t.id][0] + a, S[t.id][1] + b]] })) : S
  // titik pada sumbu batang yang sudah melendut, sejauh s dari ujung i
  const sumbuB = ({ b, a, e }) => {
    const r = kU && set.batang[b.id]
    if (!r?.dx) return (s) => [X(a.x + e[0] * s), Y(a.y + e[1] * s)]
    let i = 1
    return (s) => {
      if (s < r.s[i - 1]) i = 1
      while (i < r.s.length - 1 && r.s[i] < s) i++
      const d = r.s[i] - r.s[i - 1], f = d > 1e-12 ? Math.min(1, Math.max(0, (s - r.s[i - 1]) / d)) : 1
      return [X(a.x + e[0] * s) + (r.dx[i - 1] + f * (r.dx[i] - r.dx[i - 1])) * kU, Y(a.y + e[1] * s) - (r.dy[i - 1] + f * (r.dy[i] - r.dy[i - 1])) * kU]
    }
  }
  const letakS = (g) => { const r = kU && set.batang[g.b.id]; return r?.dx ? r.s : [0, g.L] }

  // ---- bidang
  let legenda = null
  const bidang = [], kontur = []
  if (adaKontur || adaTegF) {
    const [i, a] = rentangTegangan(m, jaring, semua, k, sifat)
    const dua = a > 0 && i < 0, puncak = Math.max(a, -i), lo = dua ? -puncak : i, hi = dua ? puncak : a, ember = {}
    if (adaKontur) for (const [id, b] of Object.entries(tegB)) b.teg.forEach((t, n) => {
      const j = jaring[id]
      const p = j.xy[n].map(([x, y], q) => { const u = set.titik[j.sel[n][q]] || [0, 0]; return `${(X(x) + u[0] * kU).toFixed(1)},${(Y(y) - u[1] * kU).toFixed(1)}` })
      const z = (t[k] * fase - lo) / (hi - lo || 1)
      // saat animasi, elemen sewarna digabung menjadi satu bentuk supaya gerakannya tetap mulus
      if (tampil.animasi) { (ember[Math.round(Math.min(1, Math.max(0, z)) * 30)] ??= []).push(`M${p.join('L')}Z`); return }
      const w = warnaKontur(z, dua)
      bidang.push(<polygon key={id + n} points={p.join(' ')} fill={w} stroke={w} strokeWidth="0.6"><title>{`${id}: ${TEGANGAN[k][1]} = ${nil(t[k], 'MPa', 2)} ${sat('MPa')}`}</title></polygon>)
    })
    for (const [n, d] of Object.entries(ember)) { const w = warnaKontur(n / 30, dua); bidang.push(<path key={'e' + n} d={d.join('')} fill={w} stroke={w} strokeWidth="0.6" />) }
    if (adaTegF) for (const g of geo) {
      const q = tegF[g.b.id]
      if (!q) continue
      // tinggi batang digambar menurut skala, tetapi paling sedikit 12 piksel supaya warnanya terbaca
      const P = sumbuB(g), n = q.teg[0].length, h = Math.max(1, 12 / ((q.atas - q.bawah) * v.s)), kota = {}
      const y = Array.from({ length: n + 1 }, (_, i) => (q.bawah + ((q.atas - q.bawah) * i) / n) * h * v.s)
      const T = ([x, z], i) => `${(x - g.e[1] * y[i]).toFixed(1)},${(z - g.e[0] * y[i]).toFixed(1)}`
      let besar = 0, L0 = P(q.s[0])
      for (let i = 0; i < q.s.length - 1; i++) {
        const L1 = P(q.s[i + 1])
        for (let c = 0; c < n; c++) {
          const x = ((q.teg[i][c][k] + q.teg[i + 1][c][k]) / 2) * fase
          if (Math.abs(x) > Math.abs(besar)) besar = x
          ;(kota[Math.round(Math.min(1, Math.max(0, (x - lo) / (hi - lo || 1))) * 30)] ??= []).push(`M${T(L0, c)}L${T(L1, c)}L${T(L1, c + 1)}L${T(L0, c + 1)}Z`)
        }
        L0 = L1
      }
      kontur.push(<g key={g.b.id}><title>{`${g.b.id}: ${TEGANGAN[k][1]} terbesar ${nil(besar, 'MPa', 2)} ${sat('MPa')}`}</title>{Object.entries(kota).map(([z, d]) => { const w = warnaKontur(z / 30, dua); return <path key={z} d={d.join('')} fill={w} stroke={w} strokeWidth="0.6" /> })}</g>)
    }
    legenda = { judul: `${TEGANGAN[k][1]} (${sat('MPa')})`, warna: Array.from({ length: 24 }, (_, n) => warnaKontur(1 - n / 23, dua)), nilai: [0, 0.25, 0.5, 0.75, 1].map((f) => hi - f * (hi - lo)) }
  }
  for (const d of m.bidang) {
    const p = d.titik.map((t) => S[t]).filter(Boolean)
    const gerak = kU && jaring?.[d.id]
    if (!adaKontur && gerak) {
      const D = gerak.xy.map((q, n) => 'M' + q.map(([x, y], t) => { const u = set.titik[gerak.sel[n][t]] || [0, 0]; return `${(X(x) + u[0] * kU).toFixed(1)},${(Y(y) - u[1] * kU).toFixed(1)}` }).join('L') + 'Z').join('')
      bidang.push(<path key={d.id} d={D} fill="var(--g-isi)" fillOpacity="0.55" stroke="var(--g-kedua)" strokeWidth="0.6" />)
    } else if (!adaKontur) bidang.push(<g key={d.id} stroke="var(--g-kedua)" strokeWidth="0.6"><polygon points={p.join(' ')} fill="var(--g-isi)" fillOpacity="0.55" />
      {jaringAwal(p, d.nx, d.ny, d.elemen === 'CST').map((g, i) => <line key={i} x1={g[0][0]} y1={g[0][1]} x2={g[1][0]} y2={g[1][1]} />)}</g>)
    const gaya = { fill: 'none', stroke: pilD.has(d.id) ? 'var(--seri1)' : 'var(--g-str)', strokeWidth: pilD.has(d.id) ? 3.5 : 1.4 }
    if (gerak) {
      bidang.push(<polygon key={d.id + 'a'} points={p.join(' ')} {...BAYANG} />, <path key={d.id + 'g'} {...gaya} d={batasJaring(gerak).map((q) => 'M' + q.map(([t, x, y]) => { const u = set.titik[t] || [0, 0]; return `${(X(x) + u[0] * kU).toFixed(1)},${(Y(y) - u[1] * kU).toFixed(1)}` }).join('L')).join('')} />)
    } else bidang.push(<polygon key={d.id + 'g'} points={p.join(' ')} {...gaya} />)
    d.tumpuTepi?.forEach((ya, i) => {
      if (!ya || !p[i]) return
      const a = p[i], b = p[(i + 1) % p.length], n = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 14))
      const cx = p.reduce((s, q) => s + q[0], 0) / p.length, cy = p.reduce((s, q) => s + q[1], 0) / p.length
      let nx = -(b[1] - a[1]), ny = b[0] - a[0]
      const h = Math.hypot(nx, ny), arah = (cx - a[0]) * nx + (cy - a[1]) * ny > 0 ? -1 : 1
      nx = (nx / h) * arah; ny = (ny / h) * arah
      bidang.push(<g key={d.id + 't' + i} stroke="var(--g-str)"><line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} strokeWidth="3" />
        {Array.from({ length: n + 1 }, (_, q) => { const x = a[0] + ((b[0] - a[0]) * q) / n, y = a[1] + ((b[1] - a[1]) * q) / n; return <line key={q} x1={x} y1={y} x2={x + nx * 7 - ny * 4} y2={y + ny * 7 + nx * 4} /> })}</g>)
    })
    if (tampil.noBatang) label.tambah(p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length, d.id, 5)
  }

  if (tampil.desain && desain) for (const d of m.bidang) {
    const h = desain.bidang?.[d.id], p = d.titik.map((t) => S[t]).filter(Boolean)
    if (!h || p.length < 3) continue
    bidang.push(<polygon key={d.id + 'r'} points={p.join(' ')} fill={warnaRasio(h)} fillOpacity="0.35" />)
    label.tambah(p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length, h.rasio === null ? '?' : fmt(h.rasio, 2), 700, { tebal: h.status === 'gagal' })
  }

  // ---- diagram gaya dalam
  const diagram = [], q = tampil.diagram
  if (set && q) {
    const kD = skalaOtomatis(semua, ukuran * 0.11, q) * tampil.skalaD
    const terbesar = kD ? (ukuran * 0.11 * tampil.skalaD) / kD : 1
    const balik = q === 'N' ? -1 : 1                          // tampilan N: tekan positif
    const sisi = q === 'M' ? -1 : 1                           // momen digambar di sisi tarik
    for (const g of geo) {
      const { b, e, L } = g, r = set.batang[b.id]
      if (!r) continue
      const P = sumbuB(g), n = [-e[1] * sisi, e[0] * sisi]
      const T = (s, val) => { const [x, y] = P(s); return [x + n[0] * val * kD, y - n[1] * val * kD] }
      const deret = set.jenis === 'selubung' ? [[r[q + 'maks'], 'var(--seri2)'], [r[q + 'min'], 'var(--seri1)']] : r[q] ? [[r[q], null]] : []
      deret.forEach(([nilai, warna], w) => {
        const d = nilai.map((x) => x * balik * fase), alas = letakS(g).map((s) => T(s, 0)).reverse()
        const tanda = [[1, warna || 'var(--seri1)'], [-1, warna || 'var(--seri2)']]
        for (const [t, wr] of tanda) {
          const p = []
          d.forEach((x, i) => {
            if (i && d[i - 1] * x < 0) { const f = d[i - 1] / (d[i - 1] - x); p.push(T(r.s[i - 1] + f * (r.s[i] - r.s[i - 1]), 0)) }
            p.push(T(r.s[i], x * t > 0 ? x : 0))
          })
          if (d.some((x) => x * t > 1e-9 * terbesar)) diagram.push(<path key={b.id + w + t} d={`M${T(0, 0)}L${p.join('L')}L${T(L, 0)}L${alas.join('L')}Z`} fill={wr} fillOpacity={warna ? 0.1 : 0.22} stroke={wr} strokeWidth="1.2" strokeLinejoin="round" />)
        }
        if (tampil.nilai) {
          const cal = [[r.s[0], d[0]], [r.s.at(-1), d.at(-1)]]
          if (q === 'M' && r.puncak && !w) cal.push([r.puncak.Mmaks[0], r.puncak.Mmaks[1] * fase], [r.puncak.Mmin[0], r.puncak.Mmin[1] * fase])
          else { const i = d.indexOf(Math.max(...d)), j = d.indexOf(Math.min(...d)); cal.push([r.s[i], d[i]], [r.s[j], d[j]]) }
          for (const [s, x] of cal) if (Math.abs(x) > 0.004 * terbesar) {
            const [px, py] = T(s, x), g = x >= 0 ? 1 : -1
            label.tambah(px + n[0] * g * 14, py - n[1] * g * 9 + 4, nil(x, SATUAN[q], 1), 100 + Math.abs(x) / terbesar, { warna: warna || (x >= 0 ? 'var(--seri1)' : 'var(--seri2)') })
          }
        }
      })
    }
  }

  // ---- tanda leleh dan nilai lendutan; garis batangnya sendiri digambar melendut di bawah
  const lendut = []
  if (kU) {
    let besar = { u: 0 }
    for (const g of geo) {
      const { b } = g, r = set.batang[b.id]
      if (!r?.dx) continue
      const P = sumbuB(g), p = r.s.map((s, i) => { const [x, y] = P(s), u = Math.hypot(r.dx[i], r.dy[i]); if (u > besar.u) besar = { u, x, y }; return [x, y] })
      if (r.leleh) for (let i = 0; i < r.leleh.length - 1; i += 2) if (Math.max(r.leleh[i], r.leleh[i + 1]) > 1)
        lendut.push(<line key={b.id + 'l' + i} x1={p[i][0]} y1={p[i][1]} x2={p[i + 1][0]} y2={p[i + 1][1]} stroke="var(--gembok)" strokeWidth="6" strokeOpacity="0.8"><title>{`${b.id}: regangan ${fmt(Math.max(r.leleh[i], r.leleh[i + 1]), 1)} × regangan leleh`}</title></line>)
    }
    if (tampil.nilai && !q && besar.u && set.jenis !== 'ragam') label.tambah(besar.x, besar.y + 18, `δ = ${nil(besar.u * 1000, 'mm', 2)} ${sat('mm')}`, 500, { warna: 'var(--seri2)' })
  }

  // ---- ekstrusi tampak samping
  const eks = []
  if (tampil.ekstrusi) for (const gb of geo) {
    const { b, e } = gb, P = sumbuB(gb), S = letakS(gb)
    const p = m.penampang.find((q) => q.id === b.penampang), g = p && garisSamping(p, b.putar)
    if (!g) continue
    const T = (y) => S.map((s) => { const [x, z] = P(s); return `${(x - (e[1] * y * v.s) / 1000).toFixed(1)},${(z - (e[0] * y * v.s) / 1000).toFixed(1)}` })
    eks.push(<g key={b.id} stroke="var(--g-str)" strokeWidth="1"><polygon points={[...T(g.luar[0]), ...T(g.luar[1]).reverse()].join(' ')} fill={adaTegF ? 'none' : 'var(--g-isi)'} fillOpacity="0.75" />
      {g.dalam.map((y, i) => <polyline key={i} points={T(y).join(' ')} fill="none" strokeWidth="0.8" strokeDasharray={g.putus ? '5 3' : null} />)}</g>)
  }

  // ---- batang
  const rasio = (id) => { const d = tampil.desain && desain?.batang[id]; return d && (d.ikut ? desain.batang[d.ikut] : d) }
  const batang = geo.map((g) => {
    const { b, a, c, L, e } = g, P = sumbuB(g), [x1, y1, x2, y2] = [...P(0), ...P(L)], p = pilB.has(b.id), d = rasio(b.id)
    if (d && !desain.batang[b.id].ikut) label.tambah((x1 + x2) / 2 - e[1] * 14, (y1 + y2) / 2 - e[0] * 11 + 3, d.rasio === null ? '?' : fmt(d.rasio, 2), 700, { tebal: d.status === 'gagal' })
    const teks = [tampil.noBatang && b.id, tampil.label && (m.penampang.find((q) => q.id === b.penampang)?.nama || ''), tampil.panjang && `${nil(L, 'm', 2)} ${sat('m')}`].filter(Boolean).join('  ')
    if (teks) label.tambah((x1 + x2) / 2 - e[1] * 12, (y1 + y2) / 2 - e[0] * 9 + 2, teks, 5)
    const bulatan = (s) => <circle cx={P(s / v.s)[0]} cy={P(s / v.s)[1]} r="3.6" fill="var(--g-latar)" stroke="var(--g-str)" strokeWidth="1.3" />
    const garis = { stroke: d ? warnaRasio(d) : p ? 'var(--seri1)' : 'var(--g-str)', strokeWidth: d ? (p ? 9 : 6) : p ? 4.5 : adaTegF ? 1 : set && !kU ? 1.8 : 2.4, strokeLinecap: 'round' }
    return <g key={b.id}>{kU ? <><line x1={X(a.x)} y1={Y(a.y)} x2={X(c.x)} y2={Y(c.y)} {...BAYANG} /><polyline points={letakS(g).map((s) => P(s).map((q) => q.toFixed(1)).join(',')).join(' ')} fill="none" strokeLinejoin="round" {...garis} /></> : <line x1={x1} y1={y1} x2={x2} y2={y2} {...garis} />}
      {d?.sambungan && ['i', 'j'].map((u) => { const q = d.sambungan[`${b.id}:${u}`], s = u === 'i' ? 13 : L * v.s - 13; return q && <rect key={u} x={x1 + e[0] * s - 6} y={y1 - e[1] * s - 6} width="12" height="12" fill={warnaRasio(q)} stroke="var(--g-str)"><title>{`Sambungan ${b.id} di ${q.titik}: ${q.rasio === null ? 'belum didukung' : 'rasio ' + fmt(q.rasio, 2)}`}</title></rect> })}
      {b.lepasI && bulatan(8)}{b.lepasJ && bulatan(L * v.s - 8)}</g>
  })

  // ---- sendi plastis
  const sendi = []
  const keadaan = set?.sendi && set.infoSendi?.length > 0
  if (keadaan) set.infoSendi.forEach((h, i) => {
    const g = geo.find((x) => x.b.id === h.batang)
    if (!g) return
    const [rot, t] = set.sendi[i], s = Math.min(Math.max(h.x * v.s, 7), g.L * v.s - 7) / v.s, r = set.batang[h.batang]
    let j = r.s.findIndex((x) => x >= h.x - 1e-6)
    if (j < 0) j = r.s.length - 1
    const x = X(g.a.x + g.e[0] * s) + r.dx[j] * kU, y = Y(g.a.y + g.e[1] * s) - r.dy[j] * kU
    sendi.push(<circle key={i} cx={x} cy={y} r={t ? 6 : 4} fill={TINGKAT[t][1]} stroke="var(--g-str)" strokeWidth="1.2"><title>{`Sendi ${h.batang}: ${TINGKAT[t][0]}, θp = ${fmt(rot * 1000, 2)} mrad, Mp = ${nil(h.Mp, 'kN·m', 1)} ${sat('kN·m')}`}</title></circle>)
  })
  else if (!set) for (const { b, a, e, L } of geo) (b.sendi || []).forEach((h, i) => {
    const s = Math.min(Math.max(h.pos * L * v.s, 11), L * v.s - 11)
    sendi.push(<rect key={b.id + i} x={X(a.x) + e[0] * s - 4} y={Y(a.y) - e[1] * s - 4} width="8" height="8" transform={`rotate(45 ${X(a.x) + e[0] * s} ${Y(a.y) - e[1] * s})`} fill="var(--seri3)" stroke="var(--g-latar)" />)
  })

  // ---- beban
  const gerombol = {}
  for (const b of m.batang) if (b.lengkung) (gerombol[b.lengkung] ??= []).push(b.id)
  const beban = []
  if (tampil.beban && kasus) {
    const S = SP
    const w = 'var(--g-beban)'
    const qm = Math.max(1e-9, ...m.bebanBatang.filter((b) => b.kasus === kasus && (b.tipe === 'merata' || b.tipe === 'trapesium')).flatMap((b) => (b.tipe === 'trapesium' ? [Math.abs(b.q)] : [Math.abs(b.q1), Math.abs(b.q2 ?? b.q1)])), ...m.bebanBidang.filter((b) => b.kasus === kasus).map((b) => Math.hypot(b.qx || 0, b.qy || 0)))
    const tumpuk = {}
    const garis = (kunci, A, B, d, q1, q2, teks, ujung, puncak) => {
      // beban terbagi dari A ke B (piksel), arah satuan d (layar), besar bertanda
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]), n = Math.max(2, Math.round(L / 26))
      const ex = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], isiB = (tumpuk[kunci] ??= []), di = (p) => p[0] * ex[0] + p[1] * ex[1]
      // ditumpuk ke atas hanya bila bertindih dengan beban lain di batang yang sama
      const naik = Math.max(0, ...isiB.filter((q) => q[0] < di(B) - 1 && q[1] > di(A) + 1).map((q) => q[2] + 34))
      isiB.push([di(A), di(B), naik])
      const sejajar = Math.abs(ex[0] * d[0] + ex[1] * d[1]) > 0.95
      const tanda = puncak ? puncak.q : q1 || q2, geser = sejajar ? [ex[1] * (10 + naik), -ex[0] * (10 + naik)] : [-d[0] * Math.sign(tanda) * naik, -d[1] * Math.sign(tanda) * naik]
      const isi = []
      const atas = []
      const besarDi = (t) => (puncak ? puncak.q * Math.min(1, puncak.n > 1e-9 ? t / puncak.n : 1, puncak.t > 1e-9 ? (1 - t) / puncak.t : 1) : q1 + (q2 - q1) * t)
      for (let i = 0; i <= n; i++) {
        const t = i / n, k = besarDi(t), h = (30 * k) / qm
        const x = A[0] + (B[0] - A[0]) * t + geser[0], y = A[1] + (B[1] - A[1]) * t + geser[1]
        if (sejajar) { if (i < n && Math.abs(k) > 1e-9) isi.push(<Panah key={i} x1={x + (k * ex[0] * d[0] + k * ex[1] * d[1] > 0 ? 0 : ex[0] * 18)} y1={y + (k * ex[0] * d[0] + k * ex[1] * d[1] > 0 ? 0 : ex[1] * 18)} x2={x + (k * ex[0] * d[0] + k * ex[1] * d[1] > 0 ? ex[0] * 18 : 0)} y2={y + (k * ex[0] * d[0] + k * ex[1] * d[1] > 0 ? ex[1] * 18 : 0)} warna={w} t={1} />); continue }
        atas.push([x - d[0] * h, y - d[1] * h])
        if (Math.abs(h) > 4) isi.push(<Panah key={i} x1={x - d[0] * h} y1={y - d[1] * h} x2={x} y2={y} warna={w} t={1} />)
      }
      const c = atas.length ? atas[Math.floor(atas.length / 2)] : [(A[0] + B[0]) / 2 + geser[0] * 1.6, (A[1] + B[1]) / 2 + geser[1] * 1.6]
      if (puncak && atas.length) {                          // garis atas tepat patah di awal dan akhir bagian rata
        atas.length = 0
        for (const [t, k] of [[0, besarDi(0)], [puncak.n, puncak.q], [1 - puncak.t, puncak.q], [1, besarDi(1)]]) atas.push([A[0] + (B[0] - A[0]) * t + geser[0] - (d[0] * 30 * k) / qm, A[1] + (B[1] - A[1]) * t + geser[1] - (d[1] * 30 * k) / qm])
        c[0] = (atas[1][0] + atas[2][0]) / 2; c[1] = (atas[1][1] + atas[2][1]) / 2
      }
      if (atas.length) isi.push(<polygon key="f" points={[...atas, [B[0] + geser[0], B[1] + geser[1]], [A[0] + geser[0], A[1] + geser[1]]].join(' ')} fill={w} fillOpacity="0.1" />, <polyline key="a" points={atas.join(' ')} fill="none" stroke={w} strokeWidth="1.2" />)
      const s = Math.sign(tanda) || 1
      if (teks === false) { /* label cukup sekali pada batang lengkung */ }
      else if (ujung && !teks) [[0, q1], [1, q2]].forEach(([t, q]) => { const p = atas.length ? atas[t ? atas.length - 1 : 0] : t ? B : A; label.tambah(p[0] - d[0] * s * 16, p[1] - d[1] * s * 8 + (d[1] * s < 0 ? 8 : 0), rks(Math.abs(q), 'kN/m'), 50, { warna: w }) })
      else label.tambah(c[0] - (sejajar ? 0 : d[0] * s * 16), c[1] - (sejajar ? 0 : d[1] * s * 8) + (d[1] * s < 0 ? 8 : 0), teks, 50, { warna: w })
      beban.push(<g key={kunci + beban.length}>{isi}</g>)
    }
    // satu beban = satu panah; d = arah gaya di layar
    const panahTitik = (id, x, y, d, P) => {
      beban.push(<Panah key={id} x1={x - d[0] * 50} y1={y - d[1] * 50} x2={x - d[0] * 3} y2={y - d[1] * 3} warna={w} t={1.8} />)
      const a = sudutDari(d[0], -d[1]), miring = Math.abs(a / 90 - Math.round(a / 90)) > 1e-6
      label.tambah(x - d[0] * 58, y - d[1] * 58 + (d[1] < -0.3 ? 11 : Math.abs(d[1]) <= 0.3 ? 4 : 0), rks(P, 'kN') + (miring ? ` (${fmt(Math.abs(a), Number.isInteger(Math.round(a * 1e6) / 1e6) ? 0 : 1)}°)` : ''), 60, { warna: w, jangkar: d[0] > 0.7 ? 'end' : d[0] < -0.7 ? 'start' : 'middle' })
    }
    for (const f of m.bebanTitik) if (f.kasus === kasus && S[f.titik]) {
      const [x, y] = S[f.titik]
      const P = Math.hypot(f.fx || 0, f.fy || 0)
      if (P > 1e-9) panahTitik(f.id, x, y, [f.fx / P, -f.fy / P], P)
      if (f.mz) { beban.push(<PanahPutar key={f.id + 'm'} x={x} y={y} v={f.mz} warna={w} />); label.tambah(x + 20, y - 16, rks(Math.abs(f.mz), 'kN·m'), 60, { warna: w, jangkar: 'start' }) }
    }
    for (const f of m.bebanBatang) {
      const g = f.kasus === kasus && geo.find((x) => x.b.id === f.batang)
      if (!g) continue
      const d = { X: [1, 0], Y: [0, -1], YP: [0, -1], x: [g.e[0], -g.e[1]], y: [-g.e[1], -g.e[0]], S: [Math.sin(((f.sudut || 0) * Math.PI) / 180), Math.cos(((f.sudut || 0) * Math.PI) / 180)] }[f.arah || 'Y']
      const Pg = sumbuB(g), T = (r) => Pg(r * g.L)
      if (f.tipe === 'merata') {
        const q2 = f.q2 ?? f.q1
        garis(f.batang, T(f.a ?? 0), T(f.b ?? 1), d, f.q1, q2, g.b.lengkung && gerombol[g.b.lengkung][Math.floor(gerombol[g.b.lengkung].length / 2)] !== g.b.id && q2 === f.q1 ? false : q2 === f.q1 ? rks(Math.abs(f.q1), 'kN/m') : null, [f.q1, q2])
      } else if (f.tipe === 'trapesium') {
        const p = f.b - f.a || 1
        garis(f.batang, T(f.a), T(f.b), d, 0, 0, rks(Math.abs(f.q), 'kN/m'), null, { q: f.q, n: (f.c - f.a) / p, t: (f.b - f.d) / p })
      } else if (f.tipe === 'titik') {
        const [x, y] = T(f.a), s = Math.sign(f.p)
        panahTitik(f.id, x, y, [d[0] * s, d[1] * s], Math.abs(f.p))
      } else if (f.tipe === 'momen') {
        const [x, y] = T(f.a)
        beban.push(<PanahPutar key={f.id} x={x} y={y} v={f.p} warna={w} />); label.tambah(x + 20, y - 16, rks(Math.abs(f.p), 'kN·m'), 60, { warna: w, jangkar: 'start' })
      } else { const [x, y] = T(0.5); label.tambah(x, y - 8, `ΔT atas ${fmt(f.atas, 0)} °C, bawah ${fmt(f.bawah, 0)} °C`, 40, { warna: w }) }
    }
    for (const f of m.bebanBidang) {
      const b = f.kasus === kasus && m.bidang.find((x) => x.id === f.bidang)
      if (!b) continue
      const A = S[b.titik[f.tepi]], B = S[b.titik[(f.tepi + 1) % b.titik.length]], k = Math.hypot(f.qx || 0, f.qy || 0)
      if (k && A && B) garis(f.bidang + f.tepi, A, B, [(f.qx || 0) / k, -(f.qy || 0) / k], k, k, rks(k, 'kN/m'))
    }
  }

  // ---- reaksi
  const reaksi = []
  if (set && tampil.reaksi) for (const [id, r] of Object.entries(set.reaksi)) {
    if (!S[id]) continue
    const [x, y] = SP[id], w = 'var(--seri3)', B = Math.max(1e-6, ...Object.values(set.reaksi).flatMap((z) => [Math.abs(z[0]), Math.abs(z[1])]))
    if (Math.abs(r[1]) > 1e-3 * B) { const s = Math.sign(r[1]); reaksi.push(<Panah key={id + 'y'} x1={x} y1={y + 26 + (s > 0 ? 40 : 0)} x2={x} y2={y + 26 + (s > 0 ? 0 : 40)} warna={w} t={1.8} />); label.tambah(x, y + 82, `${nil(Math.abs(r[1]), 'kN', 1)} ${sat('kN')}`, 90, { warna: w }) }
    if (Math.abs(r[0]) > 1e-3 * B) { const s = Math.sign(r[0]); reaksi.push(<Panah key={id + 'x'} x1={x - 18 - (s > 0 ? 40 : 0)} y1={y} x2={x - 18 - (s > 0 ? 0 : 40)} y2={y} warna={w} t={1.8} />); label.tambah(x - 62, y + 4, `${nil(Math.abs(r[0]), 'kN', 1)} ${sat('kN')}`, 89, { warna: w, jangkar: 'end' }) }
    if (Math.abs(r[2]) > 1e-6 && m.titik.find((t) => t.id === id)?.tumpuan.startsWith('jepit')) { reaksi.push(<PanahPutar key={id + 'm'} x={x} y={y} v={r[2]} warna={w} r={20} />); label.tambah(x + 24, y + 18, `${nil(Math.abs(r[2]), 'kN·m', 1)} ${sat('kN·m')}`, 88, { warna: w, jangkar: 'start' }) }
  }

  for (const t of m.titik) for (const [k, q] of [['kx', 'kN/m'], ['ky', 'kN/m'], ['k', 'kN/m'], ['kr', 'kN·m/rad']]) if (t.pegas?.[k] && !set) {
    const a = ((k === 'kx' ? t.pegas.arahX ?? -90 : k === 'k' ? t.pegas.sudut || 0 : 0) * Math.PI) / 180
    label.tambah(S[t.id][0] + Math.sin(a) * 26 + 12, S[t.id][1] + Math.cos(a) * 22 + (k === 'kr' ? 34 : 0), `k = ${rks(t.pegas[k], q)}`, 20, { warna: 'var(--seri3)', jangkar: 'start' })
  }

  // ---- sumbu lokal, dimensi, dan keterangan
  const sumbu = tampil.sumbu ? geo.map(({ b, a, L, e }) => { const x = X(a.x + e[0] * L / 2), y = Y(a.y + e[1] * L / 2); return <g key={b.id}><Panah x1={x} y1={y} x2={x + e[0] * 30} y2={y - e[1] * 30} warna="var(--seri2)" t={1.6} /><Panah x1={x} y1={y} x2={x - e[1] * 30} y2={y - e[0] * 30} warna="var(--seri3)" t={1.6} /><g style={HURUF} fontSize="11"><text x={x + e[0] * 38} y={y - e[1] * 38 + 4} fill="var(--seri2)" textAnchor="middle">x</text><text x={x - e[1] * 38} y={y - e[0] * 38 + 4} fill="var(--seri3)" textAnchor="middle">y</text></g></g> }) : null
  const pilA = new Set(pilih?.anotasi)
  const anotasi = (m.anotasi || []).map((n) => {
    const w = pilA.has(n.id) ? 'var(--seri1)' : 'var(--g-ukur)', x = X(n.x), y = Y(n.y)
    const isi = (tx, ty, jangkar) => (n.teks || '').split('\n').map((t, i) => <text key={i} x={tx} y={ty + i * 16} textAnchor={jangkar} fill={pilA.has(n.id) ? w : 'var(--g-teks)'} style={{ ...HURUF, fontSize: n.ukuran || 14 }}>{t}</text>)
    if (n.jenis === 'dimensi') {
      const dx = n.x2 - n.x, dy = n.y2 - n.y, L = Math.hypot(dx, dy) || 1, o = [-dy / L * n.jarak, dx / L * n.jarak], [ax, ay, bx, by] = [X(n.x + o[0]), Y(n.y + o[1]), X(n.x2 + o[0]), Y(n.y2 + o[1])], t = [(bx - ax) / (L * v.s), (by - ay) / (L * v.s)]
      let r = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI
      if (r > 90.01 || r <= -89.99) r += 180
      const tik = (px, py) => <line x1={px - (t[0] - t[1]) * 5} y1={py - (t[1] + t[0]) * 5} x2={px + (t[0] - t[1]) * 5} y2={py + (t[1] + t[0]) * 5} strokeWidth="1.6" />
      return <g key={n.id} data-anotasi={n.id} stroke={w} strokeWidth="1"><line x1={X(n.x)} y1={Y(n.y)} x2={ax} y2={ay} strokeWidth="0.7" /><line x1={X(n.x2)} y1={Y(n.y2)} x2={bx} y2={by} strokeWidth="0.7" /><line x1={ax} y1={ay} x2={bx} y2={by} />{tik(ax, ay)}{tik(bx, by)}<text transform={`translate(${(ax + bx) / 2},${(ay + by) / 2}) rotate(${r})`} y="-5" textAnchor="middle" fill={pilA.has(n.id) ? w : 'var(--g-teks)'} stroke="none" style={HURUF}>{n.teks || nil(L, 'm', 2) + ' ' + sat('m')}</text></g>
    }
    if (n.jenis === 'panah') { const kiri = X(n.x2) < x; return <g key={n.id} data-anotasi={n.id}><Panah x1={X(n.x2)} y1={Y(n.y2)} x2={x} y2={y} warna={w} t={1.2} />{isi(X(n.x2) + (kiri ? -5 : 5), Y(n.y2) + 4, kiri ? 'end' : 'start')}</g> }
    const b = (n.teks || '').split('\n'), lebar = Math.max(...b.map((t) => t.length)) * (n.ukuran || 14) * 0.52 + 14
    return <g key={n.id} data-anotasi={n.id}><rect x={x - (n.jenis === 'catatan' ? 0 : 3)} y={y - 16} width={lebar} height={b.length * 16 + 8} fill={n.jenis === 'catatan' ? 'var(--p-catatan)' : 'transparent'} stroke={n.jenis === 'catatan' || pilA.has(n.id) ? w : 'none'} strokeDasharray={n.jenis === 'catatan' ? null : '3 2'} />{isi(x + 6, y, 'start')}</g>
  })

  // titik bantu di dalam batang lengkung digambar kecil supaya lengkungannya terbaca
  const bantu = {}
  for (const b of m.batang) for (const t of [b.i, b.j]) bantu[t] = bantu[t] === undefined ? b.lengkung || '' : bantu[t] === b.lengkung ? 'dua' + b.lengkung : ''
  const titik = m.titik.map((t) => {
    const [x, y] = SP[t.id], p = pilT.has(t.id)
    if (!p && bantu[t.id]?.startsWith('dua') && !t.tumpuan && !t.massa) return <circle key={t.id} cx={x} cy={y} r="1.3" fill="var(--g-str)" />
    if (tampil.noTitik) label.tambah(x + 8, y - 8, t.id, 6, { jangkar: 'start', tebal: true })
    return <g key={t.id}>{t.massa ? <circle cx={x} cy={y} r="8" fill="var(--g-str)" fillOpacity="0.35" /> : null}<rect x={x - (p ? 5 : 2.5)} y={y - (p ? 5 : 2.5)} width={p ? 10 : 5} height={p ? 10 : 5} fill={p ? 'var(--seri1)' : 'var(--g-str)'} /></g>
  })
  return <g>
    {bidang}{eks}{m.titik.filter((t) => t.tumpuan || ['kx', 'ky', 'kr', 'k'].some((k) => t.pegas?.[k])).map((t) => <Tumpuan key={t.id} t={t} x={SP[t.id][0]} y={SP[t.id][1]} />)}
    {kontur}{diagram}{batang}{lendut}{titik}{sendi}{beban}{reaksi}{sumbu}{anotasi}{label.susun()}
    {tampil.desain && desain && <g transform={`translate(14,${v.tinggi - 92})`} style={HURUF} fill="var(--g-teks)">{[['> 1,00 tidak aman', 1.1], ['0,90 – 1,00', 0.95], ['0,50 – 0,90', 0.7], ['< 0,50', 0.2], ['belum didukung', null]].map(([n, q], i) => <g key={n} transform={`translate(0,${i * 18})`}><line x2="20" stroke={warnaRasio({ rasio: q })} strokeWidth="6" /><text x="27" y="4">{n}</text></g>)}</g>}
    {legenda && <g transform={v.lebar < 520 || v.tinggi < 300 ? 'translate(14,24)' : `translate(${v.lebar - 112},60)`}><Legenda l={{ ...legenda, nilai: legenda.nilai.map((n) => nil(n, 'MPa', 2)) }} datar={v.lebar < 520 || v.tinggi < 300} /></g>}
    {keadaan && !tampil.desain && <g transform={`translate(14,${v.tinggi - 92})`} style={HURUF} fill="var(--g-teks)">{TINGKAT.map(([n, w], i) => <g key={n} transform={`translate(0,${i * 18})`}><circle cx="6" cy="0" r="5" fill={w} stroke="var(--g-str)" /><text x="17" y="4">{n}</text></g>)}</g>}
  </g>
}

// Warna terang untuk berkas gambar dan laporan (selalu berlatar putih).
export const TERANG = { '--g-latar': '#fff', '--g-str': '#111', '--g-teks': '#111', '--g-kedua': '#8a8a8a', '--g-isi': '#d9d9d9', '--g-beban': '#b45309', '--g-kisi': '#ddd', '--g-ukur': '#444', '--seri1': '#1f5fa8', '--seri2': '#c0392b', '--seri3': '#2e7d4f', '--gembok': '#f0b429', '--muka': '#fff', '--r-gagal': '#c0392b', '--r-ketat': '#d98200', '--r-baik': '#2e7d4f', '--r-longgar': '#1f5fa8', '--p-catatan': '#fff6cf', '--p-baja': '#9db4cf', '--p-jaket': '#efefef', '--p-kayu': '#d9b382' }
export const pakaiTerang = (svg) => svg.replace(/var\((--[\w-]+)\)/g, (a, k) => TERANG[k] || a)
export { D as DERAJAT }
