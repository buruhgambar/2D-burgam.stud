// Grafik garis XY serbaguna dengan pembacaan nilai saat kursor lewat.
import { useId, useState } from 'react'
import { fmt, ringkas } from './format.js'
import { Ikon, namaBerkas, unduhPNG } from './komponen.jsx'
import { pakaiTerang } from './Gambar.jsx'

// Aturan gaya grafik disertakan karena berkas gambar tidak membaca CSS halaman.
const GAYA = '<style>text{font:11px "Times New Roman",serif;fill:#444}.g-kisi line{stroke:#ddd}.g-sumbu line{stroke:#8a8a8a}.g-sumbu text{font-size:12px}</style>'
function simpanGrafik(e, nama) {
  const s = e.currentTarget.parentElement.querySelector('svg.grafik'), [, , w, h] = s.getAttribute('viewBox').split(' ').map(Number), k = w < 500 ? 2 : 1
  unduhPNG(`${GAYA}<g transform="scale(${k})">${pakaiTerang(s.innerHTML)}</g>`, w * k, h * k, namaBerkas(nama))
}

function tik(a, b, n = 5) {
  const r = b - a || 1, p = 10 ** Math.floor(Math.log10(r / n)), k = [1, 2, 2.5, 5, 10].find((q) => r / (q * p) <= n) * p, h = []
  for (let v = Math.ceil(a / k - 1e-9) * k; v <= b + 1e-9 * r; v += k) h.push(Math.abs(v) < 1e-9 * r ? 0 : v)
  const d = Math.max(0, -Math.floor(Math.log10(k) + 1e-9)) + (Math.abs(k / p - 2.5) < 1e-6 ? 1 : 0)
  return h.map((v) => [v, fmt(v, Math.min(d, 6))])
}
export const TombolGambar = ({ nama }) => <button className="simpan-gambar kecil" title="Simpan grafik ini (PNG)" aria-label="Simpan grafik ini" onClick={(e) => simpanGrafik(e, nama)}><Ikon n="unduh" u={15} /></button>

export default function Grafik({ seri, x, y, w = 272, h = 200, tanda = [], klik, samaNol = true, legenda = true }) {
  const [k, setK] = useState(null), id = useId()
  const ada = seri.filter((s) => s.x.length)
  if (!ada.length) return null
  const semuaX = ada.flatMap((s) => [min(s.x), maks(s.x)]), semuaY = ada.flatMap((s) => [min(s.y), maks(s.y)])
  let [x0, x1, y0, y1] = [Math.min(...semuaX), Math.max(...semuaX), Math.min(...semuaY), Math.max(...semuaY)]
  if (samaNol) { x0 = Math.min(0, x0); y0 = Math.min(0, y0); y1 = Math.max(0, y1); x1 = Math.max(0, x1) }
  if (x1 - x0 < 1e-12) x1 = x0 + 1
  const p = (y1 - y0 || 1) * 0.06
  y1 += p; if (y0 < 0) y0 -= p
  const L = 50, B = 36, A = 8 + (legenda && ada.length > 1 ? 16 : 0), R = 12
  const X = (v) => L + ((v - x0) / (x1 - x0)) * (w - L - R), Y = (v) => h - B - ((v - y0) / (y1 - y0)) * (h - A - B)
  const gerak = (e) => {
    const r = e.currentTarget.getBoundingClientRect(), mx = ((e.clientX - r.left) / r.width) * w, my = ((e.clientY - r.top) / r.height) * h
    let t = null
    ada.forEach((s, i) => s.x.forEach((v, n) => { const d = Math.hypot(X(v) - mx, (Y(s.y[n]) - my) * 0.6); if (!t || d < t.d) t = { d, i, n } }))
    setK(t)
  }
  const s = k && ada[k.i]
  return <svg viewBox={`0 0 ${w} ${h}`} className="grafik" onPointerMove={gerak} onPointerLeave={() => setK(null)} onClick={() => k && klik?.(k.n, k.i)} role="img" aria-label={`${y} terhadap ${x}`}>
    <clipPath id={id}><rect x={L} y={A} width={w - L - R} height={h - A - B} /></clipPath>
    <g className="g-kisi">{tik(x0, x1, w > 400 ? 8 : 4).map(([v, t]) => <g key={t}><line x1={X(v)} x2={X(v)} y1={A} y2={h - B} /><text x={X(v)} y={h - B + 13} textAnchor="middle">{t}</text></g>)}
      {tik(y0, y1, h > 260 ? 7 : 5).map(([v, t]) => <g key={t}><line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} /><text x={L - 4} y={Y(v) + 4} textAnchor="end">{t}</text></g>)}</g>
    <g className="g-sumbu"><line x1={L} x2={w - R} y1={Y(Math.max(y0, 0))} y2={Y(Math.max(y0, 0))} /><line x1={X(Math.max(x0, 0))} x2={X(Math.max(x0, 0))} y1={A} y2={h - B} />
      <text x={(L + w - R) / 2} y={h - 5} textAnchor="middle">{x}</text><text transform={`translate(11,${(A + h - B) / 2}) rotate(-90)`} textAnchor="middle">{y}</text></g>
    <g clipPath={`url(#${id})`}>{ada.map((q, i) => <path key={i} d={'M' + q.x.map((v, n) => `${X(v).toFixed(1)},${Y(q.y[n]).toFixed(1)}`).join('L')} fill="none" stroke={q.warna || 'var(--seri1)'} strokeWidth="1.8" strokeDasharray={q.putus ? '6 4' : null} strokeLinejoin="round" />)}</g>
    {tanda.map((t, i) => <circle key={i} cx={X(t.x)} cy={Y(t.y)} r={t.r || 4.5} fill={t.warna || 'var(--seri2)'} stroke="var(--g-latar)" strokeWidth="1.2"><title>{t.judul}</title></circle>)}
    {legenda && ada.length > 1 && ada.map((q, i) => <g key={i} transform={`translate(${L + (i * (w - L)) / ada.length},10)`}><line x2="18" stroke={q.warna} strokeWidth="2" strokeDasharray={q.putus ? '5 3' : null} /><text x="22" y="4" className="g-legenda">{q.nama}</text></g>)}
    {s && <g pointerEvents="none"><circle cx={X(s.x[k.n])} cy={Y(s.y[k.n])} r="4" fill={s.warna || 'var(--seri1)'} stroke="var(--g-latar)" strokeWidth="1.5" />
      <text className="g-baca" x={X(s.x[k.n]) > w * 0.6 ? X(s.x[k.n]) - 8 : X(s.x[k.n]) + 8} y={Math.max(A + 12, Y(s.y[k.n]) - 8)} textAnchor={X(s.x[k.n]) > w * 0.6 ? 'end' : 'start'}>{ringkas(s.x[k.n])} ; {ringkas(s.y[k.n])}</text></g>}
  </svg>
}
const min = (a) => a.reduce((p, q) => Math.min(p, q), Infinity), maks = (a) => a.reduce((p, q) => Math.max(p, q), -Infinity)
