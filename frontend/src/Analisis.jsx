import { useEffect, useRef, useState } from 'react'
import * as M from './model.js'
import { atur, minta, ubah, useToko, pesan } from './toko.js'
import { Angka, Baris, Centang, Dialog, Pilih } from './komponen.jsx'
import Grafik from './Grafik.jsx'
import { fmt } from './format.js'

const TAB = [['pdelta', 'P-Delta'], ['modal', 'Modal'], ['spektrum', 'Respons spektrum'], ['pushover', 'Pushover'], ['riwayat', 'Riwayat waktu']]
const ARAH = [['x', 'X (mendatar)'], ['y', 'Y (tegak)']]

export default function DialogAnalisis({ awal }) {
  const m = useToko((s) => s.model), [tab, setTab] = useState(awal || 'pdelta'), a = m.analisis[tab]
  const S = (k, v) => ubah((m) => {
    const a = m.analisis[tab]
    a[k] = v
    // isian pushover yang masih kosong diberi nilai awal yang langsung bisa dijalankan
    if (tab === 'pushover' && k === 'aktif' && v) {
      a.dorong ||= 'auto-ragam'
      a.titik ||= m.titik.filter((t) => !t.tumpuan).sort((p, q) => q.y - p.y || p.x - q.x)[0]?.id || ''
    }
  })
  const A = (k, l, s, o = {}) => <Baris label={l} satuan={s}><Angka nilai={a[k]} ubah={(v) => S(k, v)} {...o} /></Baris>
  const P = (k, l, isi) => <Baris label={l}><Pilih nilai={a[k]} ubah={(v) => S(k, v)} isi={isi} /></Baris>
  const beban = [['', '(tidak ada)'], ...m.kasus.map((k) => ['k:' + k.id, k.nama]), ...m.kombinasi.map((k) => ['c:' + k.id, k.nama])]
  const berisi = (k) => { const f = k[0] === 'k' ? { [k.slice(2)]: 1 } : M.cari(m.kombinasi, k.slice(2))?.faktor || {}; return [...m.bebanTitik, ...m.bebanBatang, ...m.bebanBidang].some((q) => f[q.kasus]) }
  return <Dialog judul="Pengaturan analisis" tutup={() => atur({ dialog: null })} lebar={820}><div className="belah">
    <div className="daftar">{TAB.map(([k, n]) => <button key={k} className={k === tab ? 'aktif' : ''} onClick={() => setTab(k)}>{n}<small>{m.analisis[k].aktif || (k === 'spektrum' && M.pakaiSpektrum(m)) ? 'aktif' : ''}</small></button>)}<p className="redup">Analisis linear selalu dijalankan untuk semua kasus dan kombinasi beban.</p></div>
    <div><Centang nilai={a.aktif || (tab === 'spektrum' && M.pakaiSpektrum(m))} disabled={tab === 'spektrum' && M.pakaiSpektrum(m)} ubah={(v) => S('aktif', v)}><b>Jalankan {TAB.find((t) => t[0] === tab)[1]}</b></Centang>
      {tab === 'pdelta' && <p className="redup">Pengaruh gaya aksial terhadap momen (P-Δ dan P-δ, batang dibagi 8) dihitung untuk setiap kombinasi. Kalau belum ada kombinasi, dihitung untuk setiap kasus beban.</p>}
      {tab === 'modal' && <>{A('jumlah', 'Jumlah ragam', '', { min: 1, maks: 60, bulat: true })}<Centang nilai={a.massaBatang} ubah={(v) => S('massaBatang', v)}>Massa dari berat sendiri batang dan bidang</Centang>
        <h3>Massa dari beban vertikal</h3>{m.kasus.map((k) => <Baris key={k.id} label={k.nama} satuan="×"><Angka nilai={a.sumberMassa[k.id] || 0} min={0} maks={2} ubah={(v) => ubah((m) => { m.analisis.modal.sumberMassa[k.id] = v })} /></Baris>)}
        <p className="redup">Untuk gempa biasanya 1,0 beban mati. Massa ini juga dipakai respons spektrum dan riwayat waktu.</p></>}
      {tab === 'spektrum' && <Spektrum a={a} A={A} P={P} S={S} />}
      {tab === 'pushover' && <>{P('metode', 'Metode', [['sendi', 'Sendi plastis terpusat'], ['serat', 'Penampang serat (fiber)']])}{P('tetap', 'Beban tetap', beban)}{P('dorong', 'Pola beban dorong', [['', '(pilih pola)'], ['auto-ragam', 'Otomatis: ragam getar utama'], ['auto-massa', 'Otomatis: sebanding massa'], ...beban.slice(1).map(([k, n]) => [k, berisi(k) ? n : `${n} (belum ada beban)`])])}
        {a.dorong.startsWith('auto-') && <p className="redup">Gaya dorong dihitung dari massa struktur pada arah kontrol. Jumlahnya sama dengan berat struktur, jadi λ berarti gaya geser dasar dibagi berat (V/W).</p>}
        {P('titik', 'Titik kontrol', [['', '(pilih titik)'], ...m.titik.map((t) => [t.id, `${t.id} (${fmt(t.x, 2)}; ${fmt(t.y, 2)})`])])}{P('arah', 'Arah kontrol', ARAH)}{A('target', 'Target perpindahan', 'mm')}{A('langkah', 'Jumlah langkah', '', { min: 10, maks: 1000, bulat: true })}
        <Centang nilai={a.pdelta} ubah={(v) => S('pdelta', v)}>Sertakan P-Delta</Centang>
        <p className="redup">{a.metode === 'sendi' ? 'Sendi plastis hanya terbentuk di lokasi yang Anda pasang di batang. Mp dihitung pada gaya aksial beban tetap dan tidak berubah selama didorong.' : 'Semua batang memakai penampang serat, jadi interaksi gaya aksial dan momen ikut berubah selama didorong. Material tulangan, baja, dan beton mengikuti isian di Material.'}</p></>}
      {tab === 'riwayat' && <Riwayat a={a} A={A} P={P} S={S} beban={beban} />}
    </div></div></Dialog>
}

function Spektrum({ a, A, P, S }) {
  const [k, setK] = useState(null), [g, setG] = useState(null), kunci = JSON.stringify([a.Ss, a.S1, a.kelas, a.TL, a.Fa, a.Fv])
  useEffect(() => { let b = false; const t = setTimeout(() => minta('spektrum', a).then((d) => { if (!b) { setK(d); setG(null) } }, (e) => !b && setG(e.message)), 200); return () => { b = true; clearTimeout(t) } }, [kunci])
  return <>{A('Ss', 'Ss', 'g', { min: 0.001 })}{A('S1', 'S1', 'g', { min: 0.001 })}{P('kelas', 'Kelas situs', [['SA', 'SA (batuan keras)'], ['SB', 'SB (batuan)'], ['SC', 'SC (tanah keras)'], ['SD', 'SD (tanah sedang)'], ['SE', 'SE (tanah lunak)']])}
    {A('Fa', 'Fa (kosong: tabel SNI)', '', { min: 0.1, kosong: true })}{A('Fv', 'Fv (kosong: tabel SNI)', '', { min: 0.1, kosong: true })}{A('TL', 'TL', 's', { min: 1 })}{A('R', 'Koefisien R', '', { min: 0.1 })}{A('Ie', 'Faktor keutamaan Ie', '', { min: 0.1 })}{A('redaman', 'Redaman (CQC)', '%', { min: 0.1, maks: 50 })}
    {P('arah', 'Arah gempa', ARAH)}{P('gabung', 'Gabungan ragam', [['CQC', 'CQC'], ['SRSS', 'SRSS']])}
    <Centang nilai={a.skalakan} ubah={(v) => S('skalakan', v)}>Skalakan ke gaya geser statik ekuivalen</Centang>{a.skalakan && P('tipe', 'Tipe struktur (periode Ta)', [['baja', 'Rangka momen baja'], ['beton', 'Rangka momen beton'], ['lain', 'Sistem lainnya, termasuk dinding']])}
    {g ? <p className="salah">{g}</p> : k && <><p>Fa = {fmt(k.Fa, 3)}, Fv = {fmt(k.Fv, 3)}, SDS = {fmt(k.SDS, 3)} g, SD1 = {fmt(k.SD1, 3)} g</p><Grafik w={440} h={220} x="Periode T (s)" y="Sa (g)" seri={[{ x: k.T, y: k.Sa }]} /></>}
    <p className="redup">Spektrum desain SNI 1726:2019, dikalikan Ie/R. Kalau gaya geser dasarnya kurang dari gaya statik ekuivalen, gaya dalam diperbesar sampai sama (Pasal 7.9.1.4.1); perpindahannya tidak. Isi kolom RS di Kombinasi supaya hasilnya ikut dipakai desain.</p></>
}

function Riwayat({ a, A, P, S, beban }) {
  const r = useRef(), [t, setT] = useState(''), [sat, setSat] = useState('g'), [si, setSi] = useState({ A: 0.3, f: 2, T: 5 })
  const pakai = (teks, nama) => {
    try {
      const d = M.bacaGempa(teks), k = { g: 1, 'm/s²': 1 / 9.80665, 'cm/s² (gal)': 1 / 980.665 }[sat]
      ubah((m) => { Object.assign(m.analisis.riwayat, { data: d.data.map((v) => +(v * k).toPrecision(8)), sumber: nama, ...(d.dt ? { dt: d.dt } : {}) }) })
      pesan(`${d.data.length} titik data terbaca${d.dt ? '' : '. Periksa Δt, karena tidak ada di datanya'}.`)
    } catch (e) { pesan(e.message, true) }
  }
  const n = a.data.length, l = Math.max(1, Math.ceil(n / 1500)), y = a.data.filter((_, i) => i % l === 0)
  return <>{P('metode', 'Perilaku struktur', [['elastik', 'Elastis'], ['sendi', 'Sendi plastis terpusat'], ['serat', 'Penampang serat (fiber)']])}{P('tetap', 'Beban tetap', beban)}{P('arah', 'Arah gempa', ARAH)}{A('redaman', 'Redaman Rayleigh', '%', { min: 0, maks: 50 })}{A('skala', 'Faktor skala', '×')}
    <h3>Percepatan tanah</h3><Baris label="Satuan data"><Pilih nilai={sat} ubah={setSat} isi={['g', 'm/s²', 'cm/s² (gal)'].map((x) => [x, x])} /></Baris>
    <div className="dua"><button className="tombol" onClick={() => r.current.click()}>Buka berkas</button><button className="tombol" disabled={!t.trim()} onClick={() => { pakai(t, 'Data tempelan'); setT('') }}>Pakai data tempelan</button></div>
    <input type="file" ref={r} hidden accept=".txt,.csv,.at2,.dat,.acc,.th" onChange={(e) => { const f = e.target.files[0]; if (f) f.text().then((x) => pakai(x, f.name)); e.target.value = '' }} />
    <textarea rows="3" placeholder="Tempel data di sini: format PEER (.AT2), dua kolom (waktu, percepatan), atau satu kolom percepatan" value={t} onChange={(e) => setT(e.target.value)} aria-label="Data percepatan" />
    <details><summary>Buat gerakan sinus</summary>{[['A', 'Amplitudo', 'g'], ['f', 'Frekuensi', 'Hz'], ['T', 'Durasi', 's']].map(([k, l, s]) => <Baris key={k} label={l} satuan={s}><Angka min={0.001} nilai={si[k]} ubah={(v) => setSi({ ...si, [k]: v })} /></Baris>)}
      <button className="tombol" onClick={() => ubah((m) => { const d = 0.01, n = Math.min(20000, Math.round(si.T / d) + 1); Object.assign(m.analisis.riwayat, { dt: d, sumber: `Sinus ${fmt(si.A, 2)} g, ${fmt(si.f, 2)} Hz`, data: Array.from({ length: n }, (_, i) => +(si.A * Math.sin(2 * Math.PI * si.f * i * d)).toFixed(6)) }) })}>Pakai</button></details>
    {A('dt', 'Δt data', 's', { min: 0.0001, maks: 1 })}{A('dtHitung', 'Δt hitung (kosong: sama)', 's', { min: 0.0001, maks: 1, kosong: true })}{A('ekor', 'Getaran bebas sesudahnya', 's', { min: 0 })}<Centang nilai={a.pdelta} ubah={(v) => S('pdelta', v)}>Sertakan P-Delta</Centang>
    {n > 1 ? <><p>{a.sumber || 'Data'}: {n} titik, PGA = {fmt(a.data.reduce((p, q) => Math.max(p, Math.abs(q)), 0) * a.skala, 3)} g</p><Grafik w={440} h={170} x="Waktu (s)" y="a (g)" seri={[{ x: y.map((_, i) => i * l * a.dt), y }]} /></> : <p className="redup">Belum ada data percepatan.</p>}</>
}
