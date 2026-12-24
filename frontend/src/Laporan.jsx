// Laporan siap cetak: lembar A4 dengan kop berulang, disusun seperti lembar hasil program desain.
import { renderToStaticMarkup } from 'react-dom/server'
import Gambar, { pakaiTerang } from './Gambar.jsx'
import { GambarPenampang } from './Perancang.jsx'
import Grafik from './Grafik.jsx'
import * as M from './model.js'
import { ambilSet, daftarSumber, ekstrem, setSekeluarga } from './hasil.js'
import { ekstremBatang, teganganBatang } from './tegangan.js'
import { fmt } from './format.js'
import { ke, nil, sat } from './satuan.js'
import { bebanTampil } from './Kanvas.jsx'
import { Skema, uraian } from './Sambungan.jsx'

export const isi = (v, s) => (s in { kN: 1, 'kN·m': 1, MPa: 1, m: 1, mm: 1 } ? `${nil(v, s, s === 'm' || s === 'MPa' ? 2 : 1)} ${sat(s)}` : s && /[a-zD]/i.test(s) && !UKUR.has(s) && v === 0 ? s : `${fmt(v, Math.abs(v) >= 100 ? 1 : 3)}${s ? ' ' + s : ''}`)
const UKUR = new Set(['kN', 'kN·m', 'MPa', 'm', 'mm', 'mm²', 'N/mm', 'batang'])
const TUMPU = { jepit: 'Jepit', sendi: 'Sendi', rol: 'Rol', jepitGeser: 'Jepit geser' }
const JENIS = { beton: 'Beton Bertulang', baja: 'Baja', kayu: 'Kayu', ringan: 'Baja Ringan' }
// Pemeriksaan dikelompokkan seperti urutan lembar hitungan.
const KELOMPOK = (n) => (/^Geser (?!joint)|^Geser$/.test(n) ? 'geser' : /^(Tekan|Tarik|Lentur|Aksial|Kombinasi)/.test(n) ? 'lentur' : 'lain')
const terbesar = (h, k) => h.cek.filter((c) => KELOMPOK(c.nama) === k).reduce((p, c) => (!p || c.rasio > p.rasio ? c : p), null)
const angkaR = (r) => (r >= 99 ? '> 99' : fmt(r, 3))

const Tabel = ({ k, b, kecil }) => <table className={'data' + (kecil ? ' kecil' : '')}><thead><tr>{k.map((x, i) => <th key={i}>{x}</th>)}</tr></thead><tbody>{b.map((r, i) => <tr key={i}>{r.map((x, j) => <td key={j}>{typeof x === 'number' ? fmt(x, 2) : x ?? '–'}</td>)}</tr>)}</tbody></table>
const Isian = ({ b }) => <table className="isian"><tbody>{b.filter((r) => r && r[1] !== undefined && r[1] !== null && r[1] !== '').map(([a, c]) => <tr key={a}><td>{a}</td><td>{c}</td></tr>)}</tbody></table>
const Status = ({ r }) => <span className={r <= 1.0005 ? 'ok' : 'gagal'}>= {angkaR(r)} {r <= 1.0005 ? '<' : '>'} 1,000 ....... {r <= 1.0005 ? 'OK' : 'TIDAK OK'}</span>
const Cocok = ({ r }) => <b className={r <= 1.0005 ? 'ok' : 'gagal'}>{r <= 1.0005 ? 'OK' : 'TIDAK OK'}</b>
// Satu baris pemeriksaan: nama, perbandingan perlu terhadap kapasitas, lalu rasio dan putusannya.
const Periksa = ({ d }) => <table className="periksa"><tbody>{d.map((c) => [
  <tr key={c.nama}><td>{c.nama}</td><td>= {isi(c.perlu, c.satuan)} / {isi(c.kuat, c.satuan)}</td><td><Status r={c.rasio} /></td></tr>,
  <tr key={c.nama + 'r'} className="rinci"><td colSpan="3">{c.pasal === 'batas layan' ? 'Batas layan' : `Pasal ${c.pasal}`}, {c.komb}{c.rinci?.length > 0 && ': ' + c.rinci.map((r) => (r[1] === 0 && /[a-zD]/i.test(r[2] || '') && !UKUR.has(r[2]) ? `${r[0]} ${r[2]}` : `${r[0]} = ${isi(r[1], r[2])}`)).join('; ')}</td></tr>])}</tbody></table>

function skalaRapi(a, b, n) { const r = b - a || 1, p = 10 ** Math.floor(Math.log10(r / n)), k = [1, 2, 2.5, 5, 10].find((q) => r / (q * p) <= n) * p, h = []; for (let v = Math.floor(a / k + 1e-9) * k; v < b + k * 0.999; v += k) h.push(Math.abs(v) < k * 1e-6 ? 0 : v); return h }
export const penentuPM = (h) => { const c = h.cek.find((c) => /^Aksial dan lentur/.test(c.nama)), n = (k) => c?.rinci.find((r) => r[0].startsWith(k))?.[1]; return c && { P: n('Pu') ?? 0, M: n('Mu') ?? 0, r: c.rasio, komb: c.komb } }

export function DiagramPM({ h }) {
  const w = 430, tg = 330, L = 62, B = 44, A = 22, R = 14, u = penentuPM(h), s = u.M < 0 ? -1 : 1
  const sat1 = (d) => d.map(([a, b]) => [ke(a, 'kN·m'), ke(b, 'kN')]), nom = sat1(h.pm.nominal), ren = sat1(h.pm.kurva.filter((q) => q[0] * s >= -1e-9).map((q) => [q[0] * s, q[1]]))
  const [Mu, Pu] = [ke(u.M * s, 'kN·m'), ke(u.P, 'kN')], [Mr, Pr] = u.r > 1e-6 && u.r < 99 ? [Mu / u.r, Pu / u.r] : [Mu, Pu], Pm = Math.max(...ren.map((q) => q[1]))
  const tx = skalaRapi(0, Math.max(...nom.map((q) => q[0]), Mu) * 1.03, 8), ty = skalaRapi(Math.min(0, Pu, ...nom.map((q) => q[1])), Math.max(...nom.map((q) => q[1]), Pu) * 1.02, 9), x1 = tx.at(-1), [y0, y1] = [ty[0], ty.at(-1)]
  const X = (v) => L + (v / x1) * (w - L - R), Y = (v) => tg - B - ((v - y0) / (y1 - y0)) * (tg - A - B), jalur = (d) => 'M' + d.map(([a, b]) => `${X(a).toFixed(1)},${Y(b).toFixed(1)}`).join('L')
  const urut = ren.slice().sort((a, b) => b[1] - a[1]), f = (v) => fmt(v, Math.abs(v) >= 100 ? 0 : 1), kanan = X(Math.max(Mr, Mu)) > w * 0.62
  return <svg viewBox={`0 0 ${w} ${tg}`} className="pm"><rect x={L} y={A} width={w - L - R} height={tg - A - B} fill="#fff" stroke="#b9c7d6" />
    {tx.map((v) => <g key={v}><line x1={X(v)} x2={X(v)} y1={A} y2={tg - B} stroke="#cfdae6" /><text transform={`translate(${X(v) + 3},${tg - B + 5}) rotate(-90)`} textAnchor="end">{fmt(v, x1 < 20 ? 1 : 0)}</text></g>)}
    {ty.map((v) => <g key={v}><line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} stroke="#cfdae6" /><text x={L - 5} y={Y(v) + 3} textAnchor="end">{fmt(v, 0)}</text></g>)}
    <line x1={L} x2={w - R} y1={Y(0)} y2={Y(0)} stroke="#111" strokeWidth="1.2" /><line x1={L} x2={L} y1={A - 6} y2={tg - B} stroke="#111" strokeWidth="1.2" />
    <path d={jalur(nom)} fill="none" stroke="#5c8f8f" strokeWidth="1.2" /><path d={jalur(urut)} fill="none" stroke="#1f5fa8" strokeWidth="1.8" />
    <line x1={L} x2={w - R} y1={Y(Pm)} y2={Y(Pm)} stroke="#1f5fa8" strokeWidth="1.2" strokeDasharray="6 3" /><text x={w - R - 4} y={Y(Pm) - 4} textAnchor="end" fill="#1f5fa8">φPn,maks = {f(Pm)}</text>
    <line x1={X(0)} y1={Y(0)} x2={X(Mr)} y2={Y(Pr)} stroke="#1f5fa8" strokeWidth="0.9" /><circle cx={X(Mr)} cy={Y(Pr)} r="4.2" fill="none" stroke="#1f5fa8" strokeWidth="1.4" />
    <g stroke="#c0392b" strokeWidth="1.4"><line x1={X(Mu) - 6} x2={X(Mu) + 6} y1={Y(Pu)} y2={Y(Pu)} /><line x1={X(Mu)} x2={X(Mu)} y1={Y(Pu) - 6} y2={Y(Pu) + 6} /></g>
    <text x={X(Mu) + (kanan ? -8 : 8)} y={Y(Pu) + 15} textAnchor={kanan ? 'end' : 'start'} fill="#c0392b">({f(Mu)} ; {f(Pu)})</text>{Math.hypot(X(Mr) - X(Mu), Y(Pr) - Y(Pu)) > 14 && <text x={X(Mr) + (kanan ? -8 : 8)} y={Y(Pr) - 7} textAnchor={kanan ? 'end' : 'start'} fill="#1f5fa8">({f(Mr)} ; {f(Pr)})</text>}
    <text x={L - 4} y={11} className="sb">P ({sat('kN')})</text><text x={w - R} y={tg - 2} textAnchor="end" className="sb">M ({sat('kN·m')})</text></svg>
}
function tabelPM(h) {
  const urut = h.pm.rencana.filter((q) => q[0] >= -1e-6).sort((a, b) => b[1] - a[1] || a[0] - b[0]), Pm = urut[0][1], datar = urut.filter((q) => Pm - q[1] < 1e-3 * Math.abs(Pm))
  const d = [[0, Pm], datar.reduce((p, q) => (q[0] > p[0] ? q : p)), ...urut.filter((q) => !datar.includes(q))], n = Math.min(12, d.length)
  return Array.from({ length: n }, (_, i) => d[Math.round((i * (d.length - 1)) / (n - 1))]).map(([a, b]) => [nil(b, 'kN', 1), nil(Math.max(0, a), 'kN·m', 1)])
}

// Selubung gaya dalam sepanjang batang; M positif digambar ke bawah (sisi tarik) seperti di layar.
export function DiagramGaya({ g, q, u }) {
  const w = 300, tg = 112, L = 8, R = 8, t = 20, b = 20, f = q === 'N' ? -1 : 1, [a, c] = q === 'N' ? [g.Nmin.map((v) => -v), g.Nmaks.map((v) => -v)] : [g[q + 'maks'], g[q + 'min']]
  const hi = Math.max(0, ...a), lo = Math.min(0, ...c), r = hi - lo || 1, X = (v) => L + (v / g.x.at(-1)) * (w - L - R), Y = (v) => (q === 'M' ? t + ((v - lo) / r) * (tg - t - b) : t + ((hi - v) / r) * (tg - t - b))
  const isiK = (d, w) => <path d={`M${X(0)},${Y(0)}L${d.map((v, i) => `${X(g.x[i]).toFixed(1)},${Y(v).toFixed(1)}`).join('L')}L${X(g.x.at(-1))},${Y(0)}Z`} fill={w} fillOpacity="0.16" stroke={w} strokeWidth="1.3" />
  const cap = (d, v) => { const i = d.indexOf(v), x = X(g.x[i]); return Math.abs(v) > 1e-3 * r && <text x={x} y={Y(v) + (Y(v) > Y(0) ? 17 : -5)} textAnchor={x > w * 0.75 ? 'end' : x < w * 0.25 ? 'start' : 'middle'}>{nil(v, u, 1)}</text> }
  return <figure className="gaya"><svg viewBox={`0 0 ${w} ${tg}`}>{isiK(a, '#1f5fa8')}{isiK(c, '#c0392b')}<line x1={L} x2={w - R} y1={Y(0)} y2={Y(0)} stroke="#111" strokeWidth="1.6" />{cap(a, Math.max(...a))}{cap(c, Math.min(...c))}</svg><figcaption>{{ N: 'Aksial N', V: 'Geser V', M: 'Momen M' }[q]} ({sat(u)}){f < 0 && ', tekan +'}</figcaption></figure>
}

// Potongan balok beton di kiri, tengah, dan kanan dengan jumlah tulangan sebenarnya.
function potonganBalok(p, t, z, atur, lapis) {
  const c = (atur.selimut || 40) + (atur.dSengkang || 10) + t.D / 2, n = (s) => t.lentur.find((x) => x[0] === s && x[1] === z)?.[2] || 0, b = [{ jenis: 'persegi', x: 0, y: 0, b: p.b, h: p.h, material: p.material }]
  for (const s of ['atas', 'bawah']) for (let sisa = n(s), k = 0; sisa > 0; k++) {
    const isi = Math.min(sisa, Math.max(2, lapis)), lebar = p.b - 2 * c
    for (let i = 0; i < isi; i++) b.push({ jenis: 'tulangan', d: t.D, material: '', x: isi > 1 ? -lebar / 2 + (lebar * i) / (isi - 1) : 0, y: (s === 'atas' ? 1 : -1) * (p.h / 2 - c - k * (t.D + 25)) })
    sisa -= isi
  }
  return { jenis: 'desain', nama: z, bentuk: b }
}

function LembarBatang({ m, h, id }) {
  const b = M.cari(m.batang, id), p = M.cari(m.penampang, b.penampang), t = h.tulangan, mat = M.cari(m.material, p.material) || M.cari(m.material, p.bentuk?.find((q) => q.jenis !== 'tulangan')?.material), u = h.pm && penentuPM(h), g = h.gaya
  const kel = (k) => h.cek.filter((c) => KELOMPOK(c.nama) === k), tul = M.cari(m.material, m.desain.tulangan) || m.material.find((x) => x.jenis === 'tulangan'), lapis = h.data.find((r) => r[0] === 'Maksimum per lapis')?.[1] || 6
  let no = 1
  const H = ({ children }) => <h2>{no++}. {children}</h2>, puncak = (q, f) => f(...g[q].map(Math.abs))
  const gambar = t?.bentuk ? { jenis: 'desain', nama: 'kolom', bentuk: t.bentuk } : p.jenis !== 'umum' ? p : null
  return <><H>Kondisi Desain</H><div className="dua-kolom"><Isian b={[['Peraturan', h.sni], ['Satuan', `${sat('kN')}, ${sat('m')}`], ['Batang', h.fisik.join(', ')], ['Material', mat && [mat.nama, mat.fc && `f'c = ${nil(mat.fc, 'MPa', 1)} ${sat('MPa')}`, mat.fy && `fy = ${nil(mat.fy, 'MPa', 0)} ${sat('MPa')}`, mat.fu && `fu = ${nil(mat.fu, 'MPa', 0)} ${sat('MPa')}`].filter(Boolean).join(', ')], h.jenis === 'beton' && tul && ['Tulangan', `${tul.nama}, fy = ${nil(tul.fy, 'MPa', 0)} ${sat('MPa')}`], [h.tegak ? 'Tinggi' : 'Panjang', `${nil(h.L, 'm', 3)} ${sat('m')}`], ['Penampang', p.nama],
    t?.tipe === 'kolom' && ['Tulangan utama', `${t.utama}${t.rho ? ` (ρ = ${fmt(t.rho, 2)}%)` : ''}`], t && ['Sengkang', t.sengkang.map(([z, s]) => `${s} (${z})`).join('; ')], ...h.data.filter((r) => !["f'c", 'fy', 'Fy', 'Maksimum per lapis'].includes(r[0])).slice(0, 8).map((r) => [r[0], `${isi(r[1], r[2])}${r[3] ? ` (${r[3]})` : ''}`])]} />
    {gambar && t?.tipe !== 'balok' && <GambarPenampang p={gambar} material={m.material} w={230} h={190} />}</div>
    {t?.tipe === 'balok' && <div className="potongan">{['kiri', 'tengah', 'kanan'].map((z) => <figure key={z}><GambarPenampang p={potonganBalok(p, t, z, m.desain, lapis)} material={m.material} w={200} h={150} /><figcaption><b>{z === 'tengah' ? 'Lapangan' : `Tumpuan ${z}`}</b><br />Atas {t.lentur.find((x) => x[0] === 'atas' && x[1] === z)?.[2] || '✕'}D{fmt(t.D, 0)}, bawah {t.lentur.find((x) => x[0] === 'bawah' && x[1] === z)?.[2] || '✕'}D{fmt(t.D, 0)}</figcaption></figure>)}</div>}
    <H>Gaya Dalam Terfaktor</H>
    {u && <p className="baris-gaya">Kombinasi penentu {u.komb}: Pu = {isi(u.P, 'kN')}, Mu = {isi(Math.abs(u.M), 'kN·m')}</p>}
    <Tabel k={['', 'Maksimum', 'Minimum', 'Terbesar', 'Rasio penentu', '']} b={[['N', 'kN', 'lentur'], ['V', 'kN', 'geser'], ['M', 'kN·m', 'lentur']].map(([q, s, k]) => { const [a, c] = q === 'N' ? [-Math.min(...g.Nmin), -Math.max(...g.Nmaks)] : [Math.max(...g[q + 'maks']), Math.min(...g[q + 'min'])], x = terbesar(h, k); return [`${{ N: 'Aksial N, tekan +', V: 'Geser V', M: 'Momen M' }[q]} (${sat(s)})`, nil(a, s, 2), nil(c, s, 2), nil(Math.max(Math.abs(a), Math.abs(c)), s, 2), x ? angkaR(x.rasio) : '–', x ? <Cocok r={x.rasio} /> : ''] })} />
    <div className="tiga-kolom">{[['N', 'kN'], ['V', 'kN'], ['M', 'kN·m']].map(([q, s]) => puncak(q + 'maks', Math.max) + puncak(q + 'min', Math.max) > 1e-6 && <DiagramGaya key={q} g={g} q={q} u={s} />)}</div>
    {kel('lentur').length > 0 && <><H>Pemeriksaan Kapasitas Aksial dan Lentur</H>{u ? <table className="periksa"><tbody>
      <tr><td>Kuat tekan maksimum φPn,maks</td><td>= {isi(Math.max(...h.pm.kurva.map((q) => q[1])), 'kN')}</td><td /></tr>
      {u.r > 1e-6 && u.r < 99 && <><tr><td>Rasio aksial Pu/φPn</td><td>= {isi(u.P, 'kN')} / {isi(u.P / u.r, 'kN')}</td><td><Status r={u.r} /></td></tr><tr><td>Rasio momen Mu/φMn</td><td>= {isi(Math.abs(u.M), 'kN·m')} / {isi(Math.abs(u.M) / u.r, 'kN·m')}</td><td><Status r={u.r} /></td></tr></>}
      {!(u.r < 99) && <tr><td>Rasio P–M</td><td /><td><Status r={u.r} /></td></tr>}</tbody></table> : null}
      <Periksa d={kel('lentur').filter((c) => !u || !/^Aksial dan lentur/.test(c.nama))} /></>}
    {u && <><H>Diagram Interaksi P–M <span className="ket"><i style={{ background: '#5c8f8f' }} />Kuat nominal <i style={{ background: '#1f5fa8' }} />Kuat rencana <i style={{ background: '#c0392b' }} />Gaya terfaktor</span></H><div className="dua-kolom pm-kolom"><DiagramPM h={h} /><Tabel kecil k={[`φPn (${sat('kN')})`, `φMn (${sat('kN·m')})`]} b={tabelPM(h)} /></div></>}
    {kel('geser').length > 0 && <><H>Pemeriksaan Kapasitas Geser</H><Periksa d={kel('geser')} /></>}
    {kel('lain').length > 0 && <><H>Pemeriksaan Lain</H><Periksa d={kel('lain')} /></>}
    {h.sambungan && Object.values(h.sambungan).some((q) => q.ukuran) && <><H>Sambungan</H>{Object.entries(h.sambungan).filter(([, q]) => q.ukuran).map(([k, q]) => <div key={k}><div className="sam"><Skema j={q.jenis} u={q.ukuran} /><p><b>{k.split(':')[0]} di {q.titik}</b><br />{uraian(q)}</p></div><Periksa d={q.cek} /></div>)}</>}
    <p className="simpul">Rasio terbesar <Status r={h.rasio} /> ({h.cek[0]?.nama})</p>
    {h.catatan.length > 0 && <p className="catatan">Catatan: {h.catatan.join(' ')}</p>}</>
}
function LembarDinding({ m, h, id }) {
  const t = h.tulangan, u = h.pm && penentuPM(h), k = (q) => h.cek.filter((c) => KELOMPOK(c.nama) === q)
  return <><h2>1. Kondisi Desain</h2><Isian b={[['Peraturan', h.sni], ['Dinding', id], ...h.data.map((r) => [r[0], `${isi(r[1], r[2])}${r[3] ? ` (${r[3]})` : ''}`]), t && ['Tulangan mendatar', t.mendatar], t && ['Tulangan tegak', t.tegak], t && ['Tulangan tiap ujung', t.ujung], t?.batas && ['Elemen batas khusus', t.batas]]} />
    {t && <div className="tengah"><GambarPenampang p={{ jenis: 'desain', nama: 'dinding', bentuk: t.bentuk.map((b) => ({ ...b, x: b.y, y: b.x, b: b.h, h: b.b })) }} material={m.material} w={560} h={120} /></div>}
    {u && <><h2>2. Gaya dan Kapasitas Aksial–Lentur</h2><p className="baris-gaya">Kombinasi penentu {u.komb}: Pu = {isi(u.P, 'kN')}, Mu = {isi(Math.abs(u.M), 'kN·m')}</p><Periksa d={k('lentur')} /><h2>3. Diagram Interaksi P–M</h2><div className="dua-kolom pm-kolom"><DiagramPM h={h} /><Tabel kecil k={[`φPn (${sat('kN')})`, `φMn (${sat('kN·m')})`]} b={tabelPM(h)} /></div></>}
    <h2>{u ? 4 : 2}. Pemeriksaan Geser dan Ketentuan Lain</h2><Periksa d={[...k('geser'), ...k('lain')]} /><p className="simpul">Rasio terbesar <Status r={h.rasio} /></p>{h.catatan.length > 0 && <p className="catatan">Catatan: {h.catatan.join(' ')}</p>}</>
}

// Batang yang mendapat lembar rincian. penentu: rasio terbesar tiap jenis penampang dan arah (balok atau kolom).
export function batangRinci(m, desain, cara, pilih = []) {
  const d = Object.entries(desain?.batang || {}).filter(([, h]) => !h.ikut && h.rasio !== null && h.cek.length)
  if (cara === 'semua') return d.map(([k]) => k)
  if (cara === 'terpilih') { const s = new Set(pilih.map((k) => desain?.batang[k]?.ikut || k)); return d.filter(([k]) => s.has(k)).map(([k]) => k) }
  if (cara !== 'penentu') return []
  const g = {}
  for (const [k, h] of d) { const n = `${M.cari(m.batang, k)?.penampang}|${h.tulangan?.tipe || h.tegak}`; if (!g[n] || h.rasio > g[n][1].rasio) g[n] = [k, h] }
  return Object.values(g).map((x) => x[0])
}

export function buatLaporan(m, h, tampil, logo, desain, opsi = {}) {
  const o = { model: true, hasil: true, desain: true, rinci: 'penentu', pilih: [], berkas: '', ...opsi }
  const w = 1000, b = M.batasModel(m), lx = Math.max(1, b.x1 - b.x0), ly = Math.max(1, b.y1 - b.y0), s = Math.min((w - 260) / lx, 420 / ly, 160), tg = Math.round(Math.max(300, ly * s + 200))
  const v = { s, ox: w / 2 - ((b.x0 + b.x1) / 2) * s, oy: tg / 2 + ((b.y0 + b.y1) / 2) * s, lebar: w, tinggi: tg }
  const nama = (k) => daftarSumber(h, m).flatMap((g) => g.isi).find((x) => x[0] === k)?.[1]
  const keluarga = {}
  const G = ({ judul, t, sumber, kasus }) => { const ta = { ...tampil, ...(sumber && { sumber }) }, set = sumber ? ambilSet(h, ta) : null; const tv = t?.desain ? tg + 50 : tg; return <figure><svg viewBox={`0 0 ${w} ${tv}`}><Gambar m={m} v={{ ...v, tinggi: tv }} set={set} sekeluarga={set && (keluarga[sumber] ??= setSekeluarga(h, ta))} jaring={h.jaring} sifat={h.sifatBatang} kasus={kasus ?? null} desain={t?.desain ? desain : null} tampil={{ ...ta, diagram: '', lendutan: false, reaksi: false, nilai: true, bidang: null, beban: true, skalaD: 1, skalaU: 1, noTitik: false, noBatang: false, label: false, panjang: false, sumbu: false, desain: false, ekstrusi: false, tiga: false, ...t }} /></svg><figcaption>{judul}</figcaption></figure> }
  const P = M.petaTitik(m), panjang = (q) => Math.hypot(P[q.j].x - P[q.i].x, P[q.j].y - P[q.i].y), RS = M.pakaiSpektrum(m), waktu = new Date()
  const analisis = ['Linear statik', h.pdelta && 'P-Delta', h.modal && 'Ragam getar', h.spektrum && 'Respons spektrum', h.pushover && 'Pushover', h.riwayat && 'Riwayat waktu'].filter(Boolean).join(', ')

  const Lembar = ({ judul, padat, children }) => <table className={'lembar' + (padat ? ' padat' : '')}><thead><tr><td><div className="kop-judul"><b>burgam.stud</b><h1>{judul}</h1></div>
    <table className="kop"><tbody><tr><td rowSpan="2" className="logo"><img src={logo} alt="" /></td><th>Instansi</th><td>{m.laporan?.instansi}</td><th>Proyek</th><td>{m.nama}</td></tr><tr><th>Penyusun</th><td>{m.laporan?.penyusun}</td><th>Berkas</th><td>{o.berkas ? o.berkas + '.burgam.json' : ''}</td></tr></tbody></table></td></tr></thead>
    <tfoot><tr><td><div className="kaki"><span>Analisis dan Desain Struktur 2D<br />burgam.stud</span><span>Waktu cetak: {waktu.toLocaleDateString('id-ID')} {waktu.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</span></div></td></tr></tfoot><tbody><tr><td className="isi">{children}</td></tr></tbody></table>

  const Model = () => { let n = 1; const H = ({ children }) => <h2>{n++}. {children}</h2>; return <Lembar judul="Data Model Struktur">
    <H>Data Umum</H><Isian b={[['Satuan', `${sat('kN')}, ${sat('m')}`], ['Analisis', analisis], ['Jumlah titik', m.titik.length], ['Jumlah batang', m.batang.length], m.bidang.length > 0 && ['Jumlah bidang', m.bidang.length], ['Peraturan desain', desain && [...new Set([...Object.values(desain.batang), ...Object.values(desain.bidang)].map((d) => d.sni).filter(Boolean))].join('; ')]]} />
    <H>Geometri</H><G judul="Geometri, tumpuan, dan penomoran" t={{ noTitik: true, noBatang: true, beban: false }} />
    <Tabel kecil k={['Titik', `X (${sat('m')})`, `Y (${sat('m')})`, 'Tumpuan']} b={m.titik.map((t) => [t.id, nil(t.x, 'm', 3), nil(t.y, 'm', 3), t.tumpuan ? TUMPU[t.tumpuan] + (t.sudut ? ` ${fmt(t.sudut, 0)}°` : '') : ['kx', 'ky', 'k', 'kr'].some((q) => t.pegas?.[q]) ? 'Pegas' : '–'])} />
    {m.batang.length > 0 && <Tabel kecil k={['Batang', 'Titik i', 'Titik j', `Panjang (${sat('m')})`, 'Penampang', 'Pelepasan']} b={m.batang.map((q) => [q.id, q.i, q.j, nil(panjang(q), 'm', 3), M.cari(m.penampang, q.penampang)?.nama, [q.lepasI && 'i', q.lepasJ && 'j'].filter(Boolean).join(', ') || '–'])} />}
    {m.bidang.length > 0 && <Tabel kecil k={['Bidang', 'Sudut', `Tebal (${sat('mm')})`, 'Elemen', 'Pembagian', 'Material']} b={m.bidang.map((q) => [q.id, q.titik.join(', '), nil(q.tebal, 'mm', 0), q.titik.length === 3 ? 'CST' : q.elemen, q.titik.length === 3 ? `${Math.max(q.nx, q.ny)}` : `${q.nx} × ${q.ny}`, M.cari(m.material, q.material)?.nama])} />}
    <H>Material dan Penampang</H><Tabel k={['Material', `E (${sat('MPa')})`, `γ (${sat('kN/m³')})`, `fy atau f'c (${sat('MPa')})`]} b={m.material.map((x) => [x.nama, nil(x.E, 'MPa', 0), nil(x.gamma, 'kN/m³', 1), nil(x.fy ?? x.fc, 'MPa', 1)])} />
    {m.batang.length > 0 && <Tabel k={['Penampang', 'Material', 'A (mm²)', 'I (mm⁴)']} b={Object.entries(h.sifatBatang || {}).map(([q, x]) => { const [id, putar] = q.split('|'), p = M.cari(m.penampang, id); return [p.nama + (putar === '1' ? ' (sumbu lemah)' : ''), p.jenis === 'desain' ? 'Gabungan' : M.cari(m.material, p.material)?.nama, fmt(x.A, 0), <>{x.I.toExponential(3).split('e+')[0].replace('.', ',')} × 10<sup>{x.I.toExponential(3).split('e+')[1]}</sup></>] })} />}
    <div className="pen">{m.penampang.filter((p) => p.jenis !== 'umum' && m.batang.some((q) => q.penampang === p.id)).map((p) => <figure key={p.id}><GambarPenampang p={p} material={m.material} w={220} h={180} /><figcaption>{p.nama}</figcaption></figure>)}</div>
    <H>Beban</H>{m.kasus.filter((k) => [...m.bebanTitik, ...m.bebanBatang, ...m.bebanBidang].some((q) => q.kasus === k.id)).map((k) => <G key={k.id} judul={`Beban: ${k.nama}${k.beratSendiri ? ` (termasuk ${fmt(k.beratSendiri, 2)} × berat sendiri)` : ''}`} kasus={k.id} />)}
    {m.kombinasi.length > 0 && <><H>Kombinasi Beban</H><Tabel k={['Kombinasi', ...m.kasus.map((k) => k.id), ...(RS ? ['RS'] : [])]} b={m.kombinasi.map((c) => [c.nama, ...m.kasus.map((k) => c.faktor[k.id] || 0), ...(RS ? [c.faktor.RS || 0] : [])])} /></>}
    {m.catatan && <><H>Keterangan</H><p style={{ whiteSpace: 'pre-wrap' }}>{m.catatan}</p></>}</Lembar> }

  const Hasil = ({ sumber }) => {
    const ta = { ...tampil, sumber }, set = ambilSet(h, ta), selubung = set.jenis === 'selubung', adaGaya = Object.values(set.batang).some((q) => q.M || q.Mmaks), g = (t, judul) => <G sumber={sumber} t={t} judul={judul} />
    const teg = teganganBatang(m, h.sifatBatang, set), adaT = teg && Object.keys(teg).length > 0
    let n = 1; const H = ({ children }) => <h2>{n++}. {children}</h2>
    return <Lembar judul={`Hasil Analisis: ${nama(sumber)}`}>
      {!selubung && <><H>Lendutan</H><G sumber={sumber} t={{ lendutan: true }} kasus={bebanTampil(ta, null)} judul="Bentuk lendutan" /></>}
      {adaGaya && set.jenis !== 'ragam' && <><H>Gaya Dalam</H>{g({ diagram: 'N' }, `Gaya aksial N (${sat('kN')}), tekan positif`)}{g({ diagram: 'V' }, `Gaya geser V (${sat('kN')})`)}{g({ diagram: 'M' }, `Momen lentur M (${sat('kN·m')}), digambar di sisi tarik`)}
        <Tabel k={['Gaya terbesar', 'Maksimum', 'Batang', 'Minimum', 'Batang']} b={['N', 'V', 'M'].map((q) => { const e = ekstrem(set, q), [a, c] = q === 'N' ? [e.min, e.maks] : [e.maks, e.min], f = q === 'N' ? -1 : 1, u = q === 'M' ? 'kN·m' : 'kN'; return [`${q} (${sat(u)})`, nil(a.v * f, u), a.b, nil(c.v * f, u), c.b] })} />
        <Tabel kecil k={['Batang', 'N maks', 'N min', 'V maks', 'V min', 'M maks', 'M min']} b={Object.entries(set.batang).filter(([, q]) => q.M || q.Mmaks).map(([k]) => { const e = ['N', 'V', 'M'].map((q) => ekstrem({ jenis: set.jenis, batang: { [k]: set.batang[k] } }, q)); return [k, nil(-e[0].min.v, 'kN', 1), nil(-e[0].maks.v, 'kN', 1), nil(e[1].maks.v, 'kN', 1), nil(e[1].min.v, 'kN', 1), nil(e[2].maks.v, 'kN·m', 1), nil(e[2].min.v, 'kN·m', 1)] })} /></>}
      {(adaT || Object.keys(set.bidang || {}).length > 0) && <><H>Tegangan</H>{adaT && <>{g({ bidang: 'sb' }, `Tegangan normal batang σ (${sat('MPa')}), tarik positif`)}<Tabel kecil k={['Batang', `σ maks (${sat('MPa')})`, `σ min (${sat('MPa')})`, `|τ| maks (${sat('MPa')})`, `von Mises (${sat('MPa')})`]} b={Object.entries(teg).map(([k, q]) => { const e = [6, 7, 5].map((c) => ekstremBatang({ [k]: q }, c)); return [k, nil(e[0].maks.v, 'MPa'), nil(e[0].min.v, 'MPa'), nil(Math.max(e[1].maks.v, -e[1].min.v), 'MPa'), nil(e[2].maks.v, 'MPa')] })} /></>}
        {Object.keys(set.bidang || {}).length > 0 && ['sx', 'sy', 'txy', 'vm'].map((q) => <G key={q} sumber={sumber} judul={`Tegangan bidang ${{ sx: 'σx', sy: 'σy', txy: 'τxy', vm: 'von Mises' }[q]} (${sat('MPa')})`} t={{ bidang: q }} />)}</>}
      {Object.keys(set.reaksi || {}).length > 0 && set.jenis !== 'ragam' && <><H>Reaksi Tumpuan</H>{g({ reaksi: true }, 'Reaksi tumpuan')}<Tabel k={['Titik', `Fx (${sat('kN')})`, `Fy (${sat('kN')})`, `M (${sat('kN·m')})`]} b={Object.entries(set.reaksi).filter(([k]) => !k.includes('#')).map(([k, r]) => [k, nil(r[0], 'kN'), nil(r[1], 'kN'), nil(r[2], 'kN·m')])} /></>}</Lembar>
  }
  const Gr = (p) => <figure className="grafik-lap"><Grafik w={640} h={260} {...p} /></figure>
  const Dinamik = () => { let n = 1; const H = ({ children }) => <h2>{n++}. {children}</h2>, r = h.riwayat, d = r?.arah === 'x' ? 0 : 1, atas = r && Object.entries(r.maks).reduce((p, [k, q]) => (q[d] > (p?.[1][d] ?? -1) ? [k, q] : p), null)[0]; return <Lembar judul="Hasil Analisis Dinamik dan Nonlinear">
    {h.modal && <><H>Ragam Getar</H><Tabel k={['Ragam', 'T (s)', 'f (Hz)', 'Massa X kumulatif (%)', 'Massa Y kumulatif (%)']} b={h.modal.ragam.map((r, i) => [String(i + 1), fmt(r.T, 4), r.f, r.kx * 100, r.ky * 100])} />{h.modal.ragam.slice(0, 3).map((r, i) => <G key={i} sumber={'modal|' + i} t={{ lendutan: true }} judul={`Ragam ${i + 1}, T = ${fmt(r.T, 4)} s`} />)}</>}
    {h.spektrum && <><H>Respons Spektrum SNI 1726:2019</H><Isian b={[['SDS', `${fmt(h.spektrum.kurva.SDS, 3)} g`], ['SD1', `${fmt(h.spektrum.kurva.SD1, 3)} g`], ['R', fmt(h.spektrum.R, 1)], ['Ie', fmt(h.spektrum.Ie, 2)], ['Gabungan ragam', h.spektrum.gabung], ['Partisipasi massa', `${fmt(h.spektrum.massaIkut * 100, 1)}%`], ['Gaya geser dasar', isi(h.spektrum.V, 'kN')], h.spektrum.statik && ['Geser statik ekuivalen', isi(h.spektrum.statik.V, 'kN')], h.spektrum.statik && ['Faktor skala gaya', fmt(h.spektrum.skala, 3)]]} /></>}
    {h.pushover && <><H>Pushover</H><Isian b={[['Titik kontrol', h.pushover.titik], ['λ maksimum', fmt(h.pushover.lamMaks, 4)], ['Akhir analisis', h.pushover.berhenti]]} /><Gr x={`Perpindahan ${h.pushover.titik} (${sat('mm')})`} y="Faktor beban λ" seri={[{ x: h.pushover.u.map((x) => ke(x, 'mm')), y: h.pushover.lam }]} />{h.pushover.urutan.length > 0 && <Tabel kecil k={['Sendi ke-', 'Batang', 'Letak (× L)', 'λ', `Perpindahan (${sat('mm')})`]} b={h.pushover.urutan.map((u, i) => { const q = h.pushover.sendi[u.sendi]; return [String(i + 1), q.batang, fmt(q.pos, 2), fmt(u.lam, 4), nil(h.pushover.u[u.langkah], 'mm', 2)] })} />}</>}
    {r && <><H>Riwayat Waktu</H><Isian b={[['Arah gempa', r.arah.toUpperCase()], [`Perpindahan maksimum ${atas}`, `${isi(r.maks[atas][d], 'mm')} pada t = ${fmt(r.maks[atas][2], 2)} s`], ['Geser dasar maksimum', isi(r.Vmaks, 'kN')]]} /><Gr x="Waktu (s)" y={`Perpindahan ${atas} (${sat('mm')})`} seri={[{ x: r.t, y: r.u[atas][d].map((x) => ke(x, 'mm')) }]} /><Gr x="Waktu (s)" y={`Geser dasar (${sat('kN')})`} seri={[{ x: r.t, y: r.V.map((x) => ke(x, 'kN')), warna: 'var(--seri2)' }]} /></>}</Lembar> }

  const D = desain && Object.entries(desain.batang).filter(([, d]) => !d.ikut), dinding = desain ? Object.entries(desain.bidang) : [], adaD = desain && (D.some(([, d]) => d.rasio !== null) || dinding.some(([, d]) => d.rasio !== null))
  const Ringkas = () => { let n = 1; const H = ({ children }) => <h2>{n++}. {children}</h2>, dapat = D.filter(([, d]) => d.rasio !== null), semuaR = [...dapat, ...dinding.filter(([, d]) => d.rasio !== null)].map(([, d]) => d.rasio); return <Lembar judul="Ringkasan Hasil Desain">
    <H>Rasio Desain</H><p className="simpul">Rasio terbesar seluruh elemen <Status r={Math.max(...semuaR)} /></p><G sumber={tampil.sumber} t={{ desain: true, beban: false }} judul="Rasio desain (perlu / kapasitas)" />
    {dapat.length > 0 && <><H>Rasio Tiap Batang</H><Tabel kecil k={['Batang', 'Penampang', 'Penentu', 'Kombinasi', 'Aksial–lentur', 'Geser', 'Lain', 'Rasio', '']} b={dapat.map(([id, d]) => { const r = (k) => { const c = terbesar(d, k); return c ? angkaR(c.rasio) : '–' }; return [d.fisik.join(', '), M.cari(m.penampang, M.cari(m.batang, id).penampang)?.nama, d.cek[0]?.nama, d.cek[0]?.komb, r('lentur'), r('geser'), r('lain'), <b key="r">{angkaR(d.rasio)}</b>, <Cocok key="s" r={d.rasio} />] })} />
      <H>Gaya Dalam Terfaktor Terbesar</H><Tabel kecil k={['Batang', `Tekan (${sat('kN')})`, `Tarik (${sat('kN')})`, `V (${sat('kN')})`, `M+ (${sat('kN·m')})`, `M− (${sat('kN·m')})`]} b={dapat.filter(([, d]) => d.gaya).map(([, d]) => { const g = d.gaya; return [d.fisik.join(', '), nil(Math.max(0, -Math.min(...g.Nmin)), 'kN', 1), nil(Math.max(0, ...g.Nmaks), 'kN', 1), nil(Math.max(...g.Vmaks.map(Math.abs), ...g.Vmin.map(Math.abs)), 'kN', 1), nil(Math.max(0, ...g.Mmaks), 'kN·m', 1), nil(Math.min(0, ...g.Mmin), 'kN·m', 1)] })} /></>}
    {dapat.some(([, d]) => d.tulangan) && <><H>Tulangan</H><Tabel kecil k={['Batang', 'Tulangan utama', 'Sengkang']} b={dapat.filter(([, d]) => d.tulangan).map(([, d]) => [d.fisik.join(', '), d.tulangan.tipe === 'balok' ? ['atas', 'bawah'].map((s) => `${s} ${['kiri', 'tengah', 'kanan'].map((z) => { const n = d.tulangan.lentur.find((x) => x[0] === s && x[1] === z)[2]; return n ? `${n}D${d.tulangan.D}` : '✕' }).join(' | ')}`).join('; ') : d.tulangan.utama, d.tulangan.sengkang.map((x) => x[1] + ' (' + x[0] + ')').join('; ')])} /></>}
    {dinding.length > 0 && <><H>Dinding Geser</H><Tabel k={['Dinding', 'Mendatar', 'Tegak', 'Ujung', 'Elemen batas', 'Rasio']} b={dinding.map(([k, d]) => [k, ...(d.tulangan ? [d.tulangan.mendatar, d.tulangan.tegak, d.tulangan.ujung, d.tulangan.batas || '–'] : ['–', '–', '–', '–']), d.rasio === null ? '–' : angkaR(d.rasio)])} /></>}
    {desain.simpangan.length > 0 && <><H>Simpangan Antar Tingkat</H><Tabel k={['Kasus', `Tingkat (${sat('m')})`, `Δ (${sat('mm')})`, `Izin (${sat('mm')})`, 'Rasio', '']} b={desain.simpangan.map((x) => [x.kasus, `${nil(x.y0, 'm')} – ${nil(x.y1, 'm')}`, nil(x.desain, 'mm'), nil(x.izin, 'mm'), fmt(x.rasio, 3), <Cocok key="s" r={x.rasio} />])} /></>}
    {D.some(([, d]) => d.rasio === null) && <p className="catatan">Belum didukung dan tidak didesain: {D.filter(([, d]) => d.rasio === null).flatMap(([, d]) => d.fisik).join(', ')}.</p>}</Lembar> }

  const sumber = [tampil.sumber, ...(h.selubung && tampil.sumber !== 'selubung' ? ['selubung'] : [])]
  const lembar = <>{o.model && <Model />}{o.hasil && sumber.map((k) => <Hasil key={k} sumber={k} />)}{o.hasil && (h.modal || h.spektrum || h.pushover || h.riwayat) && <Dinamik />}{o.desain && adaD && <Ringkas />}
    {o.desain && batangRinci(m, desain, o.rinci, o.pilih).map((id) => { const d = desain.batang[id]; return <Lembar key={id} padat judul={`Hasil Desain ${d.jenis === 'beton' ? (d.tulangan?.tipe === 'balok' ? 'Balok ' : 'Kolom ') : 'Batang '}${JENIS[d.jenis]}`}><LembarBatang m={m} h={d} id={id} /></Lembar> })}
    {o.desain && o.rinci !== 'tidak' && dinding.filter(([, d]) => d.rasio !== null).map(([id, d]) => <Lembar key={id} padat judul="Hasil Desain Dinding Geser"><LembarDinding m={m} h={d} id={id} /></Lembar>)}</>
  const html = `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>${m.nama.replace(/[<&]/g, '')} - Laporan burgam.stud</title><style>${CSS}</style></head><body><button onclick="print()">Cetak atau simpan PDF</button>${renderToStaticMarkup(lembar)}</body></html>`
  return pakaiTerang(html)
}

const CSS = `@page{size:A4;margin:10mm 13mm 12mm;@bottom-center{content:counter(page) " / " counter(pages);font:9pt "Times New Roman",serif}}
*{box-sizing:border-box}body{font:11pt/1.4 "Times New Roman",serif;color:#111;background:#e4e8ec;margin:0;padding:10mm 0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
body>button{position:fixed;top:12px;right:16px;padding:8px 14px;font:14px "Segoe UI",sans-serif;background:#1f5fa8;color:#fff;border:0;border-radius:4px;cursor:pointer}
.lembar{width:210mm;margin:0 auto 10mm;background:#fff;border-collapse:collapse;box-shadow:0 1px 6px #0003;display:table;border:12mm solid #fff;border-width:12mm 13mm}
.lembar>thead>tr>td,.lembar>tfoot>tr>td,.lembar>tbody>tr>td{padding:0}
.kop-judul{display:flex;align-items:flex-end}.kop-judul b{font-size:12pt;width:42mm}h1{font-size:15pt;margin:0 0 1mm;flex:1;text-align:center;padding-right:42mm}
.kop{width:100%;border-collapse:collapse;border-top:1.2px solid #111;border-bottom:1.2px solid #111;font-size:10pt;margin-bottom:4mm}.kop{table-layout:fixed}.kop th{background:#dbe6f2;text-align:left;width:22mm;border:1px solid #111;padding:1.2mm 2mm}.kop td{border-bottom:1px solid #111;padding:1.2mm 2mm;height:7mm}.kop tr:last-child td{border-bottom:0}.kop .logo{width:20mm;text-align:center;border:0}.kop img{height:11mm}
.kaki{display:flex;justify-content:space-between;border-top:1.2px solid #111;font-size:8.5pt;padding-top:1.5mm;margin-top:5mm}
h2{font-size:13pt;font-weight:400;margin:5mm 0 2mm;break-after:avoid}.isi>p,.isi>table,.isi>div{margin-left:7mm;width:calc(100% - 7mm)}
.isian{border-collapse:collapse}.isian td{padding:.6mm 0;vertical-align:top}.isian td:first-child{width:42mm}
.data{border-collapse:collapse;font-size:10pt;margin-bottom:4mm}.data th{background:#eef3f8;font-weight:700;border-top:1px solid #111;border-bottom:1px solid #111}.data th,.data td{padding:.7mm 2mm;text-align:right}.data td{border-bottom:1px solid #d5dce3}.data tr:last-child td{border-bottom:1px solid #111}.data th:first-child,.data td:first-child{text-align:left}.kecil{font-size:9pt}
.periksa{border-collapse:collapse;width:100%}.periksa td{padding:.6mm 0;vertical-align:top}.periksa td:first-child{width:60mm}.periksa td:last-child{white-space:nowrap;text-align:left;width:52mm}.rinci td{font-size:8.5pt;color:#55606b;padding:0 0 1.2mm 4mm!important;white-space:normal!important}
.ok{color:#1f3fb8}.gagal{color:#c0392b;font-weight:700}.dua-kolom{display:flex;gap:6mm;align-items:flex-start;break-inside:avoid}.dua-kolom>.isian{flex:1}.dua-kolom>svg{width:58mm;flex:none}.pm-kolom>svg{width:112mm}.pm-kolom>table{flex:1}
.tiga-kolom,.potongan,.pen{display:flex;gap:4mm;flex-wrap:wrap}.tiga-kolom figure,.potongan figure{flex:1;min-width:48mm}.pen figure{width:45mm}.pen svg{width:45mm}.tengah{text-align:center}.tengah svg{width:150mm}
figure{margin:0 0 4mm;break-inside:avoid}.isi>figure{margin-left:7mm}.isi>figure>svg{width:100%;border:1px solid #c9d3dd}figcaption{text-align:center;font-size:10pt}.ket{font-size:9pt;margin-left:4mm}.ket i{display:inline-block;width:7mm;height:.8mm;margin:0 1.5mm 1mm 4mm}
.pm text{font:11px "Times New Roman",serif}.gaya text{font:16px "Times New Roman",serif}.pm .sb{font-size:11px;font-weight:700}.pratinjau .g-ukur{font-size:12px}.grafik text{font-size:11px}.g-kisi line{stroke:#d5dce3}.g-sumbu line{stroke:#444}.catatan{font-size:9pt;color:#55606b}.simpul{font-weight:700}
.isi>h2:first-child{margin-top:0}.padat .kop{margin-bottom:2.5mm}.padat .kop td,.padat .kop th{height:6mm;padding:.6mm 2mm}.padat .kaki{margin-top:2mm}.padat{font-size:9.5pt;line-height:1.18}.padat h2{font-size:11.5pt;margin:2.6mm 0 1.2mm}.padat .data{font-size:9pt;margin-bottom:2mm}.padat .kecil{font-size:8.5pt}.padat .data td,.padat .data th{padding:.4mm 2mm}.padat .isian td,.padat .periksa td{padding:.3mm 0}.padat .rinci td{font-size:8pt;padding-bottom:.6mm!important}.padat figure{margin-bottom:1.5mm}.padat .pm-kolom>svg{width:80mm}.padat .dua-kolom>.pratinjau{width:47mm}.padat p{margin-top:.8mm;margin-bottom:.8mm}.padat figcaption{font-size:9pt}.sam{display:flex;gap:6mm;align-items:center;break-inside:avoid}.sam svg{width:50mm;height:36mm;flex:none}tr{break-inside:avoid}
@media print{body{background:#fff;padding:0}body>button{display:none}.lembar{width:100%;margin:0;border:0;box-shadow:none;break-after:page}.lembar:last-child{break-after:auto}}`
