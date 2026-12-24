// Pembacaan hasil analisis: menyatukan bentuk data dari semua jenis analisis.
import { fmt } from './format.js'

export function daftarSumber(h, m) {
  if (!h) return []
  const nama = (k) => (k[0] === 'k' ? m.kasus : m.kombinasi).find((x) => x.id === k.slice(2))?.nama || k.slice(2)
  const g = [
    { grup: 'Kasus beban', isi: Object.keys(h.linear).filter((k) => k[0] === 'k').map((k) => ['linear|' + k, nama(k)]) },
    { grup: 'Kombinasi', isi: Object.keys(h.linear).filter((k) => k[0] === 'c').map((k) => ['linear|' + k, nama(k)]) },
  ]
  if (h.selubung) g.push({ grup: 'Selubung', isi: [['selubung', 'Selubung kombinasi']] })
  if (h.pdelta) g.push({ grup: 'P-Delta', isi: Object.keys(h.pdelta).map((k) => ['pdelta|' + k, `P-Delta: ${nama(k)}`]) })
  if (h.modal) g.push({ grup: 'Ragam getar', isi: h.modal.ragam.map((r, i) => ['modal|' + i, `Ragam ${i + 1}: T = ${fmt(r.T, 3)} s`]) })
  if (h.spektrum) g.push({ grup: 'Dinamik', isi: [['spektrum', `Respons spektrum arah ${h.spektrum.arah.toUpperCase()}`]] })
  if (h.pushover) g.push({ grup: 'Pushover', isi: [['pushover', 'Pushover per langkah']] })
  if (h.riwayat) g.push({ grup: 'Riwayat waktu', isi: [['riwayat', 'Riwayat waktu'], ['selubungRiwayat', 'Selubung riwayat waktu']] })
  return g.filter((x) => x.isi.length)
}

// Set hasil yang sedang ditampilkan: {titik, batang, reaksi, bidang, jenis, sendi, judul}
export function ambilSet(h, t) {
  if (!h) return null
  const [s, k] = t.sumber.split('|')
  const n = (d) => d[Math.min(Math.max(t.langkah, 0), d.length - 1)]
  if (s === 'linear' && h.linear[k]) return { ...h.linear[k], jenis: h.linear[k].jenis || 'statik' }
  if (s === 'pdelta' && h.pdelta?.[k]) return { ...h.pdelta[k], jenis: h.pdelta[k].jenis || 'statik' }
  if (s === 'selubung' && h.selubung) return { batang: h.selubung, titik: {}, reaksi: {}, jenis: 'selubung' }
  if (s === 'selubungRiwayat' && h.riwayat) return { batang: h.riwayat.selubung, titik: {}, reaksi: {}, jenis: 'selubung' }
  if (s === 'modal' && h.modal) return { ...h.modal.ragam[+k].set, jenis: 'ragam' }
  if (s === 'spektrum' && h.spektrum) return { ...h.spektrum.set, jenis: 'spektrum' }
  if (s === 'pushover' && h.pushover) return { ...n(h.pushover.langkah), jenis: 'statik', infoSendi: h.pushover.sendi }
  if (s === 'riwayat' && h.riwayat) return { ...n(h.riwayat.bingkai), jenis: 'statik', infoSendi: h.riwayat.sendi }
  return null
}
// Semua set pada sumber yang sama, supaya skala gambar tetap ketika bilah digeser.
export function setSekeluarga(h, t) {
  const s = t.sumber.split('|')[0]
  if (s === 'pushover') return h.pushover.langkah
  if (s === 'riwayat') return h.riwayat.bingkai
  const a = ambilSet(h, t)
  return a ? [a] : []
}

export function ekstrem(set, q) {
  let maks = null, min = null
  const uji = (v, b, s) => {
    if (v === undefined || v === null) return
    if (!maks || v > maks.v) maks = { v, b, s }
    if (!min || v < min.v) min = { v, b, s }
  }
  for (const [id, b] of Object.entries(set.batang)) {
    if (set.jenis === 'selubung') {
      b.s.forEach((s, i) => { uji(b[q + 'maks'][i], id, s); uji(b[q + 'min'][i], id, s) })
    } else if (b[q]) {
      b[q].forEach((v, i) => uji(v, id, b.s[i]))
      if (q === 'M' && b.puncak) for (const [s, v] of [b.puncak.Mmaks, b.puncak.Mmin]) uji(v, id, s)
    }
  }
  return { maks, min }
}

export const SATUAN = { N: 'kN', V: 'kN', M: 'kN·m' }
export const BIDANG = [['sx', 'σx'], ['sy', 'σy'], ['txy', 'τxy'], ['s1', 'σ1'], ['s2', 'σ2'], ['vm', 'von Mises']]
// Tegangan yang bisa ditampilkan: enam pertama milik bidang; tiga di antaranya dan dua terakhir juga berlaku untuk batang.
export const TEGANGAN = [...BIDANG, ['sb', 'σ batang'], ['tb', 'τ batang']]
export const TINGKAT = [['Elastis', 'var(--muka)'], ['Leleh', 'var(--seri3)'], ['> IO', 'var(--seri1)'], ['> LS', 'var(--gembok)'], ['> CP', 'var(--seri2)']]
