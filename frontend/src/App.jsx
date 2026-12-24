import { useEffect, useRef, useState } from 'react'
import { ambil, atur, aturTampil, batalkan, bukaKunci, daftarTahap, hitungDesain, jalankan, muatModel, pesan, pilihKosong, simpanCepat, ubah, ulangi, urungkan, useToko } from './toko.js'
import * as M from './model.js'
import { ONLINE } from './online.js'
import { PADA_BATANG } from './tegangan.js'
import { TEGANGAN, daftarSumber } from './hasil.js'
import { Centang, Dialog, Ikon, Menu, Pilih, unduh, unduhKanvas, unduhPNG, namaBerkas } from './komponen.jsx'
import Kanvas, { KETERANGAN } from './Kanvas.jsx'
import Properti from './Properti.jsx'
import PanelHasil, { DialogMatriks, DialogTabel, namaSumber } from './PanelHasil.jsx'
import { DialogKasus, DialogKombinasi, DialogMaterial, DialogPenampang, DialogTemplate } from './Define.jsx'
import DialogAnalisis from './Analisis.jsx'
import { DialogAturDesain, DialogBuka, DialogCatatan, DialogCek, DialogSetelan, DialogSimpan } from './Dialog2.jsx'
import PanelDesain from './PanelDesain.jsx'
import { pakaiTerang } from './Gambar.jsx'
import DialogLaporan from './DialogLaporan.jsx'
import { fmt } from './format.js'
import { sat } from './satuan.js'

const buka = (nama, k = {}) => atur({ dialog: { nama, ...k } })
export const Logo = ({ u }) => <><img className="logo-terang" src="logo_hitam.png" alt="" width={u} height={u} /><img className="logo-gelap" src="logo_putih.png" alt="" width={u} height={u} /></>

const ALAT = [
  ['Edit', [['pilih', 'Pilih', 'V'], ['geser', 'Geser', 'H'], ['pindah', 'Pindah', 'G'], ['salin', 'Salin', 'C', 'gandakan']]],
  ['Elemen', [['batang', 'Batang', 'B'], ['bidang', 'Bidang kotak', 'D'], ['segitiga', 'Bidang segitiga'], ['parabola', 'Parabola'], ['busur', 'Busur'], ['spline', 'Spline']]],
  ['Tumpuan', [['jepit', 'Jepit'], ['sendi', 'Sendi'], ['rol', 'Rol'], ['jepitGeser', 'Jepit geser'], ['pegas', 'Pegas'], ['pegasPutar', 'Pegas putar']]],
  ['Sambungan', [['sendiDalam', 'Sendi dalam'], ['sendiPlastis', 'Sendi plastis']]],
  ['Beban', [['bebanTitik', 'Titik', 'P'], ['bebanMomen', 'Momen', 'M'], ['bebanMerata', 'Merata', 'Q'], ['bebanLinear', 'Segitiga'], ['bebanTrapesium', 'Trapesium'], ['bebanSuhu', 'Suhu'], ['bebanTepi', 'Tepi bidang']]],
  ['Keterangan', [['teks', 'Teks', 'T'], ['dimensi', 'Ukuran', 'U'], ['panah', 'Panah'], ['catatan', 'Kotak']]],
]
const SAKLAR = [['noTitik', 'Nomor titik'], ['noBatang', 'Nomor batang'], ['label', 'Nama penampang'], ['panjang', 'Panjang batang'], ['sumbu', 'Sumbu lokal'], ['beban', 'Beban']]
const BEBAS = (k) => k === 'pilih' || k === 'geser' || KETERANGAN.has(k)
const adaPilihan = (p) => p.titik.length + p.batang.length + p.bidang.length + p.anotasi.length > 0
const pilihSemua = () => { const m = ambil().model; atur({ alat: 'pilih', pilih: { titik: m.titik.map((t) => t.id), batang: m.batang.map((t) => t.id), bidang: m.bidang.map((t) => t.id), anotasi: m.anotasi.map((t) => t.id) } }) }
const hapusPilihan = () => { const p = ambil().pilih; if (adaPilihan(p)) ubah((m) => M.hapus(m, p), null, p.titik.length + p.batang.length + p.bidang.length === 0) }

export default function App() {
  const s = useToko((s) => s), svg = useRef(), berkas = useRef(), { model: m, terkunci, hasil, tampil } = s, [konfirmasi, setK] = useState(null), [panel, setPanel] = useState(false)
  const ekspor = () => { unduh(namaBerkas(ambil().model.nama) + '.burgam.json', JSON.stringify(ambil().model, null, 1)) }
  const adaIsi = m.batang.length + m.bidang.length > 0
  const ganti = (f) => (ambil().belumSimpan && adaIsi ? setK({ judul: 'Ganti model?', teks: 'Perubahan terakhir pada model ini belum disimpan sebagai proyek dan akan hilang.', ya: 'Ganti model', f }) : f())
  const mintaBuka = () => setK({ judul: 'Buka kunci model?', teks: 'Hasil analisis akan dihapus supaya model bisa diubah.', ya: 'Buka kunci', f: bukaKunci })
  const simpanGambar = () => {
    const nama3D = namaBerkas(`${m.nama} - 3D`), k3 = document.querySelector('.tiga-d canvas')
    if (tampil.tiga && k3) { unduhKanvas(k3, nama3D); pesan(`Gambar "${nama3D}.png" disimpan ke Unduhan.`); return }
    const r = svg.current.getBoundingClientRect()
    const nama = namaBerkas(`${m.nama}${hasil ? ' - ' + namaSumber(hasil, m, tampil.sumber) + (tampil.desain ? ' desain SNI' : tampil.diagram ? ' ' + tampil.diagram : '') : ''}`)
    unduhPNG(pakaiTerang(svg.current.querySelector('#isi-gambar').innerHTML), Math.round(r.width), Math.round(r.height), nama)
    pesan(`Gambar "${nama}.png" disimpan ke Unduhan.`)
  }
  const laporan = () => buka('laporan')

  useEffect(() => {
    const f = (e) => {
      const d = document.querySelector('dialog[open]'), isian = /INPUT|SELECT|TEXTAREA/.test(e.target.tagName), c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase()
      if (c && k === 's') { e.preventDefault(); if (!d) simpanCepat(); return }
      if (d || isian) return
      if (c && k === 'z') { e.preventDefault(); e.shiftKey ? ulangi() : urungkan() } else if (c && k === 'y') { e.preventDefault(); ulangi() }
      else if (c && k === 'a') { e.preventDefault(); pilihSemua() }
      else if (c || e.altKey) return
      else if (e.key === 'Delete') hapusPilihan()
      else { const a = ALAT.flatMap((g) => g[1]).find((a) => a[2]?.toLowerCase() === k); if (a && !(ambil().terkunci && !BEBAS(a[0]))) atur({ alat: a[0] }) }
    }
    addEventListener('keydown', f)
    return () => removeEventListener('keydown', f)
  }, [])

  useEffect(() => { setPanel(false) }, [hasil])                // kanvas selega mungkin saat hasil baru muncul
  const D = s.dialog?.nama, sib = s.proses !== null
  // fungsi biasa, bukan komponen, supaya tombol tidak dibuat ulang di setiap pembaruan
  const Alat = ({ a: [k, n, p, ik] }) => <button key={k} className={'alat' + (s.alat === k ? ' aktif' : '')} aria-pressed={s.alat === k} disabled={sib || (terkunci && !BEBAS(k))} title={p ? `${n} (${p})` : n} onClick={() => atur({ alat: k, tampil: { ...tampil, tiga: BEBAS(k) && !KETERANGAN.has(k) ? tampil.tiga : false }, ...(['pilih', 'geser', 'pindah', 'salin', 'bebanMerata', 'bebanLinear', 'bebanTrapesium', 'bebanSuhu'].includes(k) ? {} : { pilih: pilihKosong }) })}><Ikon n={ik || k} />{n}</button>
  const T = (k, children, mati) => <button key={k} className={'tombol' + (tampil[k] ? ' aktif' : '')} aria-pressed={!!tampil[k]} disabled={mati} onClick={() => aturTampil({ [k]: !tampil[k] })}>{children}</button>
  const jenis = tampil.sumber.split('|')[0], tanpaGaya = jenis === 'modal', rentang = (k) => { const [a, b] = k.split('|'); return hasil?.[a]?.[b]?.jenis === 'selubung' }, selubung = jenis.startsWith('selubung') || rentang(tampil.sumber), putar = jenis === 'riwayat' || jenis === 'pushover'
  const langkah = jenis === 'pushover' ? hasil?.pushover?.langkah : jenis === 'riwayat' ? hasil?.riwayat?.bingkai : null
  const pilihanTegangan = TEGANGAN.filter(([k], i) => (tanpaGaya || selubung ? false : (i < 6 && m.bidang.length > 0) || (PADA_BATANG.has(k) && m.batang.length > 0)))
  const adaPilih = s.pilih.titik.length + s.pilih.batang.length + s.pilih.bidang.length + s.pilih.anotasi.length > 0
  const judulPanel = hasil ? (tampil.desain ? 'Hasil desain' : 'Rincian hasil') : !['pilih', 'geser'].includes(s.alat) ? 'Isian alat' : adaPilih ? 'Properti' : 'Info proyek'
  return <div className={'app' + (panel ? ' panel-buka' : '')}>
    <header className="atas"><span className="merek"><Logo u={30} />burgam.stud</span>
      <Menu label="File"><button onClick={() => ganti(() => muatModel(M.modelBaru()))}>Baru</button><button onClick={() => ganti(() => buka('template'))}>Mulai dari template…</button><button onClick={() => buka('buka')}>Buka proyek…</button><hr /><button onClick={simpanCepat}>Simpan (Ctrl+S)</button><button onClick={() => buka('simpan')}>Simpan dengan nama lain…</button><button onClick={() => buka('catatan')}>Catatan proyek…</button><hr />
        <button onClick={() => ganti(() => berkas.current.click())}>Ambil dari berkas lain…</button><button onClick={ekspor}>Kirim salinan ke Unduhan</button><button disabled={!hasil} onClick={laporan}>Buat laporan</button></Menu>
      <span className="proyek" title={s.berkas ? (ONLINE ? 'Tersimpan di browser ini' : 'Tersimpan di folder Proyek') : 'Belum pernah disimpan sebagai proyek'}>{s.berkas || 'Belum disimpan'}{s.belumSimpan && adaIsi && <b title="Ada perubahan yang belum disimpan"> •</b>}</span>
      <button className="tombol utama" disabled={terkunci || sib || !adaIsi} onClick={jalankan}><Ikon n="jalan" u={16} />Jalankan<span className="kata-lebar"> Analisis</span></button>
      <button className={'tombol' + (terkunci ? ' terkunci' : '')} disabled={!terkunci} title="Buka kunci model" onClick={mintaBuka}><Ikon n={terkunci ? 'gembok' : 'gembokBuka'} u={16} /><span className="kata-lebar">Buka kunci</span></button>
      <p className={'pesan' + (s.pesan?.salah ? ' salah' : '')} role="status" onClick={() => pesan(null)}>{s.pesan?.teks}</p>
      <input type="file" ref={berkas} hidden accept=".json" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) f.text().then((t) => { try { muatModel(JSON.parse(t)) } catch (x) { pesan(x instanceof SyntaxError ? 'Berkas ini rusak atau bukan model burgam.stud.' : x.message, true) } }) }} /></header>

    <nav className="baris-alat" aria-label={hasil ? 'Tampilan hasil' : 'Define'}>{!hasil ? <><span className="judul-baris">Define</span>
      {[['material', 'Material'], ['penampang', 'Penampang'], ['kasus', 'Kasus beban'], ['kombinasi', 'Kombinasi']].map(([k, n]) => <button key={k} className="tombol" disabled={sib} onClick={() => buka(k)}>{n}</button>)}
      <span className="sekat" /><button className="tombol" disabled={sib} onClick={() => buka('cek')}>Cek model</button><button className="tombol" disabled={sib} onClick={() => buka('analisis')}>Pengaturan analisis{daftarTahap(m).length > 1 && <small> ({daftarTahap(m).length - 1} aktif)</small>}</button></>
      : <><button className={'tombol' + (tampil.desain ? ' aktif' : '')} aria-pressed={tampil.desain} disabled={s.desainSibuk} onClick={() => (tampil.desain ? aturTampil({ desain: false }) : s.desain ? aturTampil({ desain: true, animasi: false }) : hitungDesain())}>{s.desainSibuk ? 'Menghitung…' : 'Desain SNI'}</button>{!tampil.desain && <><select value={tampil.sumber} aria-label="Hasil yang ditampilkan" onChange={(e) => aturTampil({ sumber: e.target.value, langkah: e.target.value === 'pushover' ? hasil.pushover.langkah.length - 1 : 0, animasi: false, ...(e.target.value.startsWith('modal') ? { lendutan: true } : (e.target.value.startsWith('selubung') || rentang(e.target.value)) && !tampil.diagram ? { diagram: 'M' } : {}) })}>
        {daftarSumber(hasil, m).map((g) => <optgroup key={g.grup} label={g.grup}>{g.isi.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</optgroup>)}</select>
        {T('lendutan', 'Lendutan', selubung)}<span className="gabung">{[['N', 'Aksial N'], ['V', 'Geser V'], ['M', 'Momen M']].map(([k, n]) => <button key={k} className={'tombol' + (tampil.diagram === k ? ' aktif' : '')} aria-pressed={tampil.diagram === k} disabled={tanpaGaya} onClick={() => aturTampil({ diagram: tampil.diagram === k ? '' : k })}>{n}</button>)}</span>
        {T('reaksi', 'Reaksi', tanpaGaya || selubung)}{pilihanTegangan.length > 0 && <Pilih label="Tegangan" nilai={pilihanTegangan.some((x) => x[0] === tampil.bidang) ? tampil.bidang : ''} ubah={(v) => aturTampil({ bidang: v })} isi={[['', 'Tanpa tegangan'], ...pilihanTegangan.map(([k, n]) => [k, 'Tegangan ' + n])]} />}
        {T('nilai', 'Nilai')}{T('beban', 'Beban', !tampil.sumber.startsWith('linear|k:'))}{T('animasi', tampil.animasi && putar ? '❚❚ Jeda' : putar ? '▶ Putar' : 'Animasi', selubung || (!putar && ((!tampil.lendutan && !tampil.diagram && !pilihanTegangan.some((x) => x[0] === tampil.bidang)) || tampil.tiga)))}</>}<span className="sekat" /><button className="tombol" onClick={() => buka('tabel')}>Tabel</button><button className="tombol" onClick={() => buka('matriks')}>Matriks</button><button className="tombol" onClick={laporan}>Laporan</button></>}
      <span className="isi-penuh" /><Menu label="Tampilan">{SAKLAR.map(([k, n]) => <label key={k} className="centang" onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={!!tampil[k]} onChange={(e) => aturTampil({ [k]: e.target.checked })} /> {n}</label>)}<hr /><label className="centang" onClick={(e) => e.stopPropagation()}><input type="checkbox" disabled={terkunci || sib} checked={!!m.kasus.some((k) => k.beratSendiri)} onChange={(e) => ubah((m) => { const k = m.kasus.find((x) => x.jenis === 'mati') || m.kasus[0]; m.kasus.forEach((x) => { x.beratSendiri = 0 }); if (e.target.checked) k.beratSendiri = 1 })} /> Hitung berat sendiri</label><hr /><button onClick={() => buka('setelan')}>Satuan, tema, kanvas, dan kisi…</button></Menu>
      {T('ekstrusi', 'Ekstrusi', tampil.tiga)}{T('tiga', '3D')}<button className={'tombol hanya-sentuh' + (s.pilihBanyak ? ' aktif' : '')} aria-pressed={s.pilihBanyak} onClick={() => atur({ pilihBanyak: !s.pilihBanyak, alat: 'pilih' })}>Pilih banyak</button><button className="tombol ikon-saja" title="Pilih semua (Ctrl+A)" aria-label="Pilih semua" onClick={pilihSemua}><Ikon n="semua" u={18} /></button><button className="tombol ikon-saja" title="Hapus pilihan (Delete)" aria-label="Hapus pilihan" disabled={!adaPilihan(s.pilih) || sib || (terkunci && !s.pilih.anotasi.length)} onClick={hapusPilihan}><Ikon n="hapus" u={18} /></button><button className="tombol ikon-saja" title="Urungkan (Ctrl+Z)" aria-label="Urungkan" disabled={!s.lalu.length || terkunci || sib} onClick={urungkan}><Ikon n="urung" u={18} /></button><button className="tombol ikon-saja" title="Ulangi (Ctrl+Y)" aria-label="Ulangi" disabled={!s.depan.length || terkunci || sib} onClick={ulangi}><Ikon n="ulang" u={18} /></button><button className="tombol ikon-saja" title="Paskan ke layar" aria-label="Paskan ke layar" onClick={() => atur({ paskan: s.paskan + 1 })}><Ikon n="paskan" u={18} /></button></nav>

    <aside className="panel kiri" aria-label="Alat gambar">{ALAT.map(([g, d]) => <div key={g} role="group" aria-label={g}><h2>{g}</h2><div className="kotak-alat">{d.map((a) => Alat({ a }))}</div></div>)}</aside>
    <main className="tengah"><div className="bungkus-kanvas"><Kanvas svgRef={svg} />{adaIsi && !sib && <button className="simpan-gambar" title="Simpan gambar ini (PNG)" aria-label="Simpan gambar ini" onClick={simpanGambar}><Ikon n="unduh" u={18} /></button>}
      <button className="tombol buka-panel" aria-expanded={panel} onClick={() => setPanel(!panel)}>{judulPanel} {panel ? '▾' : '▴'}</button></div>
      {hasil && !tampil.desain && <div className="geser">{langkah && <label><button className="tombol ikon-saja" aria-label={tampil.animasi ? 'Jeda' : 'Putar'} title={tampil.animasi ? 'Jeda' : 'Putar'} onClick={() => aturTampil({ animasi: !tampil.animasi })}>{tampil.animasi ? '❚❚' : '▶'}</button><Pilih label="Kecepatan putar" nilai={tampil.kecepatan} ubah={(v) => aturTampil({ kecepatan: +v })} isi={[0.1, 0.25, 0.5, 1, 2, 4].map((k) => [k, `${String(k).replace('.', ',')}×`])} /><input aria-label={jenis === 'pushover' ? 'Langkah' : 'Waktu'} type="range" min="0" max={langkah.length - 1} value={Math.min(tampil.langkah, langkah.length - 1)} onChange={(e) => aturTampil({ langkah: +e.target.value })} /><output>{jenis === 'pushover' ? `λ = ${fmt(hasil.pushover.lam[langkah[Math.min(tampil.langkah, langkah.length - 1)].i], 4)}` : `${fmt(langkah[Math.min(tampil.langkah, langkah.length - 1)].t, 2)} / ${fmt(langkah.at(-1).t, 1)} s`}</output></label>}
        {tampil.lendutan && !selubung && <label>Skala lendutan<input type="range" min="0" max="4" step="0.1" value={tampil.skalaU} onChange={(e) => aturTampil({ skalaU: +e.target.value })} /><output>{fmt(tampil.skalaU, 1)}×</output></label>}
        {tampil.diagram && !tanpaGaya && <label>Skala diagram<input type="range" min="0.2" max="4" step="0.1" value={tampil.skalaD} onChange={(e) => aturTampil({ skalaD: +e.target.value })} /><output>{fmt(tampil.skalaD, 1)}×</output></label>}</div>}</main>
    {hasil && (KETERANGAN.has(s.alat) || (s.pilih.anotasi.length > 0 && s.pilih.batang.length + s.pilih.titik.length + s.pilih.bidang.length === 0)) ? <Properti /> : hasil ? (tampil.desain ? <PanelDesain /> : <PanelHasil />) : <Properti />}

    <footer className="bawah"><span>{sib ? 'Analisis berjalan' : terkunci ? 'Model terkunci' : 'Model dapat diubah'}</span>
      {!hasil && <label>Kasus beban <Pilih label="Kasus beban aktif" nilai={s.kasus} ubah={(v) => atur({ kasus: v })} isi={m.kasus.map((k) => [k.id, k.nama])} /></label>}
      <label>Kisi <Pilih label="Jarak kisi" nilai={s.kisi} ubah={(v) => atur({ kisi: +v })} isi={[...new Set([0.1, 0.25, 0.5, 1, 2, 5, s.kisi])].sort((a, b) => a - b).map((k) => [k, `${String(k).replace('.', ',')} m`])} /></label>
      <Centang nilai={s.snap} ubah={(v) => atur({ snap: v })}>Tempel ke kisi</Centang>
      <span className="isi-penuh" /><span>{m.titik.length} titik, {m.batang.length} batang{m.bidang.length > 0 && `, ${m.bidang.length} bidang`}</span><button className="tautan" onClick={() => buka('setelan')}>Satuan: {sat('kN')}, {sat('m')}</button>{hasil && <span>Waktu analisis {fmt(hasil.waktu, 2)} s</span>}</footer>

    {D === 'material' && <DialogMaterial />}{D === 'penampang' && <DialogPenampang awal={s.dialog.id} />}{D === 'kasus' && <DialogKasus />}{D === 'kombinasi' && <DialogKombinasi />}{D === 'template' && <DialogTemplate />}{D === 'analisis' && <DialogAnalisis awal={s.dialog.tab} />}{D === 'simpan' && <DialogSimpan />}{D === 'buka' && <DialogBuka ganti={ganti} />}{D === 'cek' && <DialogCek />}{D === 'setelan' && <DialogSetelan />}{D === 'catatan' && <DialogCatatan />}{D === 'aturDesain' && <DialogAturDesain />}
    {D === 'tabel' && hasil && <DialogTabel />}{D === 'laporan' && hasil && <DialogLaporan />}{D === 'matriks' && hasil && <DialogMatriks />}
    {konfirmasi && <Dialog judul={konfirmasi.judul} tutup={() => setK(null)} lebar={420} kaki={<><button className="tombol" onClick={() => setK(null)}>Batal</button><button className="tombol utama" autoFocus onClick={() => { setK(null); konfirmasi.f() }}>{konfirmasi.ya}</button></>}><p>{konfirmasi.teks}</p></Dialog>}
    {s.proses && <KartuProses p={s.proses} />}
  </div>
}

function KartuProses({ p }) {
  const r = useRef(), [w, setW] = useState(0)
  useEffect(() => { const d = r.current; d.showModal(); const t = setInterval(() => setW(Date.now() - p.mulai), 100); return () => { clearInterval(t); d.close() } }, [])
  const n = Math.floor((p.persen / 100) * 24), kini = p.persen >= 100 ? p.daftar.length : Math.max(0, p.daftar.indexOf(p.tahap))
  return <dialog ref={r} className="proses" aria-label="Analisis berjalan" onCancel={(e) => { e.preventDefault(); batalkan() }}><Logo u={38} /><h2>{p.persen >= 100 ? 'Analisis selesai' : p.tahap === 'Menunggu giliran' ? 'Menunggu giliran' : 'Menjalankan analisis'}</h2><p className="persen">{p.persen}%</p>
    <div id="batang" role="progressbar" aria-valuenow={p.persen} aria-valuemin="0" aria-valuemax="100">{Array.from({ length: 24 }, (_, i) => <i key={i} className={i < n ? 'isi' : i === n && p.persen < 100 ? 'jalan' : ''} />)}</div>
    <ul>{p.daftar.map((t, i) => <li key={t} className={i < kini ? 'selesai' : i === kini ? 'sedang' : ''}><i />{t}</li>)}</ul><p className="redup">{fmt(w / 1000, 1)} detik</p><button className="tombol" disabled={p.persen >= 100 || p.batal} onClick={batalkan}>{p.batal ? 'Membatalkan…' : 'Batalkan'}</button></dialog>
}
