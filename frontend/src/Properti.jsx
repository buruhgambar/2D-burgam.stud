import { useState } from 'react'
import * as M from './model.js'
import { ambil, atur, aturParam, ubah, useToko, pesan } from './toko.js'
import { Angka, Baris, Centang, Pilih } from './komponen.jsx'
import { ARAH as ARAHB, bebanBatang, sudutDari, vektor } from './pasang.js'
import { nil, sat } from './satuan.js'
import { Parameter } from './PanelDesain.jsx'

const JARI = matchMedia('(pointer: coarse)').matches
const TUMPU = [['', 'Bebas'], ['jepit', 'Jepit'], ['sendi', 'Sendi'], ['rol', 'Rol'], ['jepitGeser', 'Jepit geser']]
const ARAH = [['Y', 'Vertikal (Y)'], ['X', 'Horizontal (X)'], ['YP', 'Vertikal, per meter mendatar'], ['y', 'Tegak lurus batang'], ['x', 'Searah batang'], ['S', 'Bersudut']]
const sama = (d, f) => { const a = f(d[0]); return d.every((x) => f(x) === a) ? a : undefined }
const namaKasus = (m, id) => m.kasus.find((k) => k.id === id)?.nama || id

export default function Properti() {
  const alat = useToko((s) => s.alat), pilih = useToko((s) => s.pilih), m = useToko((s) => s.model)
  const n = pilih.titik.length + pilih.batang.length + pilih.bidang.length, an = m.anotasi.filter((a) => pilih.anotasi.includes(a.id)), kunci = useToko((s) => s.terkunci)
  if (an.length && !n && (alat === 'pilih' || alat === 'geser')) return <aside className="panel kanan" aria-label="Properti"><Anotasi d={an} /></aside>
  if (kunci) return <aside className="panel kanan" aria-label="Properti"><Alat alat={alat} m={m} /></aside>
  return <aside className="panel kanan" aria-label="Properti">
    {alat !== 'pilih' && alat !== 'geser' ? <Alat alat={alat} m={m} /> : n === 0 ? <Ringkasan m={m} /> : <>
      {pilih.titik.length > 0 && <Titik m={m} d={m.titik.filter((t) => pilih.titik.includes(t.id))} />}
      {pilih.batang.length > 0 && <Batang m={m} d={m.batang.filter((t) => pilih.batang.includes(t.id))} />}
      {pilih.bidang.length > 0 && <Bidang m={m} d={m.bidang.filter((t) => pilih.bidang.includes(t.id))} />}
      {pilih.batang.length + pilih.bidang.length > 0 && <Gandakan pilih={pilih} />}
      <section><button className="tombol merah penuh" onClick={() => ubah((m) => M.hapus(m, pilih))}>Hapus yang dipilih</button></section>
    </>}
  </aside>
}

function Ringkasan({ m }) {
  return <section><h2>{m.nama}</h2>
    <Baris label="Nama proyek"><input value={m.nama} onChange={(e) => ubah((m) => { m.nama = e.target.value }, 'nama')} /></Baris>
    <table><tbody>{[['Titik', m.titik.length], ['Batang', m.batang.length], ['Bidang', m.bidang.length], ['Beban', m.bebanTitik.length + m.bebanBatang.length + m.bebanBidang.length], ['Kombinasi', m.kombinasi.length]].map(([a, b]) => <tr key={a}><td>{a}</td><td>{b}</td></tr>)}</tbody></table>
    <p className="redup">{JARI ? 'Ketuk elemen di gambar untuk mengubah propertinya. Tekan "Pilih banyak" di baris atas untuk memilih beberapa sekaligus.' : 'Pilih elemen di gambar untuk mengubah propertinya. Seret untuk memilih beberapa sekaligus, atau tahan Shift sambil mengeklik.'}</p>
    <p className="redup">{JARI ? 'Cubit dua jari untuk memperbesar, seret satu jari untuk menggeser gambar.' : 'Roda tetikus untuk memperbesar, klik kanan sambil menyeret untuk menggeser gambar.'}</p></section>
}

const JUDUL = { parabola: 'Batang parabola', busur: 'Busur lingkaran', spline: 'Batang spline', batang: 'Gambar batang', bidang: 'Bidang kotak', segitiga: 'Bidang segitiga', jepit: 'Tumpuan jepit', sendi: 'Tumpuan sendi', rol: 'Tumpuan rol', jepitGeser: 'Tumpuan jepit geser', pegas: 'Tumpuan pegas', pegasPutar: 'Pegas putar', sendiDalam: 'Sendi dalam', sendiPlastis: 'Sendi plastis', bebanTitik: 'Beban titik', bebanMomen: 'Beban momen', bebanMerata: 'Beban merata', bebanLinear: 'Beban segitiga', bebanTrapesium: 'Beban trapesium', bebanSuhu: 'Beban suhu', bebanTepi: 'Beban tepi bidang', pindah: 'Pindahkan', salin: 'Salin', teks: 'Teks', dimensi: 'Garis ukuran', panah: 'Keterangan berpanah', catatan: 'Kotak catatan' }
const TARIK = 'Klik untuk arah ke bawah, atau tahan dan tarik ke arah yang diinginkan. Sudut dibulatkan 15°; tahan Alt untuk 1°.'
export const PETUNJUK = {
  parabola: 'Klik titik awal, titik akhir, lalu klik puncak lengkungannya.', busur: 'Klik titik awal, titik akhir, lalu klik satu titik di busurnya. Untuk setengah lingkaran, klik ketiga hanya menentukan sisi lengkungnya.', spline: 'Klik titik-titik yang dilewati. Klik dua kali di titik terakhir atau tekan Enter untuk selesai.',
  batang: 'Klik titik awal lalu titik akhir. Shift mengunci arah 45°. Esc atau klik kanan mengakhiri rangkaian.', bidang: 'Klik empat sudut bidang secara berurutan. Bentuknya boleh miring, asalkan tidak cekung.', segitiga: 'Klik tiga sudut segitiga. Bidang yang berbagi dua sudut dengan bidang lain langsung menyatu.',
  bebanTrapesium: 'Klik batang untuk beban sepanjang bentang. Tahan dan tarik sepanjang batang untuk beban sebagian, atau tarik menjauh dari batang untuk menentukan arahnya.',
  jepit: TARIK, sendi: TARIK, rol: TARIK + ' Rol menahan searah tarikan.', jepitGeser: TARIK, pegas: TARIK + ' Pegas bekerja searah tarikan.', pegasPutar: 'Klik titik atau batang.',
  sendiDalam: 'Klik batang di dekat ujung yang momennya dilepas. Klik lagi untuk membatalkan.',
  sendiPlastis: 'Klik batang di lokasi sendi. Dekat ujung berarti tepat di ujung. Klik lagi untuk menghapus.',
  bebanTitik: 'Klik titik atau batang untuk beban ke bawah, atau tahan dan tarik ke arah gayanya. Sudut dibulatkan 15°; tahan Alt untuk 1°.', bebanMomen: 'Klik titik atau batang.',
  bebanMerata: 'Klik batang untuk beban sepanjang bentang. Tahan dan tarik sepanjang batang untuk beban sebagian, atau tarik menjauh dari batang untuk menentukan arahnya.',
  bebanLinear: 'Tahan dan tarik sepanjang batang dari ujung q awal ke ujung q akhir. Klik saja berarti sepanjang bentang.', bebanSuhu: 'Klik batang.', bebanTepi: 'Klik tepi bidang, atau tahan dan tarik ke arah gayanya.',
  pindah: 'Klik titik acuan, lalu klik tujuannya.', salin: 'Klik titik acuan, lalu klik tujuannya. Bisa diulang untuk beberapa salinan.',
  teks: 'Klik tempat teks, lalu isi di panel ini.', catatan: 'Klik tempat kotak catatan, lalu isi di panel ini.', dimensi: 'Klik dua titik yang diukur, lalu klik letak garis ukurannya.', panah: 'Klik ujung panah, lalu klik tempat tulisannya.',
}
function Alat({ alat, m }) {
  const p = useToko((s) => s.param), kasus = useToko((s) => s.kasus), pilih = useToko((s) => s.pilih)
  const A = (k, label, satuan, x = {}) => <Baris label={label} satuan={satuan}><Angka nilai={p[k]} ubah={(v) => aturParam({ [k]: v })} {...x} /></Baris>
  const bagi = alat === 'bebanMerata' || alat === 'bebanLinear' || alat === 'bebanTrapesium', keBatang = bagi || alat === 'bebanSuhu'
  return <section><h2>{JUDUL[alat]}</h2><p className="redup">{PETUNJUK[alat]}</p>
    {alat.startsWith('beban') && <Baris label="Kasus beban"><Pilih nilai={kasus} ubah={(v) => atur({ kasus: v })} isi={m.kasus.map((k) => [k.id, k.nama])} /></Baris>}
    {alat === 'busur' && <Baris label="Bentuk"><Pilih nilai={p.jenisBusur} ubah={(v) => aturParam({ jenisBusur: v })} isi={[['tiga', 'Busur 3 titik'], ['setengah', 'Setengah lingkaran']]} /></Baris>}
    {['batang', 'parabola', 'busur', 'spline'].includes(alat) && <><Baris label="Penampang"><Pilih nilai={M.cari(m.penampang, p.penampang) ? p.penampang : m.penampang[0]?.id} ubah={(v) => aturParam({ penampang: v })} isi={m.penampang.map((x) => [x.id, x.nama])} /></Baris>
      {alat === 'batang' ? A('panjang', 'Panjang tetap', 'm', { kosong: true, min: 0.001 }) : A('segmen', 'Jumlah segmen lurus', '', { min: 2, maks: 100, bulat: true })}<Centang nilai={p.rangka} ubah={(v) => aturParam({ rangka: v })}>{alat === 'batang' ? 'Kedua ujung sendi (rangka batang)' : 'Kedua ujung sendi'}</Centang>{alat !== 'batang' && <p className="redup">Makin banyak segmen makin mendekati lengkungan sebenarnya; 16 segmen cukup untuk kebanyakan kasus.</p>}</>}
    {(alat === 'bidang' || alat === 'segitiga') && <>{A('tebal', 'Tebal', 'mm', { min: 0.1 })}
      <Baris label="Material"><Pilih nilai={p.materialBidang || (m.material.find((x) => x.jenis === 'beton') || m.material[0])?.id} ubah={(v) => aturParam({ materialBidang: v })} isi={m.material.map((x) => [x.id, x.nama])} /></Baris></>}
    {alat === 'pegas' && A('k', 'Kekakuan k', 'kN/m', { min: 0.001 })}{alat === 'pegasPutar' && A('kr', 'Kekakuan kθ', 'kN·m/rad', { min: 0.001 })}
    {alat === 'bebanTitik' && A('P', 'Besar gaya', 'kN', { min: 0 })}
    {alat === 'bebanMomen' && <>{A('M', 'Besar momen', 'kN·m', { min: 0 })}<Baris label="Arah putar"><Pilih nilai={p.putar} ubah={(v) => aturParam({ putar: v })} isi={[['lawan', '↺ Berlawanan jarum jam'], ['searah', '↻ Searah jarum jam']]} /></Baris></>}
    {(alat === 'bebanMerata' || alat === 'bebanTrapesium' || alat === 'bebanTepi') && A('q', 'Besar beban', 'kN/m', { min: 0 })}{alat === 'bebanTrapesium' && <>{A('naik', 'Panjang bagian naik', 'm', { min: 0 })}{A('turun', 'Panjang bagian turun', 'm', { min: 0 })}<p className="redup">Untuk beban pelat dua arah, bagian naik dan turunnya setengah bentang pendek pelat.</p></>}
    {alat === 'bebanLinear' && <>{A('q1', 'q awal', 'kN/m', { min: 0 })}{A('q2', 'q akhir', 'kN/m', { min: 0 })}</>}
    {bagi && <Baris label="Arah saat diklik"><Pilih nilai={p.arah} ubah={(v) => aturParam({ arah: v })} isi={Object.entries(ARAHB).map(([k, v]) => [k, v[2]])} /></Baris>}
    {alat === 'bebanSuhu' && <>{A('atas', 'Kenaikan sisi atas', '°C')}{A('bawah', 'Kenaikan sisi bawah', '°C')}</>}
    {keBatang && pilih.batang.length > 0 && <button className="tombol penuh" onClick={() => ubah((m) => bebanBatang(m, pilih.batang, alat, p, kasus))}>Pasang ke {pilih.batang.length} batang terpilih</button>}
    <button className="tombol penuh" onClick={() => atur({ alat: 'pilih' })}>Selesai</button></section>
}

function IsiBeban({ p, ubah: u }) {
  const A = (k, label, satuan, x = {}, awal) => <Baris label={label} satuan={satuan}><Angka nilai={p[k] ?? awal} ubah={(v) => u({ [k]: v })} {...x} /></Baris>, S = p.arah === 'S'
  return <>{(p.tipe === 'merata' || p.tipe === 'trapesium' || p.tipe === 'titik') && <Baris label="Arah"><Pilih nilai={p.arah} ubah={(v) => u({ arah: v, ...(v === 'S' ? { sudut: p.sudut ?? 0 } : {}) })} isi={p.tipe === 'titik' ? ARAH.filter((a) => a[0] !== 'YP') : ARAH} /></Baris>}
    {S && A('sudut', 'Sudut dari bawah', '°', { min: -180, maks: 180 })}
    {p.tipe === 'merata' && <><Baris label="q awal" satuan="kN/m"><Angka nilai={p.q1} ubah={(v) => u(p.q1 === p.q2 ? { q1: v, q2: v } : { q1: v })} /></Baris>{A('q2', 'q akhir', 'kN/m')}
      {A('dari', 'Mulai dari', '× L', { min: 0, maks: 1 }, 0)}{A('sampai', 'Sampai', '× L', { min: 0, maks: 1 }, 1)}</>}
    {p.tipe === 'trapesium' && <>{A('q', 'q puncak', 'kN/m')}{A('dari', 'Mulai dari', '× L', { min: 0, maks: 1 })}{A('c', 'Akhir bagian naik', '× L', { min: 0, maks: 1 })}{A('d', 'Awal bagian turun', '× L', { min: 0, maks: 1 })}{A('sampai', 'Sampai', '× L', { min: 0, maks: 1 })}</>}
    {p.tipe === 'titik' && <>{A('p', 'P', 'kN')}{A('a', 'Letak dari ujung i', '× L', { min: 0, maks: 1 })}</>}
    {p.tipe === 'momen' && <>{A('p', 'M (berlawanan jarum jam +)', 'kN·m')}{A('a', 'Letak dari ujung i', '× L', { min: 0, maks: 1 })}</>}
    {p.tipe === 'suhu' && <>{A('atas', 'Kenaikan sisi atas', '°C')}{A('bawah', 'Kenaikan sisi bawah', '°C')}</>}
    {(p.tipe === 'merata' || p.tipe === 'trapesium' || p.tipe === 'titik') && !S && <p className="redup">Nilai negatif berarti ke bawah atau ke kiri.</p>}</>
}

function Anotasi({ d }) {
  const a = d[0], S = (k, v, g) => ubah((m) => { for (const x of d) M.cari(m.anotasi, x.id)[k] = v }, g, true)
  return <section><h2>{d.length > 1 ? `${d.length} keterangan` : JUDUL[a.jenis]}</h2>
    <label className="tumpuk">{a.jenis === 'dimensi' ? 'Tulisan (kosong: panjang sebenarnya)' : 'Tulisan'}<textarea rows={a.jenis === 'catatan' ? 5 : 2} autoFocus={d.length === 1} value={a.teks || ''} onFocus={(e) => ['Teks', 'Catatan', 'Keterangan'].includes(e.target.value) && e.target.select()} onChange={(e) => S('teks', e.target.value, 'an' + a.id)} /></label>
    {a.jenis === 'dimensi' ? <Baris label="Jarak garis" satuan="m"><Angka nilai={a.jarak} ubah={(v) => S('jarak', v)} /></Baris> : <Baris label="Ukuran huruf" satuan="px"><Angka nilai={a.ukuran || 14} min={8} maks={60} ubah={(v) => S('ukuran', v)} /></Baris>}
    <button className="tombol merah penuh" onClick={() => { ubah((m) => { m.anotasi = m.anotasi.filter((x) => !d.some((y) => y.id === x.id)) }, null, true) }}>Hapus keterangan</button></section>
}

function Titik({ m, d }) {
  const S = (f) => ubah((m) => { for (const t of d) f(M.cari(m.titik, t.id)) }), t = d[0], satu = d.length === 1
  const beban = m.bebanTitik.filter((q) => d.some((t) => t.id === q.titik)), tump = sama(d, (t) => t.tumpuan || '')
  return <section><h2>{satu ? `Titik ${t.id}` : `${d.length} titik`}</h2>
    {satu && <><Baris label="X" satuan="m"><Angka nilai={t.x} ubah={(v) => ubah((m) => M.pindah(m, [t.id], v - t.x, 0))} /></Baris><Baris label="Y" satuan="m"><Angka nilai={t.y} ubah={(v) => ubah((m) => M.pindah(m, [t.id], 0, v - t.y))} /></Baris></>}
    <Baris label="Tumpuan"><Pilih nilai={tump ?? '?'} ubah={(v) => S((t) => { t.tumpuan = v })} isi={tump === undefined ? [['?', 'Beragam'], ...TUMPU] : TUMPU} /></Baris>
    {tump && <Baris label="Sudut dari bawah" satuan="°"><Angka nilai={sama(d, (t) => t.sudut || 0)} ubah={(v) => S((t) => { t.sudut = v })} /></Baris>}
    <details open={d.some((t) => Object.values(t.pegas || {}).some(Boolean) || t.massa)}><summary>Pegas dan massa</summary>
      {[['kx', 'kN/m', 'kx (mendatar)'], ['ky', 'kN/m', 'ky (tegak)'], ['k', 'kN/m', 'k miring'], ['kr', 'kN·m/rad', 'kθ (putar)'], ...(d.some((t) => t.pegas?.k) ? [['sudut', '°', 'Sudut k miring']] : [])].map(([k, s, l]) => <Baris key={k} label={l} satuan={s}><Angka min={k === 'sudut' ? -180 : 0} nilai={sama(d, (t) => t.pegas?.[k] || 0)} ubah={(v) => S((t) => { t.pegas = { ...t.pegas, [k]: v } })} /></Baris>)}
      <Baris label="Massa tambahan" satuan="ton"><Angka min={0} nilai={sama(d, (t) => t.massa || 0)} ubah={(v) => S((t) => { t.massa = v })} /></Baris></details>
    {beban.length > 0 && <Daftar judul="Beban titik">{beban.map((q) => <div className="kartu" key={q.id}><b>{namaKasus(m, q.kasus)}</b>{!satu && ` · ${q.titik}`}<button className="tutup" aria-label="Hapus beban" onClick={() => ubah((m) => { m.bebanTitik = m.bebanTitik.filter((x) => x.id !== q.id) })}>✕</button>
      {(q.fx || q.fy || !q.mz) && <BebanArah q={q} ubah={(f) => ubah((m) => { Object.assign(M.cari(m.bebanTitik, q.id), f) })} />}
      {!!q.mz && <Baris label="M (berlawanan jarum jam +)" satuan="kN·m"><Angka nilai={q.mz} ubah={(v) => ubah((m) => { M.cari(m.bebanTitik, q.id).mz = v })} /></Baris>}</div>)}</Daftar>}
  </section>
}
// Satu gaya dinyatakan sebagai besar dan sudut, bukan dua komponen terpisah.
function BebanArah({ q, ubah: u, satuan = 'kN', x = 'fx', y = 'fy' }) {
  const P = Math.hypot(q[x] || 0, q[y] || 0), a = P ? Math.round(sudutDari(q[x] || 0, q[y] || 0) * 1e4) / 1e4 : 0, set = (P, a) => { const v = vektor(a); u({ [x]: P * v[0], [y]: P * v[1] }) }
  return <><Baris label="Besar" satuan={satuan}><Angka nilai={Math.round(P * 1e9) / 1e9} min={0} ubah={(v) => set(v, a)} /></Baris><Baris label="Sudut dari bawah" satuan="°"><Angka nilai={a} min={-180} maks={180} ubah={(v) => set(P, v)} /></Baris></>
}
const Daftar = ({ judul, children }) => <><h3>{judul}</h3>{children}</>

function Batang({ m, d }) {
  const S = (f) => ubah((m) => { for (const t of d) f(M.cari(m.batang, t.id)) }), b = d[0], satu = d.length === 1, P = M.petaTitik(m)
  const pen = sama(d, (b) => b.penampang), beban = m.bebanBatang.filter((q) => d.some((b) => b.id === q.batang))
  const L = satu && Math.hypot(P[b.j].x - P[b.i].x, P[b.j].y - P[b.i].y)
  const lk = !satu && b.lengkung && d.every((x) => x.lengkung === b.lengkung)
  return <section><h2>{satu ? `Batang ${b.id}` : lk ? `Batang lengkung ${b.lengkung}` : `${d.length} batang`}</h2>
    {lk && <p className="redup">{d.length} segmen, panjang {nil(d.reduce((s, x) => s + Math.hypot(P[x.j].x - P[x.i].x, P[x.j].y - P[x.i].y), 0), 'm', 2)} {sat('m')}. Ctrl+klik untuk memilih satu segmen.</p>}
    {satu && <p className="redup">{b.i} → {b.j}, panjang {nil(L, 'm', 3)} {sat('m')}</p>}
    <Baris label="Penampang"><Pilih nilai={pen ?? '?'} ubah={(v) => S((b) => { b.penampang = v })} isi={[...(pen === undefined || !M.cari(m.penampang, pen) ? [[pen ?? '?', pen === undefined ? 'Beragam' : 'Belum dipilih']] : []), ...m.penampang.map((x) => [x.id, x.nama])]} /></Baris>
    <Centang nilai={sama(d, (b) => !!b.putar)} ubah={(v) => S((b) => { b.putar = v })}>Lentur sumbu lemah (putar 90°)</Centang>
    <Centang nilai={sama(d, (b) => !!b.lepasI)} ubah={(v) => S((b) => { b.lepasI = v })}>Sendi di ujung i{satu && ` (${b.i})`}</Centang>
    <Centang nilai={sama(d, (b) => !!b.lepasJ)} ubah={(v) => S((b) => { b.lepasJ = v })}>Sendi di ujung j{satu && ` (${b.j})`}</Centang>
    {satu && <button className="tombol penuh" onClick={() => ubah((m) => { const x = M.cari(m.batang, b.id), a = P[b.i], c = P[b.j]; M.tambahTitik(m, (a.x + c.x) / 2, (a.y + c.y) / 2); return x })}>Bagi dua batang</button>}
    {satu && <Parameter b={b} fisik={[b.id]} />}
    <h3>Sendi plastis</h3>
    {satu && (b.sendi || []).map((h, i) => <div className="kartu" key={i}><b>Sendi {i + 1}</b><button className="tutup" aria-label="Hapus sendi" onClick={() => S((b) => { b.sendi.splice(i, 1) })}>✕</button>
      {[['pos', 'Letak', '× L', { min: 0, maks: 1 }, 0], ['Mp', 'Mp', 'kN·m', { min: 0, kosong: true }, null], ['alfa', 'Pengerasan', '× 6EI/L', { min: 0, maks: 1 }, 0], ['IO', 'Batas IO', 'rad', { min: 0 }, 0.005], ['LS', 'Batas LS', 'rad', { min: 0 }, 0.015], ['CP', 'Batas CP', 'rad', { min: 0 }, 0.025]].map(([k, l, s, x, aw]) =>
        <Baris key={k} label={l} satuan={s}><Angka nilai={h[k] ?? aw} {...x} ubah={(v) => S((b) => { b.sendi[i][k] = v })} /></Baris>)}
      <p className="redup">Mp kosong: dihitung dari penampang pada gaya aksial beban tetap.</p></div>)}
    <div className="dua"><button className="tombol" onClick={() => S((b) => { b.sendi = [{ pos: 0 }, { pos: 1 }] })}>Pasang di kedua ujung</button><button className="tombol" onClick={() => S((b) => { b.sendi = [] })} disabled={!d.some((b) => b.sendi?.length)}>Hapus sendi</button></div>
    {beban.length > 0 && <Daftar judul="Beban batang">{beban.map((q) => <div className="kartu" key={q.id}><b>{{ merata: 'Merata', trapesium: 'Trapesium', titik: 'Terpusat', momen: 'Momen', suhu: 'Suhu' }[q.tipe]}</b> · {namaKasus(m, q.kasus)}{!satu && ` · ${q.batang}`}<button className="tutup" aria-label="Hapus beban" onClick={() => ubah((m) => { m.bebanBatang = m.bebanBatang.filter((x) => x.id !== q.id) })}>✕</button>
      <IsiBeban p={{ ...q, dari: q.a, sampai: q.b, q2: q.q2 ?? q.q1 }} ubah={(u) => ubah((m) => { const x = M.cari(m.bebanBatang, q.id); const { dari, sampai, ...l } = u; Object.assign(x, l); if (dari !== undefined) x.a = dari; if (sampai !== undefined) x.b = sampai
        if (x.tipe === 'merata' && x.b <= x.a) throw new Error('Ujung beban harus lebih jauh daripada awalnya.') })} /></div>)}</Daftar>}
  </section>
}

function Bidang({ m, d }) {
  const S = (f) => ubah((m) => { for (const t of d) f(M.cari(m.bidang, t.id)) }), b = d[0], satu = d.length === 1
  const A = (k, l, s, x) => <Baris label={l} satuan={s}><Angka nilai={sama(d, (b) => b[k])} ubah={(v) => S((b) => { b[k] = v })} {...x} /></Baris>
  const N = (k, l) => <Baris label={l} satuan="elemen"><Angka nilai={sama(d, (b) => b[k])} min={1} maks={40} bulat ubah={(v) => ubah((m) => { for (const t of d) { const b = M.cari(m.bidang, t.id); b[k] = v; if (b.titik.length === 3) b.nx = b.ny = v } for (const t of d) M.samakanJaring(m, t.id, false, k) })} /></Baris>
  const beban = m.bebanBidang.filter((q) => d.some((b) => b.id === q.bidang))
  return <section><h2>{satu ? `Bidang ${b.id}` : `${d.length} bidang`}</h2>
    <Baris label="Material"><Pilih nilai={sama(d, (b) => b.material)} ubah={(v) => S((b) => { b.material = v })} isi={m.material.map((x) => [x.id, x.nama])} /></Baris>
    {A('tebal', 'Tebal', 'mm', { min: 0.1 })}
    {d.some((b) => b.titik.length === 4) && <Baris label="Elemen"><Pilih nilai={sama(d, (b) => b.elemen)} ubah={(v) => S((b) => { b.elemen = v })} isi={[['Q4', 'Segi empat bilinear (Q4)'], ['CST', 'Segitiga (CST)']]} /></Baris>}
    <Baris label="Kondisi"><Pilih nilai={sama(d, (b) => b.kondisi)} ubah={(v) => S((b) => { b.kondisi = v })} isi={[['tegangan', 'Tegangan bidang'], ['regangan', 'Regangan bidang']]} /></Baris>
    {N('nx', d.every((b) => b.titik.length === 3) ? 'Pembagian tiap sisi' : 'Pembagian sisi 1')}{d.some((b) => b.titik.length === 4) && N('ny', 'Pembagian sisi 2')}{m.bidang.length > 1 && <p className="redup">Bidang lain yang berbagi sisi ikut dibagi sama supaya jaringnya menyatu.</p>}
    {A('faktorE', 'Faktor kekakuan', '×', { min: 0.01, maks: 2 })}
    {satu && <><h3>Tepi ditumpu sendi</h3>{b.titik.map((t, i) => <Centang key={i} nilai={b.tumpuTepi?.[i]} ubah={(v) => S((b) => { b.tumpuTepi = b.titik.map((_, k) => (k === i ? v : !!b.tumpuTepi?.[k])) })}>Tepi {i + 1} ({t}–{b.titik[(i + 1) % b.titik.length]})</Centang>)}</>}
    {beban.length > 0 && <Daftar judul="Beban tepi">{beban.map((q) => <div className="kartu" key={q.id}><b>{namaKasus(m, q.kasus)}</b> · tepi {q.tepi + 1}<button className="tutup" aria-label="Hapus beban" onClick={() => ubah((m) => { m.bebanBidang = m.bebanBidang.filter((x) => x.id !== q.id) })}>✕</button>
      <BebanArah q={q} x="qx" y="qy" satuan="kN/m" ubah={(f) => ubah((m) => { Object.assign(M.cari(m.bebanBidang, q.id), f) })} /></div>)}</Daftar>}
    <p className="redup">Batang tersambung ke bidang hanya di titik jaring yang berimpit, dan sambungannya tidak menyalurkan momen.</p></section>
}

function Gandakan({ pilih }) {
  const [g, setG] = useState({ dx: 5, dy: 0, n: 1 })
  return <section><details><summary>Gandakan</summary>
    <Baris label="Jarak X" satuan="m"><Angka nilai={g.dx} ubah={(v) => setG({ ...g, dx: v })} /></Baris><Baris label="Jarak Y" satuan="m"><Angka nilai={g.dy} ubah={(v) => setG({ ...g, dy: v })} /></Baris>
    <Baris label="Jumlah" satuan="kali"><Angka nilai={g.n} min={1} maks={50} bulat ubah={(v) => setG({ ...g, n: v })} /></Baris>
    <button className="tombol penuh" onClick={() => { if (!g.dx && !g.dy) return pesan('Isi jarak penggandaan.', true); const h = ubah((m) => M.gandakan(m, ambil().pilih, g.dx, g.dy, g.n)); if (h) atur({ pilih: h }) }}>Gandakan</button></details></section>
}
