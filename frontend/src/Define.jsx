import { useEffect, useMemo, useState } from 'react'
import * as M from './model.js'
import { KANAL, PROFIL } from './profil.js'
import { TEMPLATE } from './template.js'
import { namaUnik } from './validasi.js'
import { atur, minta, muatModel, ubah, useToko, pesan } from './toko.js'
import { Angka, Baris, Centang, Dialog, Pilih } from './komponen.jsx'
import { fmt } from './format.js'
import { nil, sat } from './satuan.js'
import Perancang, { GambarPenampang } from './Perancang.jsx'

const tutup = () => atur({ dialog: null })

const BAHAN = { kayu: { nama: 'Kayu E15', jenis: 'kayu', mutu: 'E15', E: 15000, gamma: 7, alfa: 5e-6, nu: 0.3 }, ringan: { nama: 'Baja ringan G550', jenis: 'ringan', E: 200000, gamma: 78.5, alfa: 1.2e-5, nu: 0.3, fy: 550, fu: 550, b: 0 } }
const RINGAN = [[550, 550, 'G550'], [450, 480, 'G450'], [300, 340, 'G300'], [245, 400, 'SSC400']]
export function DialogMaterial() {
  const m = useToko((s) => s.model), [id, setId] = useState(m.material[0]?.id), x = M.cari(m.material, id) || m.material[0]
  const S = (k, v) => ubah((m) => { M.cari(m.material, x.id)[k] = v })
  const A = (k, l, s, o = {}) => <Baris label={l} satuan={s}><Angka nilai={x[k]} ubah={(v) => S(k, v)} {...o} /></Baris>
  const tambah = (jenis) => { const n = ubah((m) => { const d = M.modelBaru().material.find((q) => q.jenis === jenis) || BAHAN[jenis]; const id = M.idBaru(m.material, 'M'); m.material.push({ ...d, id, nama: namaUnik(m.material, d.nama) }); return id }); if (n) setId(n) }
  const dipakai = (id) => m.penampang.some((p) => p.material === id || p.bentuk?.some((b) => b.material === id)) || m.bidang.some((b) => b.material === id)
  return <Dialog judul="Material" tutup={tutup} lebar={760}><div className="belah"><div className="daftar">{m.material.map((q) => <button key={q.id} className={q.id === x?.id ? 'aktif' : ''} onClick={() => setId(q.id)}>{q.nama}<small>{q.jenis}</small></button>)}
    <div className="tiga"><button className="tombol" onClick={() => tambah('baja')}>+ Baja</button><button className="tombol" onClick={() => tambah('beton')}>+ Beton</button><button className="tombol" onClick={() => tambah('tulangan')}>+ Tulangan</button><button className="tombol" onClick={() => tambah('kayu')}>+ Kayu</button><button className="tombol" onClick={() => tambah('ringan')}>+ Baja ringan</button></div></div>
    {x && <div><Baris label="Nama"><input value={x.nama} onChange={(e) => ubah((m) => { M.cari(m.material, x.id).nama = e.target.value }, 'nm' + x.id)} /></Baris>
      {x.jenis === 'kayu' && <><Baris label="Mutu SNI 7973"><Pilih nilai={x.mutu} ubah={(v) => ubah((m) => { Object.assign(M.cari(m.material, x.id), { mutu: v, E: +v.slice(1) * 1000 }) })} isi={Array.from({ length: 21 }, (_, i) => [`E${25 - i}`, `E${25 - i}`])} /></Baris><p className="redup">Nilai desain acuan (Fb, Ft, Fc, Fv, Emin) diambil dari Tabel 4.2.1 sesuai mutunya.</p></>}
      {x.jenis === 'ringan' && <Baris label="Isi cepat"><Pilih nilai="" ubah={(v) => { const [fy, fu, n] = RINGAN[v]; ubah((m) => { Object.assign(M.cari(m.material, x.id), { fy, fu, nama: `Baja ringan ${n}` }) }) }} isi={[['', 'Pilih mutu…'], ...RINGAN.map((r, i) => [i, r[2]])]} /></Baris>}
      {A('E', 'Modulus elastisitas E', 'MPa', { min: 1 })}{A('nu', 'Angka Poisson', '', { min: 0, maks: 0.49 })}{A('gamma', 'Berat volume', 'kN/m³', { min: 0 })}{A('alfa', 'Muai panas', '1/°C', { min: 0 })}
      {x.jenis === 'beton' ? <><h3>Beton (Concrete01, tarik diabaikan)</h3>{A('fc', "Kuat tekan f'c", 'MPa', { min: 1 })}{A('e0', 'Regangan puncak', '', { min: 0.0005, maks: 0.05 })}{A('fcu', 'Tegangan sisa', 'MPa', { min: 0 })}{A('ecu', 'Regangan batas', '', { min: 0.001, maks: 0.2 })}
        <button className="tombol" onClick={() => S('E', Math.round(4700 * Math.sqrt(x.fc)))}>E = 4700√f'c</button><Mander x={x} /></>
        : x.jenis === 'kayu' ? null : <><h3>Leleh (bilinear)</h3>{A('fy', 'Tegangan leleh fy', 'MPa', { min: 1 })}{x.jenis !== 'tulangan' && A('fu', 'Kuat tarik fu', 'MPa', { min: 1, kosong: true })}{A('b', 'Rasio pengerasan', '× E', { min: 0, maks: 0.2 })}</>}
      <button className="tombol merah" disabled={dipakai(x.id) || m.material.length < 2} title={dipakai(x.id) ? 'Material masih dipakai' : ''} onClick={() => { ubah((m) => { m.material = m.material.filter((q) => q.id !== x.id) }); setId(null) }}>Hapus material</button></div>}
  </div></Dialog>
}
function Mander({ x }) {
  const [d, setD] = useState({ fyh: 420, bc: 300, hc: 300, s: 100, d: 10, nx: 2, ny: 2, ke: 0.75 }), [h, setH] = useState(null)
  const N = [['fyh', 'fy sengkang', 'MPa'], ['bc', 'Lebar inti', 'mm'], ['hc', 'Tinggi inti', 'mm'], ['s', 'Jarak sengkang', 'mm'], ['d', 'Diameter sengkang', 'mm'], ['nx', 'Jumlah kaki arah X', ''], ['ny', 'Jumlah kaki arah Y', ''], ['ke', 'Koefisien efektif ke', '']]
  return <details><summary>Beton terkekang (Mander)</summary>{N.map(([k, l, s]) => <Baris key={k} label={l} satuan={s}><Angka nilai={d[k]} min={0.01} ubah={(v) => { setD({ ...d, [k]: v }); setH(null) }} /></Baris>)}
    <button className="tombol" onClick={() => minta('mander', { fc: x.fc, ...d }).then(setH).catch((e) => pesan(e.message, true))}>Hitung</button>
    {h && <><p>f'cc = {fmt(h.fcc, 1)} MPa, εcc = {fmt(h.ecc, 4)}, εcu = {fmt(h.ecu, 4)}, tekanan kekang {fmt(h.fl, 2)} MPa</p>
      <button className="tombol" onClick={() => ubah((m) => { m.material.push({ ...x, id: M.idBaru(m.material, 'M'), nama: x.nama + ' terkekang', fc: +h.fcc.toFixed(2), e0: +h.ecc.toFixed(5), ecu: +h.ecu.toFixed(5), fcu: +h.fcu.toFixed(2) }) })}>Simpan sebagai material baru</button></>}</details>
}

const JENIS = { I: ['Profil I/H', [['h', 'Tinggi h'], ['b', 'Lebar sayap b'], ['tw', 'Tebal badan tw'], ['tf', 'Tebal sayap tf'], ['r', 'Radius sudut r']]], persegi: ['Persegi', [['b', 'Lebar b'], ['h', 'Tinggi h']]], lingkaran: ['Lingkaran', [['d', 'Diameter']]], pipa: ['Pipa', [['d', 'Diameter luar'], ['t', 'Tebal']]], kotak: ['Kotak', [['b', 'Lebar b'], ['h', 'Tinggi h'], ['t', 'Tebal']]], U: ['Kanal U', [['h', 'Tinggi h'], ['b', 'Lebar sayap b'], ['tw', 'Tebal badan tw'], ['tf', 'Tebal sayap tf']]], C: ['Kanal C berbibir', [['h', 'Tinggi h'], ['b', 'Lebar sayap b'], ['bibir', 'Bibir'], ['t', 'Tebal t']]], umum: ['Umum (A dan I)', [['A', 'Luas A', 'mm²'], ['I', 'Inersia I', 'mm⁴'], ['Z', 'Modulus plastis Z', 'mm³'], ['h', 'Tinggi h']]], desain: ['Section Designer', []] }
const AWAL = { persegi: { nama: 'Persegi 300×400', b: 300, h: 400 }, lingkaran: { nama: 'Lingkaran 400', d: 400 }, pipa: { nama: 'Pipa 200×8', d: 200, t: 8 }, kotak: { nama: 'Kotak 200×200×8', b: 200, h: 200, t: 8 }, U: { nama: 'UNP 200×75×8,5×11,5', h: 200, b: 75, tw: 8.5, tf: 11.5 }, C: { nama: 'C 150×50×20×2,3', h: 150, b: 50, bibir: 20, t: 2.3 }, umum: { nama: 'Penampang umum', A: 10000, I: 1e8, Z: 0, h: 300 }, I: { nama: 'I 400×200×8×13', h: 400, b: 200, tw: 8, tf: 13, r: 0 }, desain: { nama: 'Penampang rancangan', bentuk: [] } }

export function useSifat(p, material, kurva = null) {
  const [h, setH] = useState({}), kunci = JSON.stringify([p, material, kurva])
  useEffect(() => {
    if (!p) return
    let batal = false
    const t = setTimeout(() => minta('penampang', { penampang: p, material, kurva }).then((d) => !batal && setH({ data: d, kunci }), (e) => !batal && setH({ galat: e.message, kunci })), 200)
    return () => { batal = true; clearTimeout(t) }
  }, [kunci])
  return { ...h, baru: h.kunci === kunci }
}
export function TabelSifat({ s, material }) {
  const w = sat('kN') === 'kN' ? null : 1
  const E = [['Luas A', s.A, 'mm²', 0], ['Inersia Ix', s.I / 1e4, 'cm⁴', 0], ['Inersia Iy', s.Iy / 1e4, 'cm⁴', 0], ['Modulus elastis atas', s.Satas / 1e3, 'cm³', 1], ['Modulus elastis bawah', s.Sbawah / 1e3, 'cm³', 1], ['Modulus plastis Zx', s.Z / 1e3, 'cm³', 1], ['Momen plastis Mp', s.Mp, 'kN·m', 1], ['Radius girasi rx', s.rgirasi, 'mm', 1], ['EA', s.EA, 'kN', 0], ['EI (dengan faktor)', s.EI, 'kN·m²', 0], ['Berat', s.berat, 'kN/m', 3], ['Luas tulangan', s.As, 'mm²', 0], ['Rasio tulangan', s.rho, '%', 2]]
  return <table><tbody>{E.filter((e) => e[1]).map(([a, v, u, d]) => <tr key={a}><td>{a}</td><td>{w && /^kN(·m|\/m)?$/.test(u) ? nil(v, u, d) : fmt(v, d)} <em>{w && /^kN(·m|\/m)?$/.test(u) ? sat(u) : u}</em></td></tr>)}</tbody></table>
}

export function DialogPenampang({ awal }) {
  const m = useToko((s) => s.model), [id, setId] = useState(awal || m.penampang[0]?.id), [cari, setCari] = useState(''), [ranc, setRanc] = useState(null)
  const x = M.cari(m.penampang, id) || m.penampang[0]
  const S = (k, v) => ubah((m) => { M.cari(m.penampang, x.id)[k] = v })
  const sifat = useSifat(x && !(x.jenis === 'desain' && !x.bentuk.length) ? x : null, m.material)
  const tambah = (d) => { const n = ubah((m) => { if (d.jenis === 'C' && !m.material.some((q) => q.jenis === 'ringan')) m.material.push({ ...BAHAN.ringan, id: M.idBaru(m.material, 'M') }); const id = M.idBaru(m.penampang, 'P'); m.penampang.push({ ...structuredClone(d), nama: namaUnik(m.penampang, d.nama), id, material: d.material || (m.material.find((q) => q.jenis === (['persegi', 'lingkaran'].includes(d.jenis) ? 'beton' : d.jenis === 'C' ? 'ringan' : 'baja')) || m.material[0]).id, faktorI: 1 }); return id }); if (n) setId(n); return n }
  const dipakai = x && m.batang.filter((b) => b.penampang === x.id).length
  if (ranc) return <Perancang id={ranc} tutup={() => setRanc(null)} />
  return <Dialog judul="Penampang" tutup={tutup} lebar={1040}><div className="belah tiga-kolom">
    <div className="daftar"><h3>Dipakai di proyek</h3>{m.penampang.map((q) => <button key={q.id} className={q.id === x?.id ? 'aktif' : ''} onClick={() => setId(q.id)}>{q.nama}<small>{JENIS[q.jenis][0]}</small></button>)}
      <h3>Tambah</h3><div className="tiga">{Object.entries(JENIS).map(([k, [n]]) => <button key={k} className="tombol" onClick={() => { const n = tambah({ jenis: k, ...AWAL[k] }); if (k === 'desain' && n) setRanc(n) }}>{n}</button>)}</div></div>
    <div className="daftar"><h3>Pustaka profil</h3><input placeholder="Cari, misalnya 400" value={cari} onChange={(e) => setCari(e.target.value)} aria-label="Cari profil" />
      <div className="gulir">{[...PROFIL, ...KANAL].filter((p) => p.nama.toLowerCase().includes(cari.toLowerCase().trim().replace(/x/g, '×'))).map((p) => <button key={p.nama} onClick={() => { const ada = m.penampang.find((q) => q.nama === p.nama); ada ? setId(ada.id) : tambah(p) }}>{p.nama}<small>{m.penampang.some((q) => q.nama === p.nama) ? 'dipakai' : '+ tambah'}</small></button>)}</div></div>
    {x && <div><Baris label="Nama"><input value={x.nama} onChange={(e) => ubah((m) => { M.cari(m.penampang, x.id).nama = e.target.value }, 'np' + x.id)} /></Baris>
      {x.jenis !== 'desain' && <Baris label="Material"><Pilih nilai={x.material} ubah={(v) => S('material', v)} isi={m.material.map((q) => [q.id, q.nama])} /></Baris>}
      {JENIS[x.jenis][1].map(([k, l, s]) => <Baris key={k} label={l} satuan={s || 'mm'}><Angka nilai={x[k] ?? 0} min={0} ubah={(v) => S(k, v)} /></Baris>)}
      <Baris label="Faktor inersia" satuan="× I" judul="Misalnya 0,35 untuk balok retak atau 0,70 untuk kolom"><Angka nilai={x.faktorI ?? 1} min={0.01} maks={2} ubah={(v) => S('faktorI', v)} /></Baris>
      {x.jenis !== 'umum' && <GambarPenampang p={x} material={m.material} w={260} h={190} />}
      <button className="tombol penuh" disabled={x.jenis === 'umum'} onClick={() => { if (x.jenis === 'desain') return setRanc(x.id); const n = tambah({ nama: x.nama + ' (rancangan)', jenis: 'desain', bentuk: [{ ...x, id: undefined, nama: undefined, faktorI: undefined, x: 0, y: 0, sudut: 0, tahap: 1 }] }); if (n) setRanc(n) }}>{x.jenis === 'desain' ? 'Buka Section Designer' : 'Kembangkan di Section Designer'}</button>
      {sifat.galat ? <p className="salah">{sifat.galat}</p> : sifat.data && <TabelSifat s={sifat.data.sifat} />}
      <button className="tombol merah" disabled={!!dipakai || m.penampang.length < 2} onClick={() => { ubah((m) => { m.penampang = m.penampang.filter((q) => q.id !== x.id) }); setId(null) }}>{dipakai ? `Dipakai ${dipakai} batang` : 'Hapus penampang'}</button></div>}
  </div></Dialog>
}

const JKASUS = [['mati', 'Mati'], ['hidup', 'Hidup'], ['angin', 'Angin'], ['gempa', 'Gempa'], ['lain', 'Lainnya']]
export function DialogKasus() {
  const m = useToko((s) => s.model)
  return <Dialog judul="Kasus beban" tutup={tutup} lebar={700}><table className="isian"><thead><tr><th>Kode</th><th>Nama</th><th>Jenis</th><th>Faktor berat sendiri</th><th /></tr></thead><tbody>
    {m.kasus.map((k) => <tr key={k.id}><td>{k.id}</td><td><input value={k.nama} aria-label="Nama" onChange={(e) => ubah((m) => { M.cari(m.kasus, k.id).nama = e.target.value }, 'kk' + k.id)} /></td>
      <td><Pilih label="Jenis" nilai={k.jenis} ubah={(v) => ubah((m) => { M.cari(m.kasus, k.id).jenis = v })} isi={JKASUS} /></td><td><Angka label="Faktor berat sendiri" nilai={k.beratSendiri || 0} ubah={(v) => ubah((m) => { M.cari(m.kasus, k.id).beratSendiri = v })} /></td>
      <td><button className="tutup" aria-label={`Hapus ${k.nama}`} disabled={m.kasus.length < 2} onClick={() => ubah((m) => { m.kasus = m.kasus.filter((q) => q.id !== k.id); for (const c of m.kombinasi) delete c.faktor[k.id]; delete m.analisis.modal.sumberMassa[k.id]; M.bersihkan(m) })}>✕</button></td></tr>)}</tbody></table>
    <p className="redup">Isi faktor berat sendiri dengan 1 supaya berat batang dan bidang dihitung otomatis. Bawaannya 0 (diabaikan). Menghapus kasus juga menghapus bebannya.</p>
    <button className="tombol" onClick={() => ubah((m) => { const id = M.idBaru(m.kasus, 'L'); m.kasus.push({ id, nama: namaUnik(m.kasus, 'Kasus ' + id), jenis: 'lain', beratSendiri: 0 }) })}>+ Tambah kasus</button></Dialog>
}

export function DialogKombinasi() {
  const m = useToko((s) => s.model), kolom = [...m.kasus, { id: 'RS', nama: 'Respons spektrum' }]
  return <Dialog judul="Kombinasi beban" tutup={tutup} lebar={860}><div className="gulir-x"><table className="isian"><thead><tr><th>Nama</th>{kolom.map((k) => <th key={k.id} title={k.nama}>{k.id}</th>)}<th /></tr></thead><tbody>
    {m.kombinasi.map((c) => <tr key={c.id}><td><input value={c.nama} aria-label="Nama" onChange={(e) => ubah((m) => { M.cari(m.kombinasi, c.id).nama = e.target.value }, 'kc' + c.id)} /></td>
      {kolom.map((k) => <td key={k.id}><Angka label={`Faktor ${k.id}`} lebar={64} nilai={c.faktor[k.id] || 0} ubah={(v) => ubah((m) => { M.cari(m.kombinasi, c.id).faktor[k.id] = v })} /></td>)}
      <td><button className="tutup" aria-label={`Hapus ${c.nama}`} onClick={() => ubah((m) => { m.kombinasi = m.kombinasi.filter((q) => q.id !== c.id); M.bersihkan(m) })}>✕</button></td></tr>)}</tbody></table></div>
    {!m.kombinasi.length && <p className="redup">Belum ada kombinasi.</p>}
    <button className="tombol" onClick={() => ubah((m) => { const id = M.idBaru(m.kombinasi, 'K'); m.kombinasi.push({ id, nama: namaUnik(m.kombinasi, 'Kombinasi ' + id.slice(1)), faktor: Object.fromEntries(m.kasus.map((k) => [k.id, 1])) }) })}>+ Tambah kombinasi</button>{' '}
    <button className="tombol" onClick={() => ubah((m) => { const s = M.kombinasiSNI(m).filter((k) => !m.kombinasi.some((q) => q.nama === k.nama)); for (const k of s) m.kombinasi.push({ ...k, id: M.idBaru(m.kombinasi, 'K') }) })}>Isi kombinasi dasar SNI 1727</button>
    <p className="redup">Kombinasi dasar disusun dari jenis kasus beban. Faktor kelebihan, ρ, dan pengaruh gempa vertikal belum termasuk.</p>
    <p className="redup"><b>RS</b> adalah respons spektrum. Hasilnya bolak-balik, jadi kombinasinya ditampilkan sebagai nilai terbesar dan terkecil. Mengisi kolom ini otomatis menjalankan respons spektrum; parameternya diatur di Pengaturan analisis.</p></Dialog>
}

export function DialogTemplate() {
  const m = useToko((s) => s.model), [t, setT] = useState(TEMPLATE[0]), [v, setV] = useState({})
  const nilai = Object.fromEntries(t.param.map((p) => [p.k, v[t.id + p.k] ?? p.awal]))
  const berisi = m.batang.length + m.bidang.length > 0
  return <Dialog judul="Mulai dari template" tutup={tutup} lebar={700}><div className="belah"><div className="daftar">{TEMPLATE.map((q) => <button key={q.id} className={q === t ? 'aktif' : ''} onClick={() => setT(q)}>{q.nama}</button>)}</div>
    <div><h3>{t.nama}</h3>{t.param.map((p) => <Baris key={t.id + p.k} label={p.label} satuan={p.satuan}><Angka nilai={nilai[p.k]} min={/^(q|ql|P|F|G|Q)$/.test(p.k) ? 0 : p.bulat ? 1 : 0.01} maks={p.bulat ? 60 : undefined} bulat={p.bulat} ubah={(x) => setV({ ...v, [t.id + p.k]: x })} /></Baris>)}
      {berisi && <p className="salah">Model yang sedang terbuka akan diganti. Simpan dulu kalau masih diperlukan.</p>}
      <button className="tombol utama" onClick={() => { muatModel(t.buat(nilai)); atur({ dialog: null }) }}>Buat model</button></div></div></Dialog>
}
