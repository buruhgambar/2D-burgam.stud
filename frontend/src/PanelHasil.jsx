import { useEffect, useMemo, useRef, useState } from 'react'
import { atur, aturTampil, mintaBerkas, pesan, useToko } from './toko.js'
import { ekstremBatang, teganganBatang } from './tegangan.js'
import { ambilSet, daftarSumber, ekstrem, SATUAN, TINGKAT } from './hasil.js'
import { Dialog, Pilih, unduh, namaBerkas } from './komponen.jsx'
import Grafik, { TombolGambar } from './Grafik.jsx'
import { fmt, ringkas } from './format.js'
import { ke, nil, sat } from './satuan.js'

export const namaSumber = (h, m, k) => daftarSumber(h, m).flatMap((g) => g.isi).find((x) => x[0] === k)?.[1] || ''
const NAMA = { N: 'Aksial N', V: 'Geser V', M: 'Momen M' }

// Selama animasi angka di panel cukup diperbarui lima kali per detik, supaya gambarnya tetap mulus.
function useTenang(t) {
  const [v, setV] = useState(t), akhir = useRef(0), baru = useRef(t)
  baru.current = t
  useEffect(() => {
    const sisa = t.animasi ? Math.max(0, 200 - (performance.now() - akhir.current)) : 0
    if (!sisa) { akhir.current = performance.now(); setV(t); return }
    const id = setTimeout(() => { akhir.current = performance.now(); setV(baru.current) }, sisa)
    return () => clearTimeout(id)
  }, [t])
  return t.animasi ? v : t
}
export default function PanelHasil() {
  const h = useToko((s) => s.hasil), t = useTenang(useToko((s) => s.tampil)), m = useToko((s) => s.model), pilih = useToko((s) => s.pilih)
  const set = useMemo(() => ambilSet(h, t), [h, t.sumber, t.langkah]), s = t.sumber.split('|')[0]
  if (!set) return <aside className="panel kanan" />
  const u = Object.entries(set.titik).reduce((p, [k, v]) => { const d = Math.hypot(v[0], v[1]); return d > p.d ? { d, k, v } : p }, { d: 0 })
  const lendut = set.jenis !== 'selubung' && Object.entries(set.batang).reduce((p, [k, b]) => { b.dx?.forEach((x, i) => { const d = Math.hypot(x, b.dy[i]); if (d > p.d) p = { d, k, s: b.s[i] } }); return p }, { d: u.d, titik: u.k })
  const R = Object.entries(set.reaksi || {})
  return <aside className="panel kanan" aria-label="Hasil">
    <section><h2>{namaSumber(h, m, t.sumber)}</h2>
      {s === 'pushover' && <Pushover h={h.pushover} t={t} m={m} />}{s === 'riwayat' && <Riwayat h={h.riwayat} t={t} m={m} pilih={pilih} />}{s === 'modal' && <Modal h={h.modal} i={+t.sumber.split('|')[1]} />}
      {s === 'spektrum' && <><table><tbody><tr><td>Gaya geser dasar</td><td>{nil(h.spektrum.V, 'kN', 1)} <em>{sat('kN')}</em></td></tr>{h.spektrum.statik && <><tr><td>Geser statik ekuivalen</td><td>{nil(h.spektrum.statik.V, 'kN', 1)} <em>{sat('kN')}</em><br /><em>Cs = {fmt(h.spektrum.statik.Cs, 4)}, T = {fmt(h.spektrum.statik.T, 3)} s</em></td></tr><tr><td>Faktor skala gaya</td><td>{fmt(h.spektrum.skala, 3)}</td></tr></>}<tr><td>Partisipasi massa</td><td>{fmt(h.spektrum.massaIkut * 100, 1)} <em>%</em></td></tr><tr><td>Gabungan ragam</td><td>{h.spektrum.gabung}</td></tr></tbody></table><p className="redup">Semua nilai berupa besaran maksimum tanpa tanda. Faktor skala berlaku untuk gaya dan tegangan, bukan perpindahan.</p></>}
      {set.jenis !== 'ragam' && Object.values(set.batang).some((b) => b.M || b.Mmaks) && <table><thead><tr><th>Terbesar</th><th>Maks</th><th>Min</th></tr></thead><tbody>{['N', 'V', 'M'].map((q) => { const e = ekstrem(set, q), b = q === 'N'; const [a, c] = b ? [e.min, e.maks] : [e.maks, e.min]; return <tr key={q}><td>{NAMA[q]} <em>{sat(SATUAN[q])}</em></td>{[a, c].map((x, i) => <td key={i} title={x && `Batang ${x.b}, s = ${nil(x.s, 'm', 3)} ${sat('m')}`}>{x ? nil(b ? -x.v : x.v, SATUAN[q], 2) : '–'}<br /><em>{x?.b}</em></td>)}</tr> })}</tbody></table>}
      {set.jenis !== 'ragam' && lendut && lendut.d > 0 && <table><tbody><tr><td>Lendutan terbesar</td><td>{nil(lendut.d * 1000, 'mm', 3)} <em>{sat('mm')}</em><br /><em>{lendut.titik ? `titik ${lendut.titik}` : `${lendut.k}, s = ${nil(lendut.s, 'm', 2)} ${sat('m')}`}</em></td></tr></tbody></table>}
      <TeganganBatang m={m} h={h} set={set} />
      <p className="redup">N positif berarti tekan. M positif berarti sisi bawah atau kanan batang tertarik (dari ujung i ke j).</p></section>
    {pilih.batang.length > 0 && pilih.batang.slice(0, 3).map((b) => set.batang[b] && <RincianBatang key={b} id={b} r={set.batang[b]} jenis={set.jenis} />)}
    {pilih.titik.length > 0 && set.jenis !== 'selubung' && <section><h3>Titik terpilih</h3><table><thead><tr><th /><th>ux ({sat('mm')})</th><th>uy ({sat('mm')})</th><th>θ (mrad)</th></tr></thead><tbody>{pilih.titik.slice(0, 12).map((k) => set.titik[k] && <tr key={k}><td>{k}</td>{set.titik[k].map((v, i) => <td key={i}>{i < 2 ? nil(v * 1000, 'mm', 3) : fmt(v * 1000, 3)}</td>)}</tr>)}</tbody></table></section>}
    {set.bidang && Object.entries(set.bidang).map(([k, b]) => b.potong && <section key={k}><h3>Gaya dinding {k}</h3><table><thead><tr><th>Potongan</th><th>N ({sat('kN')})</th><th>V ({sat('kN')})</th><th>M ({sat('kN·m')})</th></tr></thead><tbody>{[0, Math.floor(b.potong.length / 2), b.potong.length - 1].filter((v, i, a) => a.indexOf(v) === i).map((i) => <tr key={i}><td>y = {nil(Math.min(b.potong[i].p[1], b.potong[i].q[1]), 'm', 2)}</td>{['N', 'V', 'M'].map((q) => <td key={q}>{nil(b.potong[i][q] * (q === 'N' ? -1 : 1), SATUAN[q], 1)}</td>)}</tr>)}</tbody></table></section>)}
    {set.rentangReaksi && <section><h3>Reaksi (terbesar dan terkecil)</h3><table><thead><tr><th>Titik</th><th>Fx ({sat('kN')})</th><th>Fy ({sat('kN')})</th><th>M ({sat('kN·m')})</th></tr></thead><tbody>{Object.entries(set.rentangReaksi).filter(([k]) => !k.includes('#')).map(([k, [a, b]]) => <tr key={k}><td>{k}</td>{a.map((v, i) => <td key={i}>{nil(v, i < 2 ? 'kN' : 'kN·m', 1)}<br />{nil(b[i], i < 2 ? 'kN' : 'kN·m', 1)}</td>)}</tr>)}</tbody></table><p className="redup">Kombinasi ini memuat respons spektrum, jadi hasilnya berupa rentang: bagian statik ditambah dan dikurangi spektrum.</p></section>}
    {R.length > 0 && set.jenis !== 'ragam' && <section><h3>Reaksi</h3><table><thead><tr><th>Titik</th><th>Fx ({sat('kN')})</th><th>Fy ({sat('kN')})</th><th>M ({sat('kN·m')})</th></tr></thead><tbody>{R.filter(([k]) => !k.includes('#')).map(([k, r]) => <tr key={k}><td>{k}</td>{r.map((v, i) => <td key={i}>{nil(v, i < 2 ? 'kN' : 'kN·m', 2)}</td>)}</tr>)}{R.some(([k]) => k.includes('#')) && set.jenis === 'statik' && <tr><td>Tepi bidang, titik jaring lain</td>{[0, 1].map((i) => <td key={i}>{nil(R.filter(([k]) => k.includes('#')).reduce((p, [, r]) => p + r[i], 0), 'kN', 2)}</td>)}<td /></tr>}{R.length > 1 && set.jenis === 'statik' && <tr className="jumlah"><td>Jumlah</td>{[0, 1].map((i) => <td key={i}>{nil(R.reduce((p, [, r]) => p + r[i], 0), 'kN', 2)}</td>)}<td /></tr>}</tbody></table></section>}
    <section><h3>Pemeriksaan</h3><table><tbody><tr><td title="Setiap kasus beban dihitung dua kali dengan program terpisah">Selisih NumPy dan OpenSeesPy</td><td>{fmt(h.cek.beda * 100, 4)} <em>%</em></td></tr><tr><td>Sisa keseimbangan gaya</td><td>{fmt(h.cek.seimbang * 100, 4)} <em>%</em></td></tr></tbody></table></section>
  </aside>
}

const TEG = [[6, 'σ'], [7, 'τ'], [5, 'von Mises']]
function TeganganBatang({ m, h, set }) {
  const t = useMemo(() => teganganBatang(m, h.sifatBatang, set), [m, h, set])
  if (!t || !Object.keys(t).length) return null
  return <table><thead><tr><th>Tegangan batang</th><th>Maks</th><th>Min</th></tr></thead><tbody>{TEG.map(([k, n]) => { const e = ekstremBatang(t, k); return <tr key={k}><td>{n} <em>{sat('MPa')}</em></td>{[e.maks, k === 5 ? null : e.min].map((x, i) => <td key={i} title={x ? `Batang ${x.b}, s = ${nil(x.s, 'm', 3)} ${sat('m')}` : undefined}>{x ? nil(x.v, 'MPa', 2) : '–'}<br /><em>{x?.b}</em></td>)}</tr> })}</tbody></table>
}

function RincianBatang({ id, r, jenis }) {
  if (jenis === 'selubung' || !r.M) return null
  return <section><h3>Batang {id}</h3><table><thead><tr><th>s ({sat('m')})</th><th>N</th><th>V</th><th>M</th></tr></thead><tbody>{[0, 0.25, 0.5, 0.75, 1].map((f) => { const L = r.s.at(-1); let i = r.s.findIndex((s) => s >= f * L - 1e-6); if (f === 1) i = r.s.length - 1; return <tr key={f}><td>{nil(r.s[i], 'm', 2)}</td><td>{nil(-r.N[i], 'kN', 1)}</td><td>{nil(r.V[i], 'kN', 1)}</td><td>{nil(r.M[i], 'kN·m', 1)}</td></tr> })}</tbody></table>
    {r.puncak && <p>M maks {nil(r.puncak.Mmaks[1], 'kN·m', 2)} {sat('kN·m')} di {nil(r.puncak.Mmaks[0], 'm', 2)} {sat('m')}; min {nil(r.puncak.Mmin[1], 'kN·m', 2)} {sat('kN·m')} di {nil(r.puncak.Mmin[0], 'm', 2)} {sat('m')}</p>}</section>
}
const Perbesar = ({ judul, g }) => { const [b, setB] = useState(false); return <div className="kotak-grafik"><Grafik {...g} /><button className="tombol kecil" onClick={() => setB(true)}>Perbesar</button><TombolGambar nama={judul} />{b && <Dialog judul={judul} tutup={() => setB(false)} lebar={960}><div className="kotak-grafik"><Grafik {...g} w={900} h={480} /><TombolGambar nama={judul} /></div></Dialog>}</div> }
const csv = (kepala, baris) => '\ufeff' + [kepala, ...baris].map((b) => b.map((x) => (typeof x === 'number' ? String(+x.toPrecision(8)).replace('.', ',') : `"${String(x).replace(/"/g, '""')}"`)).join(';')).join('\r\n')

function Pushover({ h, t, m }) {
  const k = h.langkah[Math.min(t.langkah, h.langkah.length - 1)], i = k.i
  return <><Perbesar judul="Kurva pushover" g={{ x: `Perpindahan ${h.titik} (mm)`, y: 'Faktor beban λ', seri: [{ x: h.u.map((x) => ke(x, 'mm')), y: h.lam }], tanda: [...h.urutan.map((u, n) => ({ x: ke(h.u[u.langkah], 'mm'), y: h.lam[u.langkah], r: 3.5, warna: 'var(--seri3)', judul: `Sendi ke-${n + 1}: ${h.sendi[u.sendi].batang}` })), { x: ke(h.u[i], 'mm'), y: h.lam[i], judul: 'Langkah ditampilkan' }], klik: (n) => aturTampil({ langkah: h.langkah.reduce((p, q, j) => (Math.abs(q.i - n) < Math.abs(h.langkah[p].i - n) ? j : p), 0) }) }} />
    <table><tbody><tr><td>λ maksimum</td><td><b>{fmt(h.lamMaks, 4)}</b></td></tr><tr><td>λ langkah ini</td><td>{fmt(h.lam[i], 4)}</td></tr><tr><td>Perpindahan</td><td>{nil(h.u[i], 'mm', 2)} <em>{sat('mm')}</em></td></tr><tr><td>Gaya dorong {h.gayaDasar}</td><td>{nil(h.gaya[i], 'kN', 1)} <em>{sat('kN')}</em></td></tr></tbody></table>
    {h.pola && <p className="redup">Pola dorong otomatis, jadi λ = V/W.</p>}
    {h.berhenti && <p className="salah">{h.berhenti}</p>}
    {h.urutan.length > 0 && <><h3>Urutan sendi plastis</h3><table><thead><tr><th>#</th><th>Lokasi</th><th>λ</th><th>Mp ({sat('kN·m')})</th></tr></thead><tbody>{h.urutan.map((u, n) => { const s = h.sendi[u.sendi]; return <tr key={n}><td>{n + 1}</td><td>{s.batang}, {fmt(s.pos, 2)}L</td><td>{fmt(u.lam, 4)}</td><td>{nil(s.Mp, 'kN·m', 1)}</td></tr> })}</tbody></table></>}
    <button className="tombol kecil" onClick={() => unduh(namaBerkas(m.nama) + ' - pushover.csv', csv(['Langkah', `Perpindahan (${sat('mm')})`, 'Lambda', `Gaya dorong (${sat('kN')})`], h.u.map((u, n) => [n, ke(u, 'mm'), h.lam[n], ke(h.gaya[n], 'kN')])), 'text/csv')}>Unduh CSV</button></>
}
function Riwayat({ h, t, m, pilih }) {
  const d = h.arah === 'x' ? 0 : 1, b = h.bingkai[Math.min(t.langkah, h.bingkai.length - 1)]
  const atas = Object.entries(h.maks).reduce((p, [k, v]) => (v[d] > (p?.[1][d] ?? -1) ? [k, v] : p), null)[0], titik = h.u[pilih.titik[0]] ? pilih.titik[0] : atas
  let i = h.t.findIndex((x) => x >= b.t - 1e-9)
  if (i < 0) i = h.t.length - 1
  const satu = sat('mm') + sat('kN'), U = useMemo(() => h.u[titik][d].map((x) => ke(x, 'mm')), [h, titik, d, satu]), V = useMemo(() => h.V.map((x) => ke(x, 'kN')), [h, satu])
  return <><p>Titik {titik}, arah {h.arah.toUpperCase()}</p><Perbesar judul={`Riwayat perpindahan titik ${titik}`} g={{ x: 'Waktu (s)', y: `Perpindahan (${sat('mm')})`, seri: [{ x: h.t, y: U }], tanda: [{ x: h.t[i], y: U[i], judul: 'Saat ditampilkan' }] }} />
    <Perbesar judul="Riwayat gaya geser dasar" g={{ x: 'Waktu (s)', y: `Geser dasar (${sat('kN')})`, seri: [{ x: h.t, y: V, warna: 'var(--seri2)' }] }} />
    <Perbesar judul="Histeresis gaya dan perpindahan" g={{ x: `Perpindahan ${titik} (mm)`, y: `Geser dasar (${sat('kN')})`, seri: [{ x: U, y: V, warna: 'var(--seri3)' }] }} />
    <table><tbody><tr><td>Waktu</td><td>{fmt(b.t, 2)} <em>s</em></td></tr><tr><td>Perpindahan maks {titik}</td><td>{nil(h.maks[titik][d], 'mm', 2)} <em>{sat('mm')}</em><br /><em>t = {fmt(h.maks[titik][2], 2)} s</em></td></tr><tr><td>Geser dasar maks</td><td>{nil(h.Vmaks, 'kN', 1)} <em>{sat('kN')}</em></td></tr></tbody></table>
    {h.berhenti && <p className="salah">{h.berhenti}</p>}
    <button className="tombol kecil" onClick={() => unduh(namaBerkas(m.nama) + ' - riwayat waktu.csv', csv(['t (s)', `u ${titik} (mm)`, `V dasar (${sat('kN')})`], h.t.map((x, n) => [x, U[n], V[n]])), 'text/csv')}>Unduh CSV</button>
    <p className="redup">Pilih titik lain di gambar untuk melihat riwayatnya.</p></>
}
function Modal({ h, i }) {
  return <><table className="modal"><thead><tr><th>#</th><th>T (s)</th><th>f (Hz)</th><th>ΣMx</th><th>ΣMy</th></tr></thead><tbody>{h.ragam.map((r, n) => <tr key={n} className={n === i ? 'aktif' : ''} onClick={() => aturTampil({ sumber: 'modal|' + n })}><td>{n + 1}</td><td>{fmt(r.T, 4)}</td><td>{fmt(r.f, 2)}</td><td>{fmt(r.kx * 100, 1)}%</td><td>{fmt(r.ky * 100, 1)}%</td></tr>)}</tbody></table><p>Massa total {fmt(h.massa, 2)} ton{h.beda !== null && `, selisih frekuensi dengan OpenSeesPy ${fmt(h.beda * 100, 4)}%`}</p></>
}

export function DialogTabel() {
  const h = useToko((s) => s.hasil), t = useToko((s) => s.tampil), m = useToko((s) => s.model), set = ambilSet(h, t), judul = namaSumber(h, m, t.sumber)
  if (!set) return null
  const S = set.jenis === 'selubung', baris = Object.entries(set.batang).flatMap(([k, b]) => (S ? [] : b.M ? [[k, 0, -b.N[0], b.V[0], b.M[0]], [k, b.s.at(-1), -b.N.at(-1), b.V.at(-1), b.M.at(-1)], ...(b.puncak ? [[k, b.puncak.Mmaks[0], null, null, b.puncak.Mmaks[1]]] : [])] : []))
  const T = Object.entries(set.titik).map(([k, v]) => [k, ...v.map((x) => x * 1000)]), R = Object.entries(set.reaksi || {}).map(([k, v]) => [k, ...v])
  const E = S ? Object.entries(set.batang).map(([k, b]) => [k, -Math.min(...b.Nmin), -Math.max(...b.Nmaks), Math.max(...b.Vmaks), Math.min(...b.Vmin), Math.max(...b.Mmaks), Math.min(...b.Mmin)]) : []
  const TB = Object.entries(teganganBatang(m, h.sifatBatang, set) || {}).map(([k, b]) => { const e = [6, 7, 5].map((c) => ekstremBatang({ [k]: b }, c)); return [k, e[0].maks.v, e[0].min.v, Math.max(e[1].maks.v, -e[1].min.v), e[2].maks.v] })
  const kv = (b, u) => b.map((r) => r.map((x, i) => (typeof x === 'number' && u[i] ? ke(x, u[i]) : x)))
  const RR = Object.entries(set.rentangReaksi || {}).flatMap(([k, [a, b]]) => [[k + ' maks', ...a], [k + ' min', ...b]])
  const G = [['Perpindahan titik', ['Titik', `ux (${sat('mm')})`, `uy (${sat('mm')})`, 'θ (mrad)'], kv(T, [0, 'mm', 'mm'])], ['Gaya batang (N tekan +)', ['Batang', `s (${sat('m')})`, `N (${sat('kN')})`, `V (${sat('kN')})`, `M (${sat('kN·m')})`], kv(baris, [0, 'm', 'kN', 'kN', 'kN·m'])], ['Selubung gaya batang (N tekan +)', ['Batang', 'N maks', 'N min', 'V maks', 'V min', 'M maks', 'M min'], kv(E, [0, 'kN', 'kN', 'kN', 'kN', 'kN·m', 'kN·m'])], ['Tegangan batang (tarik +)', ['Batang', `σ maks (${sat('MPa')})`, `σ min (${sat('MPa')})`, `|τ| maks (${sat('MPa')})`, `von Mises (${sat('MPa')})`], kv(TB, [0, 'MPa', 'MPa', 'MPa', 'MPa'])], ['Reaksi', ['Titik', `Fx (${sat('kN')})`, `Fy (${sat('kN')})`, `M (${sat('kN·m')})`], kv(R.length ? R : RR, [0, 'kN', 'kN', 'kN·m'])]].filter((g) => g[2].length && (set.jenis !== 'ragam' || g[0].startsWith('Per')))
  return <Dialog judul={`Tabel hasil: ${judul}`} tutup={() => atur({ dialog: null })} lebar={820} kaki={<button className="tombol" onClick={() => unduh(`${namaBerkas(m.nama)} - ${namaBerkas(judul)}.csv`, G.map(([n, k, b]) => `"${n}"\r\n` + csv(k, b.map((r) => r.map((x) => x ?? ''))).slice(1)).join('\r\n\r\n').replace(/^/, '\ufeff'), 'text/csv')}>Unduh CSV</button>}>
    {G.map(([n, k, b]) => <div key={n}><h3>{n}</h3><table><thead><tr>{k.map((x) => <th key={x}>{x}</th>)}</tr></thead><tbody>{b.slice(0, 600).map((r, i) => <tr key={i}>{r.map((x, j) => <td key={j}>{typeof x === 'number' ? fmt(x, 3) : x ?? '–'}</td>)}</tr>)}</tbody></table>{b.length > 600 && <p className="redup">Ditampilkan 600 dari {b.length} baris. CSV memuat semuanya.</p>}</div>)}</Dialog>
}

export function DialogMatriks() {
  const h = useToko((s) => s.hasil), id = useToko((s) => s.idHasil), m = useToko((s) => s.model), x = h.matriks, [b, setB] = useState(''), [j, setJ] = useState('lokal'), [k, setK] = useState('k:' + m.kasus[0].id), [penuh, setP] = useState(true), [sibuk, setS] = useState('')
  const dof = (i) => `${x.titik[Math.floor((i - 1) / 3)]} ${['ux', 'uy', 'θ'][(i - 1) % 3]}`
  const semua = penuh ? x.K.map((_, i) => i + 1) : x.bebas, total = penuh ? x.jumlah : x.jumlahBebas, pakai = semua.slice(0, 60)
  const el = b && x.elemen[b], jenis = el && !el.lokal ? 'global' : j, M = el ? el[jenis] : pakai.map((i) => pakai.map((q) => x.K[i - 1][q - 1])), label = el ? el.dof : pakai
  const u = h.linear[k] && x.titik.slice(0, Math.ceil(x.K.length / 3)).flatMap((t) => h.linear[k].titik[t])
  const lengkap = async (ringkasan) => {
    setS(ringkasan ? 'r' : 'l')
    try {
      const berkas = await mintaBerkas(`matriks/${id}?bebas=${!penuh}&ringkas=${ringkasan}`).catch((e) => { throw e.kode === 404 ? new Error('Hasil analisis di server sudah tidak ada. Jalankan analisis lagi.') : e })
      unduh(`${namaBerkas(m.nama)} - matriks ${penuh ? 'lengkap' : 'bebas'}${ringkasan ? ' tanpa nol' : ''}.csv`, berkas)
    } catch (e) { pesan(e.message, true) }
    setS('')
  }
  return <Dialog judul="Matriks kekakuan" tutup={() => atur({ dialog: null })} lebar={1200} kaki={b ? <button className="tombol" onClick={() => unduh(`${namaBerkas(m.nama)} - matriks ${b}.csv`, csv(['', ...label.map(dof)], M.map((r, i) => [dof(label[i]), ...r])), 'text/csv')}>Unduh CSV</button>
    : <><span className="redup">CSV selalu memuat seluruh {total.toLocaleString('id-ID')} × {total.toLocaleString('id-ID')} matriks.</span><button className="tombol" disabled={!!sibuk} title="Kolom: baris, kolom, dan nilai; angka nol tidak ditulis, jadi berkasnya jauh lebih kecil" onClick={() => lengkap(true)}>{sibuk === 'r' ? 'Menyiapkan…' : 'CSV tanpa nol'}</button><button className="tombol" disabled={!!sibuk} onClick={() => lengkap(false)}>{sibuk === 'l' ? 'Menyiapkan…' : 'Unduh CSV lengkap'}</button></>}>
    <div className="pilihan"><Pilih label="Matriks" nilai={b} ubah={setB} isi={[['', 'Seluruh struktur'], ...Object.keys(x.elemen).map((e) => [e, e])]} />
      {b ? el.lokal && <Pilih label="Sumbu" nilai={j} ubah={setJ} isi={[['lokal', 'Kekakuan sumbu lokal'], ['global', 'Kekakuan sumbu global'], ['T', 'Matriks transformasi T']]} /> : <><Pilih label="Ukuran" nilai={penuh ? 1 : 0} ubah={(v) => setP(v === '1')} isi={[[1, 'Lengkap'], [0, 'Derajat kebebasan bebas saja']]} /><Pilih label="Kasus" nilai={k} ubah={setK} isi={Object.keys(h.linear).filter((q) => h.linear[q].jenis !== 'selubung').map((q) => [q, namaSumber(h, m, 'linear|' + q)])} /></>}<span className="redup">Satuan kN, m, rad</span></div>
    {!b && total > pakai.length && <p className="redup">Yang tampil di sini {pakai.length} baris pertama dari {total.toLocaleString('id-ID')}. Titik bertanda # adalah titik jaring bidang.</p>}
    {x.miring && !b && <p className="redup">Reaksi rol miring dihitung pada sumbu yang diputar; matriks di sini memakai sumbu global.</p>}
    <div className="gulir-x"><table className="matriks"><thead><tr><th />{label.map((i) => <th key={i}>{i}<br />{dof(i)}</th>)}{!b && <><th>F</th><th>u</th></>}</tr></thead><tbody>{M.map((r, i) => <tr key={i}><th>{label[i]} {dof(label[i])}</th>{r.map((v, q) => <td key={q} className={Math.abs(v) < 1e-9 ? 'nol' : ''}>{Math.abs(v) < 1e-9 ? '0' : fmt(v, jenis === 'T' && b ? 4 : 2)}</td>)}{!b && <><td className="vektor">{ringkas(x.F[k][label[i] - 1])}</td><td className="vektor">{ringkas(u[label[i] - 1])}</td></>}</tr>)}</tbody></table></div></Dialog>
}
export { TINGKAT }
