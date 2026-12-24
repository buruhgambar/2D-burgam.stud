// Garis tepi penampang (mm) untuk gambar ekstrusi dan tampilan 3D.
const kotak = (b, h) => [[-b / 2, -h / 2], [b / 2, -h / 2], [b / 2, h / 2], [-b / 2, h / 2]]
const bulat = (d, n = 28) => Array.from({ length: n }, (_, i) => [(d / 2) * Math.cos((2 * Math.PI * i) / n), (d / 2) * Math.sin((2 * Math.PI * i) / n)])
function profilI({ h, b, tw, tf, r = 0 }) {
  const q = [[b / 2, h / 2], [b / 2, h / 2 - tf]]
  if (r) for (let i = 0; i <= 4; i++) { const a = Math.PI / 2 + (i * Math.PI) / 8; q.push([tw / 2 + r + r * Math.cos(a), h / 2 - tf - r + r * Math.sin(a)]) } else q.push([tw / 2, h / 2 - tf])
  const k = [...q, ...q.slice().reverse().map(([x, y]) => [x, -y])]
  return [...k, ...k.slice().reverse().map(([x, y]) => [-x, y])]
}
export function tepi(p) {
  switch (p.jenis) {
    case 'persegi': return { luar: kotak(p.b, p.h) }
    case 'lingkaran': case 'tulangan': return { luar: bulat(p.d, p.jenis === 'tulangan' ? 10 : 28) }
    case 'pipa': return { luar: bulat(p.d), lubang: bulat(p.d - 2 * p.t) }
    case 'kotak': return { luar: kotak(p.b, p.h), lubang: kotak(p.b - 2 * p.t, p.h - 2 * p.t) }
    case 'I': return { luar: profilI(p) }
    case 'C': { const x = p.b / 2, y = p.h / 2, d = p.bibir, t = p.t, a = [[x, y - d], [x, y], [-x, y]], i = [[-x + t, y - t], [x - t, y - t], [x - t, y - d]], n = (q) => q.slice().reverse().map(([u, v]) => [u, -v]); return { luar: [...a, ...n(a), ...n(i), ...i] } }
    case 'U': { const x = p.b / 2, y = p.h / 2; return { luar: [[x, y], [-x, y], [-x, -y], [x, -y], [x, -y + p.tf], [-x + p.tw, -y + p.tf], [-x + p.tw, y - p.tf], [x, y - p.tf]] } }
    case 'poligon': return { luar: p.titik }
    case 'umum': { const h = p.h || 300; return { luar: kotak(Math.max(20, p.A / h), h) } }
    default: return null
  }
}
export function bagianPenampang(p) {
  const d = p.jenis === 'desain' ? p.bentuk : [{ ...p, x: 0, y: 0, sudut: 0 }]
  return d.filter((b) => b.material !== 'lubang').map((b) => {
    const t = tepi(b)
    if (!t) return null
    const s = ((b.sudut || 0) * Math.PI) / 180, c = Math.cos(s), n = Math.sin(s), g = (q) => q.map(([x, y]) => [(b.x || 0) + c * x - n * y, (b.y || 0) + n * x + c * y])
    return { luar: g(t.luar), lubang: t.lubang && g(t.lubang), material: b.material, jenis: b.jenis }
  }).filter(Boolean)
}
// Garis memanjang yang terlihat dari samping: tepi luar dan batas sayap, dalam mm dari titik tengah.
export function garisSamping(p, putar) {
  if (p.jenis === 'desain') {
    const y = bagianPenampang(p).filter((b) => b.jenis !== 'tulangan').flatMap((b) => { const v = b.luar.map((q) => q[putar ? 0 : 1]); return [Math.min(...v), Math.max(...v)] })
    return y.length ? { luar: [Math.min(...y), Math.max(...y)], dalam: [...new Set(y.map((v) => Math.round(v)))] } : null
  }
  if (p.jenis === 'lingkaran' || p.jenis === 'pipa') return { luar: [-p.d / 2, p.d / 2], dalam: p.jenis === 'pipa' ? [-p.d / 2 + p.t, p.d / 2 - p.t] : [], putus: true }
  const H = putar ? p.b : p.h
  if (!H) return null
  const dalam = p.jenis === 'I' || p.jenis === 'U' ? (putar ? [-p.tw / 2, p.tw / 2] : [H / 2 - p.tf, -H / 2 + p.tf]) : p.jenis === 'kotak' || p.jenis === 'C' ? [H / 2 - p.t, -H / 2 + p.t] : []
  return { luar: [-H / 2, H / 2], dalam, putus: p.jenis === 'kotak' || p.jenis === 'C' || putar }
}
