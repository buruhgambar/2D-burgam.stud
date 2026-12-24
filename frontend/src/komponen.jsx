import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { baca, tulis } from './format.js'
import { dari, ke, sat } from './satuan.js'

const Satuan = createContext('')

// Kotak angka: koma atau titik diterima; nilai dikirim saat Enter atau pindah fokus.
export function Angka({ nilai, ubah, min, maks, bulat, kosong, disabled, lebar, label, autoFocus }) {
  const [teks, setTeks] = useState(null), s = useContext(Satuan)
  const salah = teks !== null && !sah(teks)
  function sah(t) {
    const v = dari(baca(t), s)
    if (v === null) return !!kosong
    return !Number.isNaN(v) && (min === undefined || v >= min) && (maks === undefined || v <= maks) && (!bulat || Number.isInteger(v))
  }
  const kirim = () => {
    if (teks !== null && sah(teks) && teks !== tulis(ke(nilai, s))) ubah(dari(baca(teks), s))
    setTeks(null)
  }
  return <input className={'angka' + (salah ? ' salah' : '')} style={lebar ? { width: lebar } : null} inputMode="decimal" disabled={disabled} aria-label={label} aria-invalid={salah} autoFocus={autoFocus}
    value={teks ?? tulis(ke(nilai, s))} onFocus={(e) => e.target.select()} onChange={(e) => setTeks(e.target.value)} onBlur={kirim}
    onKeyDown={(e) => { if (e.key === 'Enter') { kirim(); e.target.select() } if (e.key === 'Escape') { setTeks(null); e.stopPropagation() } }} />
}
export const Baris = ({ label, satuan, children, judul }) => <Satuan.Provider value={satuan || ''}><label className="baris" title={judul}><span>{label}</span>{children}<em>{satuan && sat(satuan)}</em></label></Satuan.Provider>
export const Pilih = ({ nilai, ubah, isi, disabled, label, className }) => <select value={nilai ?? ''} disabled={disabled} aria-label={label} className={className} onChange={(e) => ubah(e.target.value)}>
  {isi.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
export const Centang = ({ nilai, ubah, children, disabled }) => <label className="centang"><input type="checkbox" checked={!!nilai} disabled={disabled} onChange={(e) => ubah(e.target.checked)} /> {children}</label>

export function Dialog({ judul, tutup, children, lebar = 720, kaki, kelas = '' }) {
  const r = useRef()
  useEffect(() => { const d = r.current; d.showModal(); return () => d.close() }, [])
  return <dialog ref={r} className={'dialog ' + kelas} style={{ width: `min(${lebar}px, 96vw)` }} onCancel={(e) => { e.preventDefault(); tutup() }} aria-label={judul}>
    <header><h2>{judul}</h2><button className="tutup" onClick={tutup} aria-label="Tutup">✕</button></header>
    <div className="isi">{children}</div>
    {kaki && <footer>{kaki}</footer>}
  </dialog>
}

export function Menu({ label, children }) {
  const r = useRef()
  useEffect(() => {
    const f = (e) => { if (r.current?.open && !r.current.contains(e.target)) r.current.open = false }
    addEventListener('pointerdown', f)
    return () => removeEventListener('pointerdown', f)
  }, [])
  return <details className="menu" ref={r} onToggle={() => { const k = r.current.firstChild.getBoundingClientRect(); r.current.style.setProperty('--menu-y', `${Math.round(k.bottom + 4)}px`) }} onKeyDown={(e) => { if (e.key === 'Escape') r.current.open = false }}><summary className="tombol">{label} ▾</summary><div onClick={() => { r.current.open = false }}>{children}</div></details>
}

const G = {
  pilih: <path d="M6 3l12 9-5 1 3 6-2.5 1.2-3-6L7 18z" />,
  pindah: <path d="M12 4v16M4 12h16M12 4l-2.5 2.5M12 4l2.5 2.5M12 20l-2.5-2.5M12 20l2.5-2.5M4 12l2.5-2.5M4 12l2.5 2.5M20 12l-2.5-2.5M20 12l-2.5 2.5" />, semua: <><path d="M4 4h16v16H4z" strokeDasharray="3 2.5" /><path d="M8 8h8v8H8z" /></>,
  jepitGeser: <><path d="M12 3v10M5 13h14" /><circle cx="9" cy="16" r="2" /><circle cx="15" cy="16" r="2" /><path d="M5 20h14" /></>, pegasPutar: <path d="M12 12a2 2 0 112 2 4 4 0 01-4-4 6 6 0 016-6M7 20h10M12 14v6" />,
  bebanMerata: <path d="M4 5h16M4 5v9M9.3 5v9M14.7 5v9M20 5v9M2.5 12L4 14.5 5.5 12M7.8 12l1.5 2.5L10.8 12M13.2 12l1.5 2.5 1.5-2.5M18.5 12l1.5 2.5 1.5-2.5M3 19h18" />,
  bebanTrapesium: <path d="M3 14L8 5h8l5 9M8 5v9M12 5v9M16 5v9M6.700 12L8 14l1.300-2M10.700 12l1.300 2 1.300-2M14.700 12l1.300 2 1.300-2M3 19h18" />,
  bebanLinear: <path d="M4 14L20 4v10M9.3 11v3M14.7 7.5v6.5M8 12.5l1.300 1.500 1.300-1.500M13.2 12l1.5 2 1.5-2M18.5 12l1.5 2 1.5-2M3 19h18" />,
  bebanSuhu: <><path d="M10 14V5a2 2 0 014 0v9a4 4 0 11-4 0z" /><path d="M12 9v8" /></>,
  teks: <path d="M5 6V4h14v2M12 4v16M9 20h6" />, dimensi: <path d="M4 6v12M20 6v12M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3" />, panah: <path d="M4 19l8-11h8M4 19l1.5-5M4 19l4.5-2.5" />, catatan: <path d="M5 4h14v10l-5 6H5zM14 20v-6h5M8 8h8M8 11h5" />,
  geser: <path d="M12 3v18M3 12h18M12 3l-3 3m3-3l3 3M12 21l-3-3m3 3l3-3M3 12l3-3m-3 3l3 3M21 12l-3-3m3 3l-3 3" />,
  urung: <path d="M8 5L4 9l4 4M4 9h10a5 5 0 010 10h-4" />, ulang: <path d="M16 5l4 4-4 4M20 9H10a5 5 0 000 10h4" />,
  hapus: <path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" />,
  batang: <><path d="M5 18L19 6" /><circle cx="5" cy="18" r="2" fill="currentColor" /><circle cx="19" cy="6" r="2" fill="currentColor" /></>,
  parabola: <><path d="M4 19C7 3 17 3 20 19" /><circle cx="4" cy="19" r="2" fill="currentColor" /><circle cx="20" cy="19" r="2" fill="currentColor" /></>, busur: <><path d="M4 17a8 8 0 0116 0" /><circle cx="4" cy="17" r="2" fill="currentColor" /><circle cx="20" cy="17" r="2" fill="currentColor" /></>, spline: <><path d="M4 17c5-14 8 8 16-10" /><circle cx="4" cy="17" r="2" fill="currentColor" /><circle cx="20" cy="7" r="2" fill="currentColor" /></>,
  unduh: <><path d="M4 16V6h4l1.5-2h5L16 6h4v10" /><path d="M12 9v10M8.5 15.5L12 19l3.5-3.5" /></>,
  segitiga: <><path d="M12 4L21 19H3z" /><path d="M7.500 11.500h9M7.500 11.500L12 19l4.500-7.500" strokeWidth="1" /></>,
  bidang: <><path d="M4 5h16v14H4z" /><path d="M4 12h16M12 5v14" strokeWidth="1" /></>,
  jepit: <path d="M12 3v12M4 15h16M7 15l-3 4M12 15l-3 4M17 15l-3 4" />,
  sendi: <path d="M12 4l-6 11h12zM4 15h16M8 15l-3 4M13 15l-3 4M18 15l-3 4" />,
  rol: <><path d="M12 4l-6 9h12z" /><circle cx="9" cy="16" r="2" /><circle cx="15" cy="16" r="2" /><path d="M4 20h16" /></>,
  pegas: <path d="M12 2v3l-5 2 10 3-10 3 10 3-5 2v2M7 21h10" />,
  sendiDalam: <><path d="M3 12h6M15 12h6" /><circle cx="12" cy="12" r="3" /></>,
  sendiPlastis: <><path d="M3 12h5M16 12h5" /><path d="M12 8l4 4-4 4-4-4z" fill="currentColor" /></>,
  bebanTitik: <path d="M12 3v15M7 13l5 6 5-6" />, bebanMomen: <path d="M17 6a8 8 0 10 2 8M17 2v5h-5" />,
  bebanBatang: <path d="M4 5h16M4 5v9M9.3 5v9M14.7 5v9M20 5v9M2.5 12L4 14.5 5.5 12M7.8 12l1.5 2.5L10.8 12M13.2 12l1.5 2.5 1.5-2.5M18.5 12l1.5 2.5 1.5-2.5M3 19h18" />,
  bebanTepi: <><path d="M10 4h10v16H10z" /><path d="M2 7h6M2 12h6M2 17h6M6 5l2 2-2 2M6 10l2 2-2 2M6 15l2 2-2 2" /></>,
  gandakan: <path d="M9 9h11v11H9zM5 15H4V4h11v1" />,
  paskan: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  gembok: <><path d="M6 11h12v9H6z" fill="currentColor" /><path d="M8 11V8a4 4 0 018 0v3" /></>,
  gembokBuka: <><path d="M6 11h12v9H6z" /><path d="M8 11V8a4 4 0 017.5-2" /></>,
  jalan: <path d="M7 4l13 8-13 8z" fill="currentColor" />,
}
export const Ikon = ({ n, u = 20 }) => <svg className="ikon" width={u} height={u} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{G[n]}</svg>

export function unduh(nama, isi, tipe = 'application/json') {
  const a = document.createElement('a')
  a.href = isi instanceof Blob ? URL.createObjectURL(isi) : URL.createObjectURL(new Blob([isi], { type: tipe }))
  a.download = nama
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
export const namaBerkas = (n) => (n || 'model').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'model'
export function unduhKanvas(k, nama) {
  const c = document.createElement('canvas'), x = c.getContext('2d')
  c.width = k.width; c.height = k.height
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(k, 0, 0)
  const l = k.legenda, s = k.width / (k.clientWidth || k.width)
  if (l) {                                                    // keterangan warna tegangan ikut di gambar
    x.save(); x.scale(s, s); x.translate(k.width / s - 112, 60); x.fillStyle = '#111'
    x.font = 'bold 13px "Times New Roman",serif'; x.fillText(l.judul, 0, -15); x.font = '13px "Times New Roman",serif'
    l.nilai.forEach((n, i) => x.fillText(n, 20, i * 42 + 4)); l.warna.forEach((w, i) => { x.fillStyle = w; x.fillRect(0, i * 7, 14, 7.5) }); x.restore()
  }
  c.toBlob((b) => unduh(nama + '.png', b))
}
export function unduhPNG(svg, w, h, nama) {
  // selalu berlatar putih, 2,5 kali ukuran layar
  const s = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#fff"/>${svg}</svg>`
  const im = new Image()
  im.onload = () => {
    const c = document.createElement('canvas')
    c.width = w * 2.5; c.height = h * 2.5
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height)
    c.toBlob((b) => unduh(nama + '.png', b))
  }
  im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s)
}
