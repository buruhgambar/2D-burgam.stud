// Pilihan, hasil, dan gambar skematis sambungan baja di tiap ujung batang.
import * as M from './model.js'
import { ambil, hitungDesain, ubah } from './toko.js'
import { Angka, Baris, Pilih } from './komponen.jsx'
import { fmt } from './format.js'
import { warnaRasio } from './Gambar.jsx'

const JENIS = [['', 'Tidak dihitung'], ['sirip', 'Geser: pelat sirip'], ['momen', 'Momen: pelat sayap baut'], ['buhul', 'Pelat buhul'], ['landas', 'Pelat landas']]
const BAUT = [['', 'Bawaan'], ...[16, 20, 22, 24, 27, 30, 36].map((d) => [d, 'M' + d])], MUTU = [['', 'Bawaan'], ...['A307', 'A325-N', 'A325-X', 'A490-N', 'A490-X'].map((x) => [x, x])]
const ISI = {
  sirip: [['n', 'Jumlah baut', '', true], ['tp', 'Tebal pelat', 'mm'], ['a', 'Jarak las ke baut', 'mm']],
  momen: [['n', 'Baris baut tiap sayap', '', true], ['tp', 'Tebal pelat sayap', 'mm']],
  buhul: [['n', 'Baut tiap baris', '', true], ['tp', 'Tebal pelat', 'mm'], ['Lb', 'Panjang bebas pelat', 'mm'], ['kaki', 'Kaki las', 'mm'], ['Llas', 'Panjang las', 'mm']],
  landas: [['N', 'Panjang pelat N', 'mm'], ['B', 'Lebar pelat B', 'mm'], ['tp', 'Tebal pelat', 'mm'], ['n', 'Angkur tiap sisi', '', true]],
}
const NAMA = Object.fromEntries(JENIS)

export default function Sambungan({ h, m, sibuk, Periksa }) {
  if (h.jenis !== 'baja') return null
  const ujung = [[h.fisik[0], null], [h.fisik.at(-1), null]].map(([id], k) => {          // ujung bebas dari rangkaian batang segaris
    const b = M.cari(m.batang, id)
    if (h.fisik.length === 1) return [b, k ? 'j' : 'i']
    const n = M.cari(m.batang, k ? h.fisik.at(-2) : h.fisik[1])
    return [b, b.i === n.i || b.i === n.j ? 'j' : 'i']
  })
  const S = (b, u, isi) => { ubah((m) => { const x = M.cari(m.batang, b.id); x.sambungan = { ...x.sambungan, [u]: isi } }, null, true); if (ambil().desain) hitungDesain() }
  return <section><h3>Sambungan</h3>{ujung.map(([b, u]) => {
    const par = b.sambungan?.[u] || {}, r = h.sambungan?.[`${b.id}:${u}`]
    return <div className="kartu" key={b.id + u}><b>Ujung di titik {b[u]}</b>
      <Baris label="Jenis"><Pilih nilai={par.jenis || ''} disabled={sibuk} ubah={(v) => S(b, u, v ? { jenis: v } : undefined)} isi={JENIS} /></Baris>
      {r && par.jenis === r.jenis && <>
        <p className={r.status === 'aman' ? 'bagus' : 'salah'}>{r.rasio === null ? r.catatan[0] : <>{r.status === 'aman' ? 'Aman' : 'Tidak aman'}, rasio <span style={{ color: warnaRasio(r) }}>{r.rasio >= 99 ? '> 99' : fmt(r.rasio, 3)}</span></>}</p>
        {r.ukuran && <><Skema j={r.jenis} u={r.ukuran} /><p>{uraian(r)}</p></>}
        {r.rasio !== null && r.catatan.map((c) => <p key={c} className="redup">{c}</p>)}
        {r.cek.length > 0 && <details><summary>Pemeriksaan</summary>{r.cek.map((c) => <Periksa key={c.nama} c={c} />)}</details>}</>}
      {par.jenis && <details><summary>Ukuran (kosong: otomatis)</summary>
        {par.jenis === 'buhul' && <Baris label="Alat sambung"><Pilih nilai={par.alat || 'baut'} ubah={(v) => S(b, u, { ...par, alat: v })} isi={[['baut', 'Baut'], ['las', 'Las sudut']]} /></Baris>}
        {par.alat !== 'las' && <Baris label={par.jenis === 'landas' ? 'Angkur' : 'Baut'}><Pilih nilai={par.d || ''} ubah={(v) => S(b, u, { ...par, d: v ? +v : null })} isi={BAUT} /></Baris>}
        {par.alat !== 'las' && par.jenis !== 'landas' && <Baris label="Mutu baut"><Pilih nilai={par.mutu || ''} ubah={(v) => S(b, u, { ...par, mutu: v || null })} isi={MUTU} /></Baris>}
        {ISI[par.jenis].filter(([k]) => (par.jenis !== 'buhul' ? true : par.alat === 'las' ? k !== 'n' : !['kaki', 'Llas'].includes(k))).map(([k, l, s, bulat]) => <Baris key={k} label={l} satuan={s}><Angka nilai={par[k] ?? null} kosong min={1} bulat={bulat} disabled={sibuk} ubah={(v) => S(b, u, { ...par, [k]: v })} /></Baris>)}</details>}</div>
  })}</section>
}

const f0 = (v) => fmt(v, 0)
export function uraian({ jenis, ukuran: u }) {
  if (jenis === 'sirip') return `Pelat ${f0(u.lebar)}×${f0(u.hp)}×${f0(u.tp)} mm, ${u.n} baut M${u.d} ${u.mutu} jarak ${f0(u.s)} mm, tepi ${f0(u.le)} mm, las sudut ${f0(u.las)} mm dua sisi.`
  if (jenis === 'momen') return `Pelat sayap atas dan bawah ${f0(u.bp)}×${f0(u.panjang)}×${f0(u.tp)} mm, masing-masing 2×${u.n} baut M${u.d} ${u.mutu} jarak ${f0(u.s)} mm, dilas tumpul penuh ke kolom. Badan: pelat ${f0(u.badan.hp)}×${f0(u.badan.tp)} mm dengan ${u.badan.n} baut M${u.badan.d}.${u.kolom?.kaku ? ` Pengaku kolom ${f0(u.kolom.kaku.b)}×${f0(u.kolom.kaku.t)} mm.` : ''}${u.kolom?.ganda ? ` Pelat pengganda badan ${f0(u.kolom.ganda)} mm.` : ''}`
  if (jenis === 'buhul') return u.las ? `Pelat ${f0(u.tp)} mm, las sudut ${f0(u.kaki)} mm, ${u.garis} garis sepanjang ${f0(u.Llas)} mm.` : `Pelat ${f0(u.tp)} mm, ${u.garis}×${u.n} baut M${u.d} ${u.mutu} jarak ${f0(u.s)} mm, tepi ${f0(u.le)} mm.`
  return `Pelat ${f0(u.N)}×${f0(u.B)}×${f0(u.tp)} mm, ${2 * u.n} angkur M${u.d}, ${f0(u.lb)} mm dari tepi pelat.`
}

// Gambar skematis berskala; satuan mm.
export function Skema({ j, u }) {
  const g = [], B = (x, y, k) => g.push(<circle key={'b' + k} cx={x} cy={y} r={u.d / 2} fill="var(--g-latar)" stroke="var(--seri2)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />)
  const K = (x, y, w, h, k, isi = 'var(--p-baja)') => g.push(<rect key={k} x={x} y={y} width={w} height={h} fill={isi} stroke="var(--g-str)" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />)
  let k = [0, 0, 100, 100]
  if (j === 'sirip') {
    const h = u.hp * 1.35
    K(-60, -h * 0.75, 60, h * 1.5, 'kolom', 'var(--g-isi)'); K(12, -h / 2, u.lebar + 140, h, 'balok', 'var(--g-latar)'); K(0, -u.hp / 2, u.lebar, u.hp, 'pelat')
    for (let i = 0; i < u.n; i++) B(u.a, -((u.n - 1) * u.s) / 2 + i * u.s, i)
    k = [-60, -h * 0.75, u.lebar + 212, h * 1.5]
  } else if (j === 'momen') {
    const d = u.badan.hp * 1.25 + 60, L = u.panjang + 120, kd = u.kolom?.d || 200
    K(-kd, -d * 0.85, kd, d * 1.7, 'kolom', 'var(--g-isi)'); K(12, -d / 2, L, d, 'balok', 'var(--g-latar)')
    g.push(<path key="s" d={`M12,${-d / 2 + 14}H${L + 12}M12,${d / 2 - 14}H${L + 12}`} stroke="var(--g-str)" vectorEffect="non-scaling-stroke" />)
    if (u.kolom?.kaku) for (const y of [-d / 2, d / 2]) K(-kd + (u.kolom.tf || 10), y - u.kolom.kaku.t / 2, kd - 2 * (u.kolom.tf || 10), u.kolom.kaku.t, 'k' + y, 'var(--seri3)')
    K(0, -d / 2 - u.tp, u.panjang, u.tp, 'pa'); K(0, d / 2, u.panjang, u.tp, 'pb'); K(0, -u.badan.hp / 2, u.badan.lebar, u.badan.hp, 'badan')
    for (let i = 0; i < u.badan.n; i++) B(u.badan.a, -((u.badan.n - 1) * u.badan.s) / 2 + i * u.badan.s, i)
    for (let i = 0; i < u.n; i++) for (const y of [-1, 1]) g.push(<line key={`f${i}${y}`} x1={u.a + i * u.s} x2={u.a + i * u.s} y1={y * (d / 2 - 22)} y2={y * (d / 2 + u.tp + 12)} stroke="var(--seri2)" strokeWidth="3" vectorEffect="non-scaling-stroke" />)
    k = [-kd, -d * 0.85, kd + L + 12, d * 1.7]
  } else if (j === 'buhul') {
    const L = u.las ? u.Llas : (u.n - 1) * u.s + 2 * u.le, h = u.tinggi, w = h + L * 1.15
    g.push(<path key="p" d={`M${-L * 0.6},${-w / 2}H${L * 0.35}L${L},${-h * 0.62}V${h * 0.62}L${L * 0.35},${w / 2}H${-L * 0.6}Z`} fill="var(--p-baja)" stroke="var(--g-str)" vectorEffect="non-scaling-stroke" />)
    K(0, -h / 2, L + 160, h, 'batang', 'var(--g-latar)')
    if (u.las) g.push(<path key="l" d={`M0,${-h / 2}H${L}M0,${h / 2}H${L}`} stroke="var(--seri2)" strokeWidth="4" vectorEffect="non-scaling-stroke" />)
    else for (let i = 0; i < u.n; i++) for (let q = 0; q < u.garis; q++) B(u.le + i * u.s, u.garis === 2 ? (q - 0.5) * u.s : 0, `${i}-${q}`)
    k = [-L * 0.6, -w / 2, L * 1.6 + 160, w]
  } else {
    K(-u.N / 2, -u.B / 2, u.N, u.B, 'pelat')
    const d = u.kolomD, b = u.kolomB, t = Math.max(8, d * 0.05)
    g.push(<path key="k" d={`M${-d / 2},${-b / 2}h${t}v${b / 2 - t / 2}h${d - 2 * t}v${-(b / 2 - t / 2)}h${t}v${b}h${-t}v${-(b / 2 - t / 2)}h${-(d - 2 * t)}v${b / 2 - t / 2}h${-t}Z`} fill="var(--g-latar)" stroke="var(--g-str)" vectorEffect="non-scaling-stroke" />)
    for (const x of [-1, 1]) for (let i = 0; i < u.n; i++) B(x * (u.N / 2 - u.lb), u.n > 1 ? -(u.B / 2 - u.lb) + (i * (u.B - 2 * u.lb)) / (u.n - 1) : 0, `${x}${i}`)
    k = [-u.N / 2, -u.B / 2, u.N, u.B]
  }
  const p = Math.max(k[2], k[3]) * 0.05
  return <svg className="pratinjau skema" viewBox={`${k[0] - p} ${k[1] - p} ${k[2] + 2 * p} ${k[3] + 2 * p}`} role="img" aria-label={NAMA[j]}>{g}</svg>
}
