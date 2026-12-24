// Section Designer: menyusun penampang dari bentuk, profil baja, dan tulangan.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import * as M from './model.js'
import { PROFIL } from './profil.js'
import { ubah, useToko, pesan } from './toko.js'
import { Angka, Baris, Dialog, Pilih, unduhPNG, namaBerkas } from './komponen.jsx'
import { TabelSifat, useSifat } from './Define.jsx'
import { pakaiTerang } from './Gambar.jsx'
import Grafik, { TombolGambar } from './Grafik.jsx'
import { fmt } from './format.js'
import { tepi } from './bentuk.js'

const garis = (b) => 'M' + tepi(b).luar.map((p) => p.join(',')).join('L') + 'Z'

const WARNA = { ringan: 'var(--p-baja)', kayu: 'var(--p-kayu)', baja: 'var(--p-baja)', beton: 'var(--g-isi)', tulangan: 'var(--seri2)' }

function jalurI({ h, b, tw, tf, r = 0 }) {
  const x = b / 2, y = h / 2, t = tw / 2, q = y - tf
  const s = (a, c) => `L${a},${c}`, k = (a, c, f) => (r ? `A${r},${r} 0 0 ${f} ${a},${c}` : s(a, c))
  return `M${-x},${y}${s(x, y)}${s(x, q)}${s(t + r, q)}${k(t, q - r, 1)}${s(t, -q + r)}${k(t + r, -q, 1)}${s(x, -q)}${s(x, -y)}${s(-x, -y)}${s(-x, -q)}${s(-t - r, -q)}${k(-t, -q + r, 1)}${s(-t, q - r)}${k(-t - r, q, 1)}${s(-x, q)}Z`
}
export function Bentuk({ b, material, dipilih, k = 1, ...x }) {
  const m = material.find((q) => q.id === b.material), g = { fill: b.jenis === 'tulangan' ? 'var(--seri2)' : b.material === 'lubang' ? 'var(--g-latar)' : b.tahap === 2 ? 'var(--p-jaket)' : WARNA[m?.jenis] || 'var(--g-isi)', stroke: dipilih ? 'var(--seri1)' : 'var(--g-str)', strokeWidth: (dipilih ? 3 : 1.2) / k, ...x }
  const R = (d) => `M${d / 2},0A${d / 2},${d / 2} 0 1 1 ${-d / 2},0A${d / 2},${d / 2} 0 1 1 ${d / 2},0Z`, K = (w, h) => `M${-w / 2},${-h / 2}H${w / 2}V${h / 2}H${-w / 2}Z`
  const d = { persegi: () => K(b.b, b.h), lingkaran: () => R(b.d), tulangan: () => R(b.d), pipa: () => R(b.d) + R(b.d - 2 * b.t), kotak: () => K(b.b, b.h) + K(b.b - 2 * b.t, b.h - 2 * b.t), I: () => jalurI(b), C: () => garis(b), U: () => garis(b), poligon: () => 'M' + b.titik.map((p) => p.join(',')).join('L') + 'Z' }[b.jenis]?.()
  return <path d={d} fillRule="evenodd" transform={`translate(${b.x || 0},${b.y || 0}) rotate(${b.sudut || 0})`} {...g} />
}
export const batasBentuk = (d) => d.reduce((r, b) => {
  const t = ((b.sudut || 0) * Math.PI) / 180, c = Math.abs(Math.cos(t)), s = Math.abs(Math.sin(t))
  let [w, h, x, y] = b.d ? [b.d, b.d, b.x || 0, b.y || 0] : [b.b * c + b.h * s, b.b * s + b.h * c, b.x || 0, b.y || 0]
  if (b.jenis === 'poligon') { const X = b.titik.map((p) => p[0]), Y = b.titik.map((p) => p[1]); w = 2 * Math.max(...X.map(Math.abs)); h = 2 * Math.max(...Y.map(Math.abs)) }
  return [Math.min(r[0], x - w / 2), Math.max(r[1], x + w / 2), Math.min(r[2], y - h / 2), Math.max(r[3], y + h / 2)]
}, [1e9, -1e9, 1e9, -1e9])

export function GambarPenampang({ p, material, w, h }) {
  const d = p.jenis === 'desain' ? p.bentuk : [{ ...p, x: 0, y: 0 }]
  if (!d.length) return null
  const [x0, x1, y0, y1] = batasBentuk(d), k = Math.min((w - 70) / (x1 - x0), (h - 50) / (y1 - y0))
  if (!(k > 0) || !Number.isFinite(k)) return null
  const cx = w / 2 + 12, cy = h / 2 + 8
  return <svg viewBox={`0 0 ${w} ${h}`} className="pratinjau" role="img" aria-label={`Penampang ${p.nama}`}>
    <g transform={`translate(${cx},${cy}) scale(${k},${-k}) translate(${-(x0 + x1) / 2},${-(y0 + y1) / 2})`}>{d.map((b, i) => <Bentuk key={i} b={b} material={material} k={k} />)}</g>
    <g className="g-ukur"><text x={cx} y={cy - ((y1 - y0) / 2) * k - 6} textAnchor="middle">{fmt(x1 - x0, 0)} mm</text><text x={cx - ((x1 - x0) / 2) * k - 6} y={cy + 4} textAnchor="end">{fmt(y1 - y0, 0)}</text></g>
  </svg>
}

// ------------------------------------------------------------------ susunan siap pakai
const T = (x, y, d, material, tahap = 1) => ({ jenis: 'tulangan', x: +x.toFixed(2), y: +y.toFixed(2), d, material, tahap })
export function keliling(b, h, nx, ny, d, material, tahap = 1) {
  const r = []
  for (let i = 0; i < nx; i++) { const x = -b / 2 + (b * i) / (nx - 1); r.push(T(x, -h / 2, d, material, tahap), T(x, h / 2, d, material, tahap)) }
  for (let i = 1; i < ny - 1; i++) { const y = -h / 2 + (h * i) / (ny - 1); r.push(T(-b / 2, y, d, material, tahap), T(b / 2, y, d, material, tahap)) }
  return r
}
const N = (k, label, awal, satuan = 'mm') => ({ k, label, awal, satuan })
const KOLOM = [N('b', 'Lebar', 400), N('h', 'Tinggi', 400), N('c', 'Selimut ke pusat tulangan', 60), N('D', 'Diameter tulangan', 19), N('nx', 'Tulangan sisi mendatar', 3, 'batang'), N('ny', 'Tulangan sisi tegak', 3, 'batang')]
const SUSUN = {
  kolom: ['Kolom beton', KOLOM, (p, id) => [{ jenis: 'persegi', x: 0, y: 0, b: p.b, h: p.h, material: id.beton, tahap: 1 }, ...keliling(p.b - 2 * p.c, p.h - 2 * p.c, p.nx, p.ny, p.D, id.tulangan)]],
  jaket: ['Jacketing kolom', [N('b', 'Lebar kolom lama', 300), N('h', 'Tinggi kolom lama', 300), N('c', 'Selimut lama ke pusat tulangan', 50), N('D', 'Diameter tulangan lama', 16), N('nx', 'Tulangan lama mendatar', 3, 'batang'), N('ny', 'Tulangan lama tegak', 3, 'batang'), N('t', 'Tebal jaket', 100), N('c2', 'Selimut jaket ke pusat tulangan', 50), N('D2', 'Diameter tulangan jaket', 19), N('mx', 'Tulangan jaket mendatar', 4, 'batang'), N('my', 'Tulangan jaket tegak', 4, 'batang')],
    (p, id) => { const B = p.b + 2 * p.t, H = p.h + 2 * p.t; return [{ jenis: 'persegi', x: 0, y: 0, b: B, h: H, material: id.beton2, tahap: 2 }, { jenis: 'persegi', x: 0, y: 0, b: p.b, h: p.h, material: id.beton, tahap: 1 }, ...keliling(p.b - 2 * p.c, p.h - 2 * p.c, p.nx, p.ny, p.D, id.tulangan), ...keliling(B - 2 * p.c2, H - 2 * p.c2, p.mx, p.my, p.D2, id.tulangan, 2)] }],
  cross: ['Cross H-Beam', [], (p, id) => [0, 90].map((sudut) => ({ ...p.profil, nama: undefined, x: 0, y: 0, sudut, material: id.baja, tahap: 1 }))],
  komposit: ['Cross H-Beam dalam beton', [N('B', 'Lebar beton', 700), N('H', 'Tinggi beton', 700), N('c', 'Selimut ke pusat tulangan', 60), N('D', 'Diameter tulangan', 22), N('nx', 'Tulangan sisi mendatar', 4, 'batang'), N('ny', 'Tulangan sisi tegak', 4, 'batang')],
    (p, id) => [{ jenis: 'persegi', x: 0, y: 0, b: p.B, h: p.H, material: id.beton, tahap: 1 }, ...[0, 90].map((sudut) => ({ ...p.profil, nama: undefined, x: 0, y: 0, sudut, material: id.baja, tahap: 1 })), ...keliling(p.B - 2 * p.c, p.H - 2 * p.c, p.nx, p.ny, p.D, id.tulangan)]],
  balokT: ['Balok T', [N('be', 'Lebar efektif sayap', 1000), N('hf', 'Tebal pelat', 120), N('b', 'Lebar badan', 300), N('h', 'Tinggi total', 500), N('c', 'Selimut ke pusat tulangan', 60), N('D', 'Diameter tulangan', 19), N('na', 'Tulangan atas', 2, 'batang'), N('nb', 'Tulangan bawah', 4, 'batang')],
    (p, id) => { const s = p.b - 2 * p.c, R = (n, y) => Array.from({ length: n }, (_, i) => T(n > 1 ? -s / 2 + (s * i) / (n - 1) : 0, y, p.D, id.tulangan)); return [{ jenis: 'persegi', x: 0, y: 0, b: p.b, h: p.h, material: id.beton, tahap: 1 }, { jenis: 'persegi', x: 0, y: p.h / 2 - p.hf / 2, b: p.be, h: p.hf, material: id.beton, tahap: 1 }, ...R(p.na, p.h / 2 - p.c), ...R(p.nb, -p.h / 2 + p.c)] }],
}
const NAMA = { persegi: 'Persegi', lingkaran: 'Lingkaran', I: 'Profil H', pipa: 'Pipa', kotak: 'Kotak', poligon: 'Poligon', C: 'Kanal C', U: 'Kanal U', tulangan: 'Tulangan' }

export default function Perancang({ id, tutup }) {
  const m = useToko((s) => s.model), kunci = useToko((s) => s.terkunci), p = M.cari(m.penampang, id), svg = useRef(), wadah = useRef()
  const [pil, setPil] = useState([]), [alat, setAlat] = useState('pilih'), [tab, setTab] = useState('susun'), [seret, setSeret] = useState(null), [awal, setAwal] = useState([]), [kursor, setKursor] = useState(null)
  const [tul, setTul] = useState({ d: 19, n: 4, snap: 5, tahap: 1 }), [N0, setN] = useState({ N: 0, P0: 0 }), [uk, setUk] = useState([600, 480]), [zoom, setZoom] = useState(1)
  const pertama = (j) => m.material.find((x) => x.jenis === j)?.id
  const [mat, setMat] = useState({})
  const idm = { beton: mat.beton || pertama('beton') || m.material[0].id, beton2: mat.beton2 || mat.beton || pertama('beton') || m.material[0].id, baja: mat.baja || pertama('baja') || m.material[0].id, tulangan: mat.tulangan || pertama('tulangan') || pertama('baja') || m.material[0].id }
  const S = (f, g) => ubah((m) => f(M.cari(m.penampang, id)), g)
  const sifat = useSifat(p?.bentuk.length ? p : null, m.material), kurva = useSifat(tab === 'kurva' && p?.bentuk.length ? p : null, m.material, N0)
  useLayoutEffect(() => { const o = new ResizeObserver(([e]) => setUk([Math.max(200, e.contentRect.width), Math.max(200, e.contentRect.height)])); o.observe(wadah.current); return () => o.disconnect() }, [])
  useEffect(() => {
    const f = (e) => {
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return
      if ((e.key === 'Delete' || e.key === 'Backspace') && pil.length) { e.stopPropagation(); S((p) => { p.bentuk = p.bentuk.filter((_, i) => !pil.includes(i)) }); setPil([]) }
    }
    addEventListener('keydown', f, true)
    return () => removeEventListener('keydown', f, true)
  }, [pil])
  if (!p) return null
  const d = p.bentuk, [x0, x1, y0, y1] = d.length ? batasBentuk(d) : [-250, 250, -250, 250], [w, h] = uk
  const k = Math.min((w - 170) / (x1 - x0), (h - 110) / (y1 - y0)) * zoom, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
  const mm = (e) => { const r = svg.current.getBoundingClientRect(); return { x: (e.clientX - r.left - w / 2) / k + cx, y: -(e.clientY - r.top - h / 2) / k + cy } }
  const bulat = (v) => Math.round(v / tul.snap) * tul.snap
  const tambah = (b) => { S((p) => { p.bentuk.push(b) }); setPil([d.length]); setTab('susun') }
  const kena = (e) => { const t = e.target.closest('[data-i]'); return t ? +t.dataset.i : null }
  const turun = (e) => {
    if (kunci) return
    const q = mm(e), s = { x: bulat(q.x), y: bulat(q.y) }
    if (alat === 'tulangan') return tambah({ ...T(s.x, s.y, tul.d, idm.tulangan, tul.tahap) })
    if (alat === 'baris') {
      if (!awal.length) return setAwal([s])
      const a = awal[0]
      S((p) => { for (let i = 0; i < tul.n; i++) { const f = tul.n > 1 ? i / (tul.n - 1) : 0; p.bentuk.push(T(a.x + (s.x - a.x) * f, a.y + (s.y - a.y) * f, tul.d, idm.tulangan, tul.tahap)) } })
      return setAwal([])
    }
    if (alat === 'poligon') {
      const a = awal[0]
      if (awal.length > 2 && Math.hypot(a.x - q.x, a.y - q.y) * k < 12) { tambah({ jenis: 'poligon', x: 0, y: 0, titik: awal.map((t) => [t.x, t.y]), material: idm.beton, tahap: tul.tahap }); setAwal([]); setAlat('pilih') } else setAwal([...awal, s])
      return
    }
    svg.current.setPointerCapture(e.pointerId)
    const i = kena(e)
    if (i === null) { if (!e.shiftKey) setPil([]); return }
    const baru = e.shiftKey ? (pil.includes(i) ? pil.filter((x) => x !== i) : [...pil, i]) : pil.includes(i) ? pil : [i]
    setPil(baru)
    setSeret({ q, dx: 0, dy: 0, ids: baru })
  }
  const gerak = (e) => { const q = mm(e); setKursor({ x: bulat(q.x), y: bulat(q.y) }); if (seret) setSeret({ ...seret, dx: bulat(q.x - seret.q.x), dy: bulat(q.y - seret.q.y) }) }
  const naik = () => { if (seret && (seret.dx || seret.dy)) S((p) => { for (const i of seret.ids) { p.bentuk[i].x = (p.bentuk[i].x || 0) + seret.dx; p.bentuk[i].y = (p.bentuk[i].y || 0) + seret.dy } }); setSeret(null) }
  const satu = pil.length === 1 ? d[pil[0]] : null, B = (kk, v) => S((p) => { for (const i of pil) p.bentuk[i][kk] = v })
  const isiB = (kk, l, s = 'mm', o = {}) => <Baris key={kk} label={l} satuan={s}><Angka nilai={satu[kk] || 0} ubah={(v) => B(kk, v)} {...o} /></Baris>
  const pindahUrut = (a) => { const i = pil[0], j = i + a; if (j < 0 || j >= d.length) return; S((p) => { const [b] = p.bentuk.splice(i, 1); p.bentuk.splice(j, 0, b) }); setPil([j]) }
  const ada2 = d.some((b) => b.tahap === 2) && d.some((b) => (b.tahap || 1) === 1)
  const lihat = d.map((b, i) => (seret?.ids.includes(i) ? { ...b, x: (b.x || 0) + seret.dx, y: (b.y || 0) + seret.dy } : b))
  let g = 50; while (g * k < 12) g *= 2
  const kisi = []
  for (let x = Math.ceil((cx - w / 2 / k) / g) * g; x < cx + w / 2 / k; x += g) kisi.push(<line key={'x' + x} x1={x} x2={x} y1={cy - h / 2 / k} y2={cy + h / 2 / k} strokeWidth={(x === 0 ? 1.6 : 0.6) / k} />)
  for (let y = Math.ceil((cy - h / 2 / k) / g) * g; y < cy + h / 2 / k; y += g) kisi.push(<line key={'y' + y} y1={y} y2={y} x1={cx - w / 2 / k} x2={cx + w / 2 / k} strokeWidth={(y === 0 ? 1.6 : 0.6) / k} />)
  const simpanGambar = () => unduhPNG(pakaiTerang(svg.current.querySelector('#penampang').outerHTML), w, h, namaBerkas(p.nama))
  return <Dialog judul={`Section Designer: ${p.nama}`} tutup={tutup} lebar={1500} kelas="besar"><div className="perancang">
    <div className="p-kiri"><h3>Susunan siap pakai</h3><Susunan id={idm} m={m} pakai={(b, nama) => { S((p) => { p.bentuk = b; if (p.nama === 'Penampang rancangan') p.nama = nama }); setPil([]) }} berisi={d.length > 0} />
      <h3>Tambah bentuk</h3><div className="tiga">
        <button className="tombol" onClick={() => tambah({ jenis: 'persegi', x: 0, y: 0, b: 300, h: 300, sudut: 0, material: idm.beton, tahap: 1 })}>Persegi</button>
        <button className="tombol" onClick={() => tambah({ jenis: 'lingkaran', x: 0, y: 0, d: 400, material: idm.beton, tahap: 1 })}>Lingkaran</button>
        <button className="tombol" onClick={() => tambah({ jenis: 'pipa', x: 0, y: 0, d: 300, t: 10, material: idm.baja, tahap: 1 })}>Pipa</button>
        <button className="tombol" onClick={() => tambah({ jenis: 'kotak', x: 0, y: 0, b: 300, h: 300, t: 10, sudut: 0, material: idm.baja, tahap: 1 })}>Kotak</button>
        <button className={'tombol' + (alat === 'poligon' ? ' aktif' : '')} onClick={() => { setAlat('poligon'); setAwal([]) }}>Poligon</button></div>
      <Pilih label="Tambah profil H" nilai="" ubah={(v) => tambah({ ...PROFIL[+v], nama: undefined, x: 0, y: 0, sudut: 0, material: idm.baja, tahap: 1 })} isi={[['', '+ Profil WF / H-Beam…'], ...PROFIL.map((q, i) => [i, q.nama])]} />
      <h3>Tulangan</h3><Baris label="Diameter" satuan="mm"><Angka nilai={tul.d} min={4} maks={60} ubah={(v) => setTul({ ...tul, d: v })} /></Baris><Baris label="Jumlah per baris" satuan="batang"><Angka nilai={tul.n} min={1} maks={60} bulat ubah={(v) => setTul({ ...tul, n: v })} /></Baris>
      <Baris label="Kelipatan posisi" satuan="mm"><Angka nilai={tul.snap} min={0.5} maks={100} ubah={(v) => setTul({ ...tul, snap: v })} /></Baris>
      <Baris label="Milik"><Pilih nilai={tul.tahap} ubah={(v) => setTul({ ...tul, tahap: +v })} isi={[[1, 'Kolom lama / utama'], [2, 'Jaket (baru)']]} /></Baris>
      <div className="tiga">{[['pilih', 'Pilih dan geser'], ['tulangan', 'Klik satu-satu'], ['baris', 'Satu baris']].map(([a, n]) => <button key={a} className={'tombol' + (alat === a ? ' aktif' : '')} onClick={() => { setAlat(a); setAwal([]) }}>{n}</button>)}</div>
      <p className="redup">{{ pilih: 'Seret bentuk untuk memindahkannya. Shift untuk memilih beberapa.', tulangan: 'Klik posisi tulangan di gambar.', baris: awal.length ? 'Klik ujung akhir baris.' : 'Klik ujung awal baris tulangan.', poligon: awal.length > 2 ? 'Klik titik pertama untuk menutup poligon.' : 'Klik sudut-sudut poligon.' }[alat]}</p></div>
    <div className="p-tengah" ref={wadah}><svg ref={svg} width={w} height={h} className={'alat-' + (alat === 'pilih' ? 'pilih' : 'batang')} onPointerDown={turun} onPointerMove={gerak} onPointerUp={naik} onPointerCancel={() => setSeret(null)} role="application" aria-label="Gambar penampang">
      <g transform={`translate(${w / 2},${h / 2}) scale(${k},${-k}) translate(${-cx},${-cy})`}><g stroke="var(--g-kisi)">{kisi}</g></g>
      <g id="penampang"><g transform={`translate(${w / 2},${h / 2}) scale(${k},${-k}) translate(${-cx},${-cy})`}>{lihat.map((b, i) => <g key={i} data-i={i}><Bentuk b={b} material={m.material} dipilih={pil.includes(i)} k={k} /></g>)}
        {alat !== 'pilih' && awal.length > 0 && kursor && <polyline points={[...awal, kursor].map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke="var(--seri1)" strokeWidth={2 / k} />}</g>
        {d.length > 0 && <g fontFamily="Times New Roman,serif" fontSize="14" fill="var(--g-ukur)"><text x={w / 2} y={h / 2 - ((y1 - y0) / 2) * k - 12} textAnchor="middle">{fmt(x1 - x0, 0)} mm</text><text x={w / 2 - ((x1 - x0) / 2) * k - 8} y={h / 2} textAnchor="end">{fmt(y1 - y0, 0)} mm</text></g>}</g></svg>
      <div className="koordinat">{kursor && `x ${fmt(kursor.x, 1)}  y ${fmt(kursor.y, 1)} mm`}</div>
      <div className="p-zoom"><button className="tombol" aria-label="Perkecil" onClick={() => setZoom(Math.max(0.3, zoom / 1.25))}>−</button><button className="tombol" onClick={() => setZoom(1)}>Paskan</button><button className="tombol" aria-label="Perbesar" onClick={() => setZoom(Math.min(8, zoom * 1.25))}>+</button><button className="tombol" disabled={!d.length} onClick={simpanGambar}>Simpan gambar ini</button></div>
      {!d.length && <div className="kosong"><p>Pilih susunan siap pakai atau tambah bentuk.</p></div>}</div>
    <div className="p-kanan"><nav className="tab" role="tablist">{[['susun', 'Bentuk'], ['sifat', 'Sifat'], ['kurva', 'Kurva']].map(([a, n]) => <button key={a} role="tab" aria-selected={tab === a} onClick={() => setTab(a)}>{n}</button>)}</nav>
      <div className="p-isi">{tab === 'susun' && <>
        <Baris label="Nama"><input value={p.nama} onChange={(e) => S((p) => { p.nama = e.target.value }, 'np' + id)} /></Baris>
        {pil.length > 0 && <div className="kartu"><b>{satu ? NAMA[satu.jenis] : `${pil.length} bentuk`}</b>
          <Baris label="Material"><Pilih nilai={d[pil[0]]?.material} ubah={(v) => B('material', v)} isi={[...m.material.map((q) => [q.id, q.nama]), ...(satu?.jenis !== 'tulangan' ? [['lubang', 'Lubang']] : [])]} /></Baris>
          <Baris label="Milik"><Pilih nilai={d[pil[0]]?.tahap || 1} ubah={(v) => B('tahap', +v)} isi={[[1, 'Kolom lama / utama'], [2, 'Jaket (baru)']]} /></Baris>
          {satu && <>{isiB('x', 'Posisi x')}{isiB('y', 'Posisi y')}{!['lingkaran', 'pipa', 'tulangan'].includes(satu.jenis) && isiB('sudut', 'Putar', '°')}{{ persegi: ['b', 'h'], lingkaran: ['d'], tulangan: ['d'], pipa: ['d', 't'], kotak: ['b', 'h', 't'], I: ['h', 'b', 'tw', 'tf', 'r'], poligon: [], C: ['h', 'b', 'bibir', 't'], U: ['h', 'b', 'tw', 'tf'] }[satu.jenis].map((q) => isiB(q, { b: 'Lebar b', h: 'Tinggi h', d: 'Diameter', t: 'Tebal', tw: 'Tebal badan', tf: 'Tebal sayap', r: 'Radius sudut', bibir: 'Bibir' }[q], 'mm', { min: q === 'r' ? 0 : 0.1 }))}
            <div className="dua"><button className="tombol" onClick={() => pindahUrut(1)} disabled={pil[0] === d.length - 1}>Ke atas</button><button className="tombol" onClick={() => pindahUrut(-1)} disabled={pil[0] === 0}>Ke bawah</button></div></>}
          {!satu && <Baris label="Diameter" satuan="mm">{pil.every((i) => d[i]?.jenis === 'tulangan') ? <Angka nilai={d[pil[0]].d} min={4} ubah={(v) => B('d', v)} /> : <span />}</Baris>}
          <button className="tombol merah penuh" onClick={() => { S((p) => { p.bentuk = p.bentuk.filter((_, i) => !pil.includes(i)) }); setPil([]) }}>Hapus</button></div>}
        <h3>Daftar bentuk (atas menutup bawah)</h3><div className="daftar">{d.map((b, i) => [b, i]).filter(([b]) => b.jenis !== 'tulangan').reverse().map(([b, i]) => <button key={i} className={pil.includes(i) ? 'aktif' : ''} onClick={() => setPil([i])}>{NAMA[b.jenis]}<small>{b.d ? `Ø${b.d}` : b.jenis === 'poligon' ? '' : `${b.b}×${b.h}`}{b.tahap === 2 ? ', jaket' : ''}</small></button>)}
          {[1, 2].map((t) => { const ids = d.map((b, i) => (b.jenis === 'tulangan' && (b.tahap || 1) === t ? i : -1)).filter((i) => i >= 0); return ids.length > 0 && <button key={t} onClick={() => setPil(ids)}>Tulangan{t === 2 ? ' jaket' : ''}<small>{ids.length} batang</small></button> })}</div>
        {!d.length && <p className="redup">Belum ada bentuk.</p>}<h3>Material bawaan</h3>
        {[['beton', 'Beton (lama)'], ['beton2', 'Beton jaket'], ['baja', 'Baja'], ['tulangan', 'Tulangan']].map(([a, n]) => <Baris key={a} label={n}><Pilih nilai={idm[a]} ubah={(v) => setMat({ ...mat, [a]: v })} isi={m.material.map((q) => [q.id, q.nama])} /></Baris>)}</>}
        {tab === 'sifat' && (sifat.galat ? <p className="salah">{sifat.galat}</p> : sifat.data && <><TabelSifat s={sifat.data.sifat} /><p className="redup">A, I, EA, dan EI memakai penampang utuh tanpa tulangan (Ig). Kalau materialnya berbeda, dikonversi ke material yang luasnya terbesar di satu lapis. {fmt(sifat.data.sifat.jumlahSerat, 0)} serat.</p></>)}
        {tab === 'kurva' && <><Baris label="Gaya aksial N (tekan +)" satuan="kN"><Angka nilai={N0.N} ubah={(v) => setN({ ...N0, N: v })} /></Baris>
          {ada2 && <Baris label="Beban yang sudah dipikul kolom lama" satuan="kN" judul="Jaket baru menerima regangan sesudah beban ini bekerja"><Angka nilai={N0.P0} min={0} ubah={(v) => setN({ ...N0, P0: v })} /></Baris>}
          {kurva.galat ? <p className="salah">{kurva.galat}</p> : kurva.data?.positif ? <Kurva d={kurva.data} N={kurva.baru ? N0.N : null} /> : <p className="redup">Menghitung…</p>}</>}
      </div></div></div></Dialog>
}

function Kurva({ d, N }) {
  const P = [...d.interaksi.positif, ...d.interaksi.negatif.slice().reverse().map(([p, m, a, b]) => [p, -m, a, -b])], sim = Math.abs(d.positif.Mu - d.negatif.Mu) < 0.005 * d.positif.Mu
  return <><h3>Momen-kelengkungan</h3><div className="kotak-grafik"><Grafik w={330} h={220} x="Kelengkungan (1/m)" y="Momen (kN·m)" seri={[{ nama: 'Bawah tertarik', x: d.positif.kap, y: d.positif.M, warna: 'var(--seri1)' }, ...(sim ? [] : [{ nama: 'Atas tertarik', x: d.negatif.kap, y: d.negatif.M, warna: 'var(--seri2)', putus: true }])]}
    tanda={d.positif.leleh ? [{ x: d.positif.kap[d.positif.leleh], y: d.positif.M[d.positif.leleh], judul: 'Leleh pertama', warna: 'var(--seri3)' }] : []} />
   <TombolGambar nama={'Momen-kelengkungan'} /></div>
    <table><tbody><tr><td>Momen maksimum</td><td>{fmt(d.positif.Mu, 1)}{!sim && ` / ${fmt(d.negatif.Mu, 1)}`} <em>kN·m</em></td></tr>{d.positif.leleh && <tr><td>Momen leleh pertama</td><td>{fmt(d.positif.M[d.positif.leleh], 1)} <em>kN·m</em></td></tr>}{d.positif.daktilitas && <tr><td>Daktilitas kelengkungan</td><td>{fmt(d.positif.daktilitas, 1)}</td></tr>}</tbody></table>
    <h3>Interaksi P–M</h3><div className="kotak-grafik"><Grafik w={330} h={280} x="Momen (kN·m)" y="Gaya aksial, tekan + (kN)" seri={[{ nama: 'Nominal', x: P.map((p) => p[1]), y: P.map((p) => p[0]), warna: 'var(--seri1)', putus: true }, { nama: 'Rencana (φ)', x: P.map((p) => p[3]), y: P.map((p) => p[2]), warna: 'var(--seri2)' }]} tanda={N ? [{ x: d.positif.Mu, y: N, judul: 'Puncak momen-kelengkungan', warna: 'var(--seri3)' }] : []} />
   <TombolGambar nama={'Diagram interaksi P-M'} /></div>
    <p className="redup">{d.interaksi.beton ? 'P–M memakai blok tegangan ekuivalen SNI 2847 (εcu 0,003, φ 0,65–0,90, sengkang persegi). Beton dan baja dianggap menyatu penuh, dan tekuk kolom belum diperhitungkan.' : 'P–M baja memakai distribusi tegangan plastis dengan φ = 0,9. Tekuk belum diperhitungkan.'}{d.interaksi.beton && ' Beban awal kolom lama hanya memengaruhi kurva momen-kelengkungan.'}</p></>
}

function Susunan({ id, m, pakai, berisi }) {
  const [s, setS] = useState(''), [v, setV] = useState({}), [prof, setProf] = useState(PROFIL.findIndex((p) => p.h === 400 && p.b === 200)), t = SUSUN[s]
  const isi = t && Object.fromEntries(t[1].map((p) => [p.k, v[s + p.k] ?? p.awal]))
  return <><Pilih label="Susunan" nilai={s} ubah={setS} isi={[['', 'Pilih susunan…'], ...Object.entries(SUSUN).map(([k, [n]]) => [k, n])]} />
    {t && <div className="kartu">{(s === 'cross' || s === 'komposit') && <Baris label="Profil"><Pilih nilai={prof} ubah={(x) => setProf(+x)} isi={PROFIL.map((q, i) => [i, q.nama])} /></Baris>}
      {t[1].map((p) => <Baris key={s + p.k} label={p.label} satuan={p.satuan}><Angka nilai={isi[p.k]} min={p.satuan === 'batang' ? 2 : 1} bulat={p.satuan === 'batang'} ubah={(x) => setV({ ...v, [s + p.k]: x })} /></Baris>)}
      {berisi && <p className="redup">Isi gambar sekarang akan diganti. Ctrl+Z di kanvas utama mengembalikannya.</p>}
      <button className="tombol penuh" onClick={() => {
        if (s === 'jaket' && isi.c2 >= isi.t) return pesan('Selimut jaket harus lebih kecil daripada tebal jaket.', true)
        pakai(t[2]({ ...isi, profil: PROFIL[prof] }, id), s === 'cross' ? `Cross ${PROFIL[prof].nama}` : s === 'jaket' ? `Jacketing ${isi.b}×${isi.h} → ${isi.b + 2 * isi.t}×${isi.h + 2 * isi.t}` : `${t[0]} ${isi.b || isi.B}×${isi.h || isi.H}`)
      }}>Pakai susunan</button></div>}</>
}
