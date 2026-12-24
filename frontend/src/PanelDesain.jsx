// Hasil desain SNI: ringkasan rasio dan rincian pemeriksaan batang terpilih.
import { useState } from 'react'
import * as M from './model.js'
import { ambil, atur, aturTampil, bukaKunci, hitungDesain, jalankan, pesan, pilihSatu, ubah, useToko } from './toko.js'
import { PROFIL } from './profil.js'
import { Angka, Baris, Pilih } from './komponen.jsx'
import { GambarPenampang } from './Perancang.jsx'
import { warnaRasio } from './Gambar.jsx'
import Grafik, { TombolGambar } from './Grafik.jsx'
import Sambungan from './Sambungan.jsx'
import { fmt } from './format.js'
import { ke, nil, sat } from './satuan.js'

const NAMA = { baja: 'Baja', beton: 'Beton bertulang', kayu: 'Kayu', ringan: 'Baja ringan' }
const STATUS = { aman: 'Aman', gagal: 'Tidak aman', tidak: 'Belum didukung' }
const UKUR = new Set(['mm²', 'N/mm', 'batang'])
const isi = (v, s) => (s in { kN: 1, 'kN·m': 1, MPa: 1, m: 1, mm: 1 } ? `${nil(v, s, s === 'm' || s === 'MPa' ? 2 : 1)} ${sat(s)}` : s && /[a-zD]/i.test(s) && !UKUR.has(s) && v === 0 ? s : `${fmt(v, Math.abs(v) >= 100 ? 1 : 3)}${s ? ' ' + s : ''}`)

export default function PanelDesain() {
  const d = useToko((s) => s.desain), m = useToko((s) => s.model), pilih = useToko((s) => s.pilih), sibuk = useToko((s) => s.desainSibuk), [semua, setS] = useState(false)
  if (!d) return <aside className="panel kanan"><section><p className="redup">Menghitung desain…</p></section></aside>
  const utama = Object.entries(d.batang).filter(([, h]) => !h.ikut).sort(([, a], [, b]) => (b.rasio ?? 1e9) - (a.rasio ?? 1e9))
  const p = pilih.batang[0], id = p && (d.batang[p]?.ikut || p), h = id && d.batang[id], dd = !h && pilih.bidang[0], hd = dd && d.bidang[dd], W = Object.entries(d.bidang)
  const gagalB = W.filter(([, x]) => x.status === 'gagal').length, sam = utama.flatMap(([k, x]) => Object.entries(x.sambungan || {}).map(([u, q]) => [k, u, q])), gagalS = sam.filter(([, , q]) => q.status !== 'aman').length
  return <aside className="panel kanan" aria-label="Hasil desain">
    {hd ? <Dinding id={dd} h={hd} m={m} /> : h ? <Rinci id={id} h={h} m={m} sibuk={sibuk} /> : <><section><h2>Desain SNI</h2>
      <p className={d.gagal.length ? 'salah' : 'bagus'}>{d.gagal.length ? `${d.gagal.length} batang tidak aman` : d.tidak.length === m.batang.length ? 'Tidak ada batang yang bisa didesain' : 'Semua batang yang diperiksa aman'}</p>
      {d.tidak.length > 0 && <p className="redup">{d.tidak.length} batang belum didukung. Klik batangnya untuk melihat alasannya.</p>}
      {!d.pdelta && <p className="redup">Gaya diambil dari analisis linear. Aktifkan P-Delta di Pengaturan analisis untuk portal bergoyang.</p>}
      <table className="modal"><thead><tr><th>Batang</th><th>Penentu</th><th>Rasio</th></tr></thead><tbody>{utama.slice(0, semua ? undefined : 40).map(([k, h]) => <tr key={k} onClick={() => pilihSatu('batang', k)}><td>{h.fisik.length > 1 ? `${h.fisik[0]}–${h.fisik.at(-1)}` : k}</td><td>{h.cek[0]?.nama || STATUS[h.status]}</td><td style={{ color: warnaRasio(h), fontWeight: 700 }}>{h.rasio === null ? '–' : h.rasio >= 99 ? '> 99' : fmt(h.rasio, 3)}</td></tr>)}</tbody></table>
      {utama.length > 40 && !semua && <button className="tombol" onClick={() => setS(true)}>Tampilkan semua ({utama.length})</button>}
      </section>
      {W.length > 0 && <section><h3>Dinding geser</h3>{gagalB > 0 && <p className="salah">{gagalB} dinding tidak aman</p>}<table className="modal"><tbody>{W.map(([k, x]) => <tr key={k} onClick={() => pilihSatu('bidang', k)}><td>{k}</td><td>{x.cek[0]?.nama || STATUS[x.status]}</td><td style={{ color: warnaRasio(x), fontWeight: 700 }}>{x.rasio === null ? '–' : fmt(x.rasio, 3)}</td></tr>)}</tbody></table></section>}
      {sam.length > 0 && <section><h3>Sambungan</h3><p className={gagalS ? 'salah' : 'bagus'}>{gagalS ? `${gagalS} sambungan perlu diperbaiki` : 'Semua sambungan yang dihitung aman'}</p><table className="modal"><tbody>{sam.map(([k, u, q]) => <tr key={u} onClick={() => pilihSatu('batang', k)}><td>{u.split(':')[0]} di {q.titik}</td><td>{q.cek[0]?.nama || 'Belum didukung'}</td><td style={{ color: warnaRasio(q), fontWeight: 700 }}>{q.rasio === null ? '–' : fmt(q.rasio, 3)}</td></tr>)}</tbody></table></section>}
      {d.simpangan.length > 0 && <section><h3>Simpangan antar tingkat</h3><p className={d.simpangan.some((x) => x.rasio > 1) ? 'salah' : 'bagus'}>{d.simpangan.some((x) => x.rasio > 1) ? 'Ada tingkat yang melampaui batas' : 'Semua tingkat memenuhi batas'}</p>
        <table><thead><tr><th>Tingkat ({sat('m')})</th><th>Δ</th><th>Izin</th><th>Rasio</th></tr></thead><tbody>{d.simpangan.map((x, i) => <tr key={i}><td>{nil(x.y0, 'm', 2)} – {nil(x.y1, 'm', 2)}<br /><em>{x.kasus}</em></td><td>{nil(x.desain, 'mm', 1)}</td><td>{nil(x.izin, 'mm', 1)}</td><td style={{ color: warnaRasio(x), fontWeight: 700 }}>{fmt(x.rasio, 3)}</td></tr>)}</tbody></table><p className="redup">Δ = Cd δ / Ie menurut SNI 1726:2019 Pasal 7.8.6, dalam {sat('mm')}.</p></section>}
      <Usulan m={m} d={d} /></>}
    <section><button className="tombol" onClick={() => atur({ dialog: { nama: 'aturDesain' } })}>Pengaturan desain</button><button className="tombol" disabled={sibuk} onClick={() => hitungDesain()}>{sibuk ? 'Menghitung…' : 'Hitung ulang desain'}</button><button className="tombol" onClick={() => aturTampil({ desain: false })}>Kembali ke hasil analisis</button></section>
  </aside>
}

function Usulan({ m, d }) {
  const u = d.usul && Object.entries(d.usul), sibuk = useToko((s) => s.desainSibuk)
  const adaI = m.batang.some((b) => { const p = M.cari(m.penampang, b.penampang); return p?.jenis === 'I' && M.cari(m.material, p.material)?.jenis === 'baja' })
  if (!adaI) return null
  const ganti = u?.filter(([, x]) => x.nama && !x.sama) || []
  return <section><h3>Profil paling ringan</h3>
    {!u ? <><p className="redup">Mencari profil WF atau H-Beam teringan yang aman untuk setiap jenis penampang.</p><button className="tombol" disabled={sibuk} onClick={() => hitungDesain(PROFIL)}>Cari profil</button></> : <>
      <table><tbody>{u.map(([id, x]) => <tr key={id}><td>{M.cari(m.penampang, id)?.nama}</td><td>{x.nama ? <>{x.sama ? 'sudah paling ringan' : `→ ${x.nama}`}<br /><em>rasio {fmt(x.rasio, 2)}</em></> : 'tidak ada yang cukup'}</td></tr>)}</tbody></table>
      {ganti.length > 0 && <><button className="tombol utama" onClick={() => {
        bukaKunci()
        ubah((m) => { for (const [id, x] of ganti) Object.assign(M.cari(m.penampang, id), PROFIL.find((p) => p.nama === x.nama)) })
        jalankan().then(() => ambil().hasil && hitungDesain())
      }}>Pakai profil ini dan analisis ulang</button><p className="redup">Gaya dalam berubah setelah profil diganti, jadi analisis dan desain dihitung lagi otomatis. Ulangi sampai tidak ada usulan baru.</p></>}</>}</section>
}

function Rinci({ id, h, m, sibuk }) {
  const b = M.cari(m.batang, id), p = M.cari(m.penampang, b.penampang), t = h.tulangan
  return <><section><h2>Batang {h.fisik.join(', ')}</h2><p className="redup">{p?.nama}, panjang {nil(h.L, 'm', 2)} {sat('m')}{h.fisik.length > 1 && ' (dihitung sebagai satu batang)'}</p>
    {h.sni && <p>{NAMA[h.jenis]}, {h.sni}</p>}
    <p className={h.status === 'aman' ? 'bagus' : 'salah'}>{STATUS[h.status]}{h.rasio !== null && `, rasio ${h.rasio >= 99 ? '> 99' : fmt(h.rasio, 3)}`}</p>
    {h.catatan.map((c) => <p key={c} className="redup">{c}</p>)}</section>
    {t && <section><h3>Tulangan</h3>{t.bentuk && <GambarPenampang p={{ jenis: 'desain', nama: 'kolom', bentuk: t.bentuk }} material={m.material} w={260} h={200} />}
      <table><tbody>{t.tipe === 'balok' ? [...['atas', 'bawah'].map((s) => <tr key={s}><td>{s === 'atas' ? 'Atas' : 'Bawah'}</td><td>{['kiri', 'tengah', 'kanan'].map((z) => { const n = t.lentur.find((x) => x[0] === s && x[1] === z)[2]; return n ? `${n}D${fmt(t.D, 0)}` : '✕' }).join('  |  ')}</td></tr>), ...t.sengkang.map(([z, s]) => <tr key={z}><td>Sengkang {z}</td><td>{s}</td></tr>)]
        : [<tr key="u"><td>Utama</td><td>{t.utama} ({fmt(t.rho, 2)}%)</td></tr>, ...t.sengkang.map(([z, s]) => <tr key={z}><td>Sengkang</td><td>{s}</td></tr>)]}</tbody></table>
      {t.tipe === 'balok' && <p className="redup">Urutan: kiri | tengah | kanan.</p>}
      {t.bentuk && <button className="tombol" onClick={() => { const n = ubah2(p, t); if (n) pesan(`Penampang "${n}" ditambahkan ke daftar penampang.`) }}>Simpan sebagai penampang</button>}</section>}
    <Umum h={h} />
    <Sambungan h={h} m={m} sibuk={sibuk} Periksa={Periksa} />
    <Parameter b={b} fisik={h.fisik} L={h.L} jenis={h.jenis} sibuk={sibuk} />
    <Data h={h} />
    <section><button className="tombol" onClick={() => atur({ pilih: { titik: [], batang: [], bidang: [], anotasi: [] } })}>Daftar semua batang</button></section></>
}
const Umum = ({ h }) => <>
    {h.pm && <section className="kotak-grafik"><h3>Diagram P–M rencana</h3><Grafik h={230} x={`Momen (${sat('kN·m')})`} y={`Aksial, tekan + (${sat('kN')})`} seri={[{ x: [...h.pm.kurva, h.pm.kurva[0]].map((q) => ke(q[0], 'kN·m')), y: [...h.pm.kurva, h.pm.kurva[0]].map((q) => ke(q[1], 'kN')) }]} tanda={h.pm.titik.map(([mo, a, n]) => ({ x: ke(mo, 'kN·m'), y: ke(a, 'kN'), judul: n, r: 3.5 }))} /><TombolGambar nama={`Diagram P-M ${h.fisik?.join(' ') || 'dinding'}`} /></section>}
    {h.cek.length > 0 && <section><h3>Pemeriksaan</h3>{h.cek.map((c) => <Periksa key={c.nama} c={c} />)}</section>}
</>
const Periksa = ({ c }) => <details className="periksa"><summary><span>{c.nama}</span><b style={{ color: warnaRasio(c) }}>{c.rasio >= 99 ? '> 99' : fmt(c.rasio, 3)}</b></summary>
      <p className="redup">{c.pasal === 'batas layan' ? 'Batas layan yang Anda tetapkan' : `Pasal ${c.pasal}`}. Kombinasi: {c.komb}.</p><table><tbody><tr><td>Perlu</td><td>{isi(c.perlu, c.satuan)}</td></tr><tr><td>{c.nama.startsWith('Kelangsingan') || c.nama.startsWith('Lendutan') || c.nama.startsWith('Rasio') || c.nama.startsWith('Kombinasi') || c.nama.startsWith('Aksial') ? 'Batas' : 'Kapasitas'}</td><td>{isi(c.kuat, c.satuan)}</td></tr>
        {c.rinci.map((r, i) => <tr key={i}><td>{r[0]}{r[3] && <><br /><em>{r[3]}</em></>}</td><td>{isi(r[1], r[2])}</td></tr>)}</tbody></table></details>
const Data = ({ h }) => h.data.length > 0 && <section><details><summary>Data penampang</summary><table><tbody>{h.data.map((r, i) => <tr key={i}><td>{r[0]}</td><td>{isi(r[1], r[2])}{r[3] && <><br /><em>{r[3]}</em></>}</td></tr>)}</tbody></table></details></section>

function Dinding({ id, h, m }) {
  const t = h.tulangan
  return <><section><h2>Dinding {id}</h2>{h.sni && <p>{h.sni}</p>}<p className={h.status === 'aman' ? 'bagus' : 'salah'}>{STATUS[h.status]}{h.rasio !== null && `, rasio ${h.rasio >= 99 ? '> 99' : fmt(h.rasio, 3)}`}</p>{h.catatan.map((c) => <p key={c} className="redup">{c}</p>)}</section>
    {t && <section><h3>Tulangan</h3><GambarPenampang p={{ jenis: 'desain', nama: 'dinding', bentuk: t.bentuk.map((b) => ({ ...b, x: b.y, y: b.x, b: b.h, h: b.b })) }} material={m.material} w={270} h={110} />
      <table><tbody>{[['Mendatar', t.mendatar], ['Tegak tersebar', t.tegak], ['Tiap ujung', t.ujung], ['Elemen batas khusus', t.batas]].filter((x) => x[1]).map(([a, b]) => <tr key={a}><td>{a}</td><td>{b}</td></tr>)}</tbody></table></section>}
    <Umum h={h} /><Data h={h} /><section><button className="tombol" onClick={() => atur({ pilih: { titik: [], batang: [], bidang: [], anotasi: [] } })}>Daftar semua batang</button></section></>
}
function ubah2(p, t) { let n; ubah((m) => { n = `${p.nama} ${t.utama}`; m.penampang.push({ id: M.idBaru(m.penampang, 'P'), nama: n, jenis: 'desain', faktorI: p.faktorI ?? 1, bentuk: t.bentuk.map(({ id, nama, ...b }) => ({ ...b, tahap: 1 })) }) }, null, true); return n }

export function Parameter({ b, fisik, L, jenis, sibuk }) {
  const d = b.desain || {}
  const S = (k, v) => { ubah((m) => { for (const i of fisik) { const x = M.cari(m.batang, i); x.desain = { ...x.desain, [k]: v } } }, null, true); if (ambil().desain) hitungDesain() }
  const A = (k, l, s, x = {}) => <Baris label={l} satuan={s}><Angka nilai={d[k] ?? x.awal ?? null} kosong min={0.001} disabled={sibuk} ubah={(v) => S(k, v)} /></Baris>
  return <section><details open={Object.values(d).some(Boolean)}><summary>Panjang tekuk dan pengekang</summary>
    {A('Lb', 'Jarak pengekang lateral Lb', 'm')}{A('Lx', 'Panjang di bidang gambar', 'm')}{A('Kx', 'K di bidang gambar', '', { awal: 1 })}{A('Ly', 'Panjang keluar bidang', 'm')}{A('Ky', 'K keluar bidang', '', { awal: 1 })}{jenis !== 'beton' && A('Cb', 'Cb (kosong: otomatis)', '')}{jenis !== 'beton' && A('U', 'Rasio luas netto efektif tarik', '', { awal: 1 })}
    {jenis === 'beton' && <Baris label="Didesain sebagai"><Pilih nilai={d.jenis || 'otomatis'} ubah={(v) => S('jenis', v)} isi={[['otomatis', 'Otomatis'], ['balok', 'Balok'], ['kolom', 'Kolom']]} /></Baris>}
    <p className="redup">Panjang kosong berarti sepanjang batang{L ? ` (${nil(L, 'm', 2)} ${sat('m')})` : ''}.</p></details></section>
}
