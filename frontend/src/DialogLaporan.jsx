// Pilihan isi laporan. Desain dihitung otomatis bila belum pernah dihitung.
import { useState } from 'react'
import { ambil, atur, aturTampil, hitungDesain, mesinBaru, pesan, ubah, useToko } from './toko.js'
import { Baris, Centang, Dialog, Pilih } from './komponen.jsx'
import { buatLaporan } from './Laporan.jsx'

export default function DialogLaporan() {
  const m = useToko((s) => s.model), pilih = useToko((s) => s.pilih.batang)
  const [o, setO] = useState({ model: true, hasil: true, desain: true, rinci: pilih.length ? 'terpilih' : 'penentu' }), [sibuk, setS] = useState(false), S = (t) => setO({ ...o, ...t })
  const isi = (k) => (e) => ubah((m) => { m.laporan = { ...m.laporan, [k]: e.target.value } }, 'laporan' + k, true)
  const buat = async () => {
    const w = open('', '_blank')
    if (!w) return pesan('Browser memblokir tab laporan. Izinkan pop-up untuk alamat ini.', true)
    w.document.write('<p style="font:16px Segoe UI,sans-serif;margin:3em">Menyiapkan laporan…</p>')
    setS(true)
    const lama = ambil().tampil, baru = await mesinBaru().catch((e) => { pesan(e.message, true); return false })
    if (!baru) { w.close(); atur({ dialog: null }); return }
    if (o.desain && Object.values(ambil().desain?.batang || {}).some((d) => d.cek?.length && !d.gaya)) atur({ desain: null })      // dihitung mesin lama
    if (o.desain && !ambil().desain) { await hitungDesain(); aturTampil({ desain: lama.desain }) }
    const s = ambil()
    try {
      const html = buatLaporan(s.model, s.hasil, { ...lama, animasi: false }, new URL('logo_hitam.png', location.href).href, o.desain ? s.desain : null, { ...o, pilih, berkas: s.berkas })
      w.document.open(); w.document.write(html); w.document.close()
      atur({ dialog: null })
    } catch (e) { w.close(); setS(false); pesan('Laporan gagal dibuat: ' + e.message, true) }
  }
  return <Dialog judul="Buat laporan" tutup={() => atur({ dialog: null })} lebar={480} kaki={<button className="tombol utama" disabled={sibuk || !(o.model || o.hasil || o.desain)} onClick={buat}>{sibuk ? 'Menyiapkan…' : 'Buat laporan'}</button>}>
    <Baris label="Instansi"><input value={m.laporan?.instansi || ''} onChange={isi('instansi')} /></Baris><Baris label="Penyusun"><input value={m.laporan?.penyusun || ''} onChange={isi('penyusun')} /></Baris>
    <Centang nilai={o.model} ubah={(v) => S({ model: v })}>Data model dan beban</Centang><Centang nilai={o.hasil} ubah={(v) => S({ hasil: v })}>Hasil analisis yang sedang ditampilkan dan selubungnya</Centang><Centang nilai={o.desain} ubah={(v) => S({ desain: v })}>Hasil desain SNI</Centang>
    {o.desain && <Baris label="Lembar rinci tiap batang"><Pilih nilai={o.rinci} ubah={(v) => S({ rinci: v })} isi={[['penentu', 'Rasio terbesar tiap penampang'], ...(pilih.length ? [['terpilih', `Batang terpilih (${pilih.length})`]] : []), ['semua', 'Semua batang'], ['tidak', 'Tanpa lembar rinci']]} /></Baris>}</Dialog>
}
