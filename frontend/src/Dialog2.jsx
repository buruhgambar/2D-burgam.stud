// Dialog proyek, cek model, setelan, kanvas, catatan, dan pengaturan desain.
import { useEffect, useState } from 'react'
import { ambil, atur, aturBerkas, aturSetelan, minta, muatModel, pesan, pilihKosong, simpanProyek, ubah, useToko } from './toko.js'
import { Angka, Baris, Centang, Dialog, Pilih } from './komponen.jsx'
import { SISTEM } from './satuan.js'

const tutup = () => atur({ dialog: null })
const waktu = (t) => new Date(t * 1000).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })

export function DialogSimpan() {
  const m = useToko((s) => s.model), berkas = useToko((s) => s.berkas), [nama, setNama] = useState(berkas || (m.nama === 'Proyek baru' ? '' : m.nama)), [ada, setAda] = useState(false), [folder, setF] = useState('')
  useEffect(() => { minta('proyek').then((d) => setF(d.folder), () => {}) }, [])
  const simpan = async (timpa) => { const r = await simpanProyek(nama.trim(), timpa || nama.trim() === berkas); if (r === 'ok') tutup(); else if (r === 'ada') setAda(true) }
  return <Dialog judul="Simpan proyek" tutup={tutup} lebar={520} kaki={<><button className="tombol" onClick={tutup}>Batal</button><button className="tombol utama" disabled={!nama.trim()} onClick={() => simpan(ada)}>{ada ? 'Timpa proyek lama' : 'Simpan'}</button></>}>
    <form onSubmit={(e) => { e.preventDefault(); if (nama.trim() && !ada) simpan(false) }}><label className="tumpuk">Nama proyek<input autoFocus value={nama} onChange={(e) => { setNama(e.target.value); setAda(false) }} /></label></form>
    {ada && <p className="salah">Sudah ada proyek bernama "{nama.trim()}". Ganti namanya, atau timpa proyek lama.</p>}
    {folder === null ? <p className="redup">Disimpan di browser ini saja; orang lain tidak bisa melihatnya. Untuk pindah perangkat atau membuat cadangan, pakai File &gt; Kirim salinan ke Unduhan. Menghapus data situs di browser juga menghapus proyeknya.</p> : <><p className="redup">Disimpan di folder:<br /><code>{folder}</code></p><p className="redup">Setelah disimpan sekali, Ctrl+S langsung memperbarui berkas yang sama. Satu versi sebelumnya disimpan dengan akhiran .lama.</p></>}</Dialog>
}

export function DialogBuka({ ganti }) {
  const [d, setD] = useState(null), [buang, setB] = useState(null), kini = useToko((s) => s.berkas)
  const muat = () => minta('proyek').then(setD, (e) => pesan(e.message, true))
  useEffect(() => { muat() }, [])
  const buka = (n) => { tutup(); ganti(async () => { try { muatModel(await minta('proyek/buka', { nama: n }), n); pesan(`Proyek "${n}" dibuka.`) } catch (e) { pesan(e.message, true) } }) }
  return <Dialog judul="Buka proyek" tutup={tutup} lebar={640} kaki={d?.folder && <button className="tombol" onClick={() => minta('proyek/folder', {}).catch((e) => pesan(e.message, true))}>Buka folder di Windows</button>}>
    {!d ? <p className="redup">Memuat…</p> : d.proyek.length === 0 ? <p>Belum ada proyek tersimpan. Simpan model lewat File &gt; Simpan.</p> : <table className="isian"><thead><tr><th>Nama</th><th>Terakhir disimpan</th><th /></tr></thead><tbody>{d.proyek.map((p) => <tr key={p.nama}><td><button className="tautan" onClick={() => buka(p.nama)}>{p.nama}</button>{p.nama === kini && <em> sedang dibuka</em>}</td><td>{waktu(p.waktu)}</td>
      <td>{buang === p.nama ? <><button className="tombol kecil merah" onClick={() => minta('proyek/buang', { nama: p.nama }).then(() => { if (kini === p.nama) aturBerkas(null); setB(null); muat() }, (e) => pesan(e.message, true))}>Ya, buang</button> <button className="tombol kecil" onClick={() => setB(null)}>Batal</button></> : <button className="tutup" aria-label={`Buang ${p.nama}`} onClick={() => setB(p.nama)}>✕</button>}</td></tr>)}</tbody></table>}
    {d && <p className="redup">{d.folder ? <>Folder: <code>{d.folder}</code>. Proyek yang dibuang dipindah ke subfolder Dibuang.</> : 'Proyek ini hanya tersimpan di browser ini. Proyek yang dibuang terhapus permanen.'}</p>}</Dialog>
}

export function DialogCek() {
  const m = useToko((s) => s.model), siap = useToko((s) => s.dialog?.daftar), [d, setD] = useState(siap || null)
  useEffect(() => { if (!siap) minta('cek', m).then((r) => setD(r.daftar), (e) => { pesan(e.message, true); tutup() }) }, [])
  const S = d?.filter((x) => x.tingkat === 'salah') || [], A = d?.filter((x) => x.tingkat === 'awas') || []
  const Isi = ({ x }) => <li className={x.tingkat}><span>{x.pesan}</span>{x.dialog && <button className="tombol kecil" onClick={() => atur({ dialog: x.dialog === 'kombinasi' ? { nama: 'kombinasi' } : { nama: 'analisis', tab: x.dialog } })}>Buka pengaturan</button>}{x.titik.length + x.batang.length + x.bidang.length > 0 && <button className="tombol kecil" onClick={() => { atur({ alat: 'pilih', pilih: { ...pilihKosong, titik: x.titik, batang: x.batang, bidang: x.bidang }, dialog: null }) }}>Tunjukkan</button>}</li>
  return <Dialog judul="Cek model" tutup={tutup} lebar={620}>{!d ? <p className="redup">Memeriksa…</p> : <>
    <p className={S.length ? 'salah' : 'bagus'}>{S.length ? `${S.length} kesalahan harus diperbaiki sebelum analisis.` : 'Tidak ada kesalahan. Model siap dianalisis.'}</p>
    {S.length > 0 && <ul className="cek">{S.map((x, i) => <Isi key={i} x={x} />)}</ul>}{A.length > 0 && <><h3>Perlu diperhatikan</h3><ul className="cek">{A.map((x, i) => <Isi key={i} x={x} />)}</ul></>}</>}</Dialog>
}

const LEMBAR = [['asli', 'Asli'], ['abu', 'Abu-abu'], ['hijau', 'Papan hijau'], ['bata', 'Bata'], ['toska', 'Toska'], ['biru', 'Cetak biru']]
export function DialogSetelan() {
  const s = useToko((s) => s.setelan), kisi = useToko((s) => s.kisi), snap = useToko((s) => s.snap)
  return <Dialog judul="Setelan tampilan" tutup={tutup} lebar={640}>
    <Baris label="Satuan"><Pilih nilai={s.satuan} ubah={(v) => aturSetelan({ satuan: v })} isi={Object.entries(SISTEM).map(([k, v]) => [k, v.nama])} /></Baris>
    <p className="redup">Mengganti satuan hanya mengubah tampilan dan isian. Nilai model tetap sama.</p>
    <Baris label="Tema"><Pilih nilai={s.tema} ubah={(v) => aturSetelan({ tema: v })} isi={[['perangkat', 'Ikuti perangkat'], ['terang', 'Terang'], ['gelap', 'Gelap']]} /></Baris>
    <h3>Kanvas</h3><div className="lembar">{LEMBAR.map(([k, n]) => <button key={k} aria-pressed={s.kanvas === k} className={`contoh lembar-${k}`} onClick={() => aturSetelan({ kanvas: k })}><svg viewBox="0 0 80 46"><rect width="80" height="46" fill="var(--g-latar)" /><path d="M10,0V46M30,0V46M50,0V46M70,0V46M0,12H80M0,32H80" stroke="var(--g-kisi)" /><path d="M20,36V14H60V36" fill="none" stroke="var(--g-str)" strokeWidth="2.5" /></svg>{n}</button>)}</div>
    <h3>Kisi</h3><Centang nilai={s.kisiTampil} ubah={(v) => aturSetelan({ kisiTampil: v })}>Tampilkan kisi</Centang><Centang nilai={snap} ubah={(v) => atur({ snap: v })}>Kursor menempel ke kisi</Centang>
    <Baris label="Bentuk kisi"><Pilih nilai={s.kisiJenis} ubah={(v) => aturSetelan({ kisiJenis: v })} isi={[['garis', 'Garis'], ['titik', 'Titik'], ['silang', 'Silang']]} /></Baris>
    <Baris label="Jarak kisi" satuan="m"><Angka nilai={kisi} min={0.01} maks={100} ubah={(v) => atur({ kisi: v })} /></Baris></Dialog>
}

export function DialogCatatan() {
  const c = useToko((s) => s.model.catatan)
  return <Dialog judul="Catatan proyek" tutup={tutup} lebar={560}><textarea rows="12" autoFocus aria-label="Catatan proyek" placeholder="Asumsi, sumber beban, atau hal yang perlu diingat" value={c || ''} onChange={(e) => ubah((m) => { m.catatan = e.target.value }, 'catatan', true)} /><p className="redup">Catatan ikut tersimpan di proyek dan dicetak di laporan.</p></Dialog>
}

export function DialogAturDesain() {
  const m = useToko((s) => s.model), d = m.desain, S = (k, v) => ubah((m) => { m.desain[k] = v }, null, true), tul = m.material.filter((x) => x.jenis === 'tulangan')
  const A = (k, l, s, x) => <Baris label={l} satuan={s}><Angka nilai={d[k]} ubah={(v) => S(k, v)} {...x} /></Baris>
  return <Dialog judul="Pengaturan desain SNI" tutup={tutup} lebar={620}>
    <h3>Gempa</h3><Baris label="Sistem struktur"><Pilih nilai={d.sistem} ubah={(v) => S('sistem', v)} isi={[['biasa', 'Biasa (tanpa detail gempa)'], ['SRPMM', 'SRPMM (menengah)'], ['SRPMK', 'SRPMK / dinding khusus']]} /></Baris>
    {A('Cd', 'Faktor pembesaran defleksi Cd', '', { min: 1 })}{A('Ie', 'Faktor keutamaan Ie', '', { min: 1 })}{A('rho', 'Faktor redundansi ρ', '', { min: 1, maks: 1.3 })}<Baris label="Simpangan izin" satuan="× tinggi tingkat"><Pilih nilai={d.batasSimpangan} ubah={(v) => S('batasSimpangan', +v)} isi={[[0.025, '0,025 (≤ 4 tingkat, risiko I/II)'], [0.02, '0,020 (risiko I/II, atau III ≤ 4 tingkat)'], [0.015, '0,015 (risiko III, atau IV ≤ 4 tingkat)'], [0.01, '0,010 (risiko IV)']]} /></Baris>
    {A('Ry', 'Ry baja (kosong: 1,5 atau 1,1)', '', { min: 1, maks: 2, kosong: true })}<p className="redup">ρ membatasi simpangan izin hanya untuk rangka momen di KDS D, E, atau F; selain itu isi 1. Kombinasi SNI di aplikasi belum memasukkan ρ dan gempa vertikal.</p>
    <h3>Batas lendutan balok</h3>{A('lendutHidup', 'Beban hidup, L dibagi', '', { min: 0 })}{A('lendutTotal', 'Beban mati + hidup, L dibagi', '', { min: 0 })}<p className="redup">Isi 0 untuk melewati pemeriksaan.</p>
    <h3>Beton bertulang</h3>{A('selimut', 'Selimut bersih', 'mm', { min: 10 })}{A('dUtama', 'Diameter tulangan balok', 'mm', { min: 8, maks: 40 })}{A('dSengkang', 'Diameter sengkang', 'mm', { min: 6, maks: 16 })}{A('kaki', 'Jumlah kaki sengkang', '', { min: 2, maks: 8, bulat: true })}
    <Baris label="Material tulangan"><Pilih nilai={d.tulangan || tul[0]?.id} ubah={(v) => S('tulangan', v)} isi={tul.map((x) => [x.id, x.nama])} /></Baris>
    <h3>Dinding geser</h3>{A('dDinding', 'Diameter tulangan tersebar', 'mm', { min: 10, maks: 25 })}{A('selimutDinding', 'Selimut bersih dinding', 'mm', { min: 15 })}
    <h3>Sambungan baja</h3><Baris label="Baut bawaan"><Pilih nilai={d.dBaut} ubah={(v) => S('dBaut', +v)} isi={[16, 20, 22, 24, 27, 30].map((x) => [x, 'M' + x])} /></Baris><Baris label="Mutu baut"><Pilih nilai={d.mutuBaut} ubah={(v) => S('mutuBaut', v)} isi={['A307', 'A325-N', 'A325-X', 'A490-N', 'A490-X'].map((x) => [x, x])} /></Baris>
    {A('fyPelat', 'fy pelat', 'MPa', { min: 100 })}{A('fuPelat', 'fu pelat', 'MPa', { min: 100 })}{A('fexx', 'Kuat logam las FEXX', 'MPa', { min: 300 })}{A('fcPondasi', "f'c pondasi", 'MPa', { min: 10 })}{A('rasioA', 'Rasio luas pondasi A2/A1', '', { min: 1, maks: 4 })}{A('fuAngkur', 'fu angkur', 'MPa', { min: 300 })}
    <p className="redup">Jenis sambungan dipilih di panel desain setelah mengeklik batangnya.</p>
    <h3>Kayu</h3><Centang nilai={d.kayuBasah} ubah={(v) => S('kayuBasah', v)}>Kondisi layan basah (CM)</Centang><Centang nilai={d.kayuBerulang} ubah={(v) => S('kayuBerulang', v)}>Komponen berulang, jarak maksimal 610 mm (Cr = 1,15)</Centang>
    <p className="redup">Panjang tak terkekang dan faktor K diatur di tiap batang.</p></Dialog>
}
export { ambil }
