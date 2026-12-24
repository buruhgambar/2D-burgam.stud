// Penyimpan keadaan aplikasi: model, riwayat undo, pilihan, alat aktif, dan hasil analisis.
import { useSyncExternalStore } from 'react'
import { modelBaru, lengkapi, bersihkan, pakaiSpektrum } from './model.js'
import { setSatuan } from './satuan.js'
import { tolak } from './validasi.js'
import { ONLINE, lewatStreamlit } from './online.js'
import { proyekLokal } from './proyekLokal.js'

const KUNCI = 'burgam.model'
// data dari nama aplikasi sebelumnya dipindah sekali saja
try { for (const k of ['model', 'setelan', 'berkas']) { const v = localStorage.getItem('run2d.' + k); if (v !== null) { if (localStorage.getItem('burgam.' + k) === null) localStorage.setItem('burgam.' + k, v); localStorage.removeItem('run2d.' + k) } } } catch { /* penyimpanan browser tidak tersedia */ }
const KOSONG = { titik: [], batang: [], bidang: [], anotasi: [] }
const SETELAN = 'burgam.setelan'

function awal() {
  try {
    const s = localStorage.getItem(KUNCI)
    if (s) return lengkapi(JSON.parse(s))
  } catch { /* simpanan rusak: mulai dari model baru */ }
  return modelBaru()
}

function awalSetelan() {
  let t = {}
  try { t = JSON.parse(localStorage.getItem(SETELAN)) || {} } catch { /* setelan rusak: pakai bawaan */ }
  const h = { tema: 'perangkat', kanvas: 'asli', kisiJenis: 'garis', kisiTampil: true, satuan: 'SI', ...t }
  setSatuan(h.satuan)
  return h
}
function awalBerkas() { try { return localStorage.getItem('burgam.berkas') || null } catch { return null } }
const gelap = matchMedia('(prefers-color-scheme: dark)')
function pasangTema() { document.documentElement.dataset.tema = s.setelan.tema === 'perangkat' ? (gelap.matches ? 'gelap' : 'terang') : s.setelan.tema }
export function aturSetelan(t) {
  const h = { ...s.setelan, ...t }
  setSatuan(h.satuan)
  atur({ setelan: h })
  pasangTema()
  try { localStorage.setItem(SETELAN, JSON.stringify(h)) } catch { /* tidak fatal */ }
}
export function aturBerkas(b) { atur({ berkas: b, belumSimpan: false }); try { b ? localStorage.setItem('burgam.berkas', b) : localStorage.removeItem('burgam.berkas') } catch { /* tidak fatal */ } }

let s = {
  model: awal(), lalu: [], depan: [], pilih: KOSONG, alat: 'pilih', kasus: 'DL', kisi: 1, snap: true,
  param: { P: 10, M: 10, putar: 'lawan', q: 10, q1: 0, q2: 10, naik: 1, turun: 1, arah: 'bawah', atas: 20, bawah: 0, panjang: null, tebal: 200, sudut: 4, k: 10000, kr: 1000, segmen: 16, jenisBusur: 'tiga' },
  setelan: awalSetelan(), berkas: awalBerkas(), pilihBanyak: false, idHasil: null, desain: null, desainSibuk: false,
  hasil: null, terkunci: false, proses: null, pesan: null, dialog: null, paskan: 0, belumSimpan: false,
  tampil: { sumber: '', langkah: 0, diagram: '', lendutan: true, reaksi: false, nilai: true, beban: true, skalaD: 1, skalaU: 1, bidang: 'sy', animasi: false, kecepatan: 1, noTitik: false, noBatang: false, label: false, sumbu: false, panjang: false, ekstrusi: false, tiga: false, desain: false },
}
if (!s.model.kasus.some((k) => k.id === s.kasus)) s.kasus = s.model.kasus[0]?.id ?? ''
const pendengar = new Set()
pasangTema()
gelap.addEventListener('change', pasangTema)
export const ambil = () => s
export function atur(p) {
  s = { ...s, ...(typeof p === 'function' ? p(s) : p) }
  pendengar.forEach((f) => f())
}
export function useToko(pilih) {
  return useSyncExternalStore((f) => { pendengar.add(f); return () => pendengar.delete(f) }, () => pilih(s))
}
export const aturTampil = (t) => atur((s) => ({ tampil: { ...s.tampil, ...t } }))
export const aturParam = (t) => atur((s) => ({ param: { ...s.param, ...t } }))

let tunda
function simpanOtomatis() {
  clearTimeout(tunda)
  tunda = setTimeout(() => {
    try { localStorage.setItem(KUNCI, JSON.stringify(s.model)) } catch { pesan('Penyimpanan otomatis gagal. Simpan model ke berkas.', true) }
  }, 300)
}

let tundaPesan
export function pesan(teks, salah = false) {
  clearTimeout(tundaPesan)
  atur({ pesan: teks ? { teks, salah } : null })
  if (teks && !salah) tundaPesan = setTimeout(() => atur({ pesan: null }), 5000)
}

// Ubah model. fn menerima salinan yang boleh dimodifikasi; nilai baliknya diteruskan.
// gabung: perubahan beruntun dengan kunci sama menjadi satu langkah undo.
let gabungLalu = null
// desain: pengaturan desain boleh diubah walaupun model terkunci, karena tidak memengaruhi analisis.
export function ubah(fn, gabung = null, desain = false) {
  if ((s.terkunci && !desain) || s.proses) { pesan('Model terkunci. Tekan "Buka kunci" untuk mengubahnya.', true); return }
  const m = structuredClone(s.model)
  let r
  try {
    r = fn(m)
    const t = tolak(m, s.model)
    if (t) throw new Error(t)
  } catch (e) { pesan(e.message, true); return }
  const lalu = gabung && gabung === gabungLalu ? s.lalu : [...s.lalu.slice(-99), s.model]
  gabungLalu = gabung
  atur({ model: m, lalu, depan: [], pilih: saring(m, s.pilih), belumSimpan: true, pesan: s.pesan?.salah ? null : s.pesan,
    kasus: m.kasus.some((k) => k.id === s.kasus) ? s.kasus : m.kasus[0]?.id ?? '' })
  simpanOtomatis()
  return r
}
const saring = (m, p) => Object.fromEntries(['titik', 'batang', 'bidang', 'anotasi'].map((k) => {
  const ada = new Set(m[k].map((x) => x.id))
  return [k, (p[k] || []).filter((i) => ada.has(i))]
}))
function lompat(dari, ke) {
  if (s.terkunci || !s[dari].length) return
  gabungLalu = null
  const m = s[dari].at(-1)
  atur({ model: m, [dari]: s[dari].slice(0, -1), [ke]: [...s[ke], s.model], pilih: saring(m, s.pilih), belumSimpan: true,
    kasus: m.kasus.some((k) => k.id === s.kasus) ? s.kasus : m.kasus[0]?.id ?? '' })
  simpanOtomatis()
}
export const urungkan = () => lompat('lalu', 'depan')
export const ulangi = () => lompat('depan', 'lalu')

export function muatModel(m, berkas = null) {
  m = bersihkan(lengkapi(m))
  gabungLalu = null
  atur({ model: m, lalu: [], depan: [], pilih: KOSONG, hasil: null, terkunci: false, kasus: m.kasus[0]?.id ?? '', alat: 'pilih',
    paskan: s.paskan + 1, belumSimpan: false, pesan: null, desain: null, tampil: { ...s.tampil, animasi: false, desain: false } })
  aturBerkas(berkas)
  simpanOtomatis()
}

export const pilihKosong = KOSONG
export const pilihSatu = (jenis, id, tambah) => atur((s) => {
  if (!tambah) return { pilih: { ...KOSONG, [jenis]: [id] } }
  const ada = s.pilih[jenis].includes(id)
  return { pilih: { ...s.pilih, [jenis]: ada ? s.pilih[jenis].filter((x) => x !== id) : [...s.pilih[jenis], id] } }
})

// ------------------------------------------------------------------ server
export async function minta(alamat, isi) {
  if (ONLINE) {
    if (alamat.startsWith('proyek')) return proyekLokal(alamat, isi)
    const { kode, teks } = await lewatStreamlit(alamat, isi), j = JSON.parse(teks)
    if (kode !== 200) throw new Error(j.pesan || `Kesalahan server (${kode}).`)
    return j
  }
  let r
  try {
    r = await fetch('/api/' + alamat, isi === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(isi) })
  } catch { throw new Error('Program Python tidak menjawab. Pastikan jendela aplikasi masih terbuka.') }
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.pesan || j.detail || `Kesalahan server (${r.status}).`)
  return j
}
// Berkas besar (CSV matriks) sebagai Blob; galat membawa kode statusnya.
export async function mintaBerkas(alamat) {
  if (!ONLINE) { const r = await fetch('/api/' + alamat); if (!r.ok) throw Object.assign(new Error(`Kesalahan server (${r.status}).`), { kode: r.status }); return r.blob() }
  const { kode, teks } = await lewatStreamlit(alamat)
  if (kode !== 200) throw Object.assign(new Error(JSON.parse(teks).pesan), { kode })
  return new Blob([teks], { type: 'text/csv;charset=utf-8' })
}
const jeda = (ms) => new Promise((f) => setTimeout(f, ms))

const TAHAP = { pdelta: 'Analisis P-Delta', modal: 'Analisis modal', spektrum: 'Respons spektrum', pushover: 'Pushover', riwayat: 'Riwayat waktu' }
export function daftarTahap(m) {
  const a = { ...m.analisis, spektrum: { aktif: m.analisis.spektrum.aktif || pakaiSpektrum(m) } }, t = ['Analisis linear']
  if (a.pdelta.aktif) t.push(TAHAP.pdelta)
  if (a.modal.aktif || a.spektrum.aktif || a.riwayat.aktif) t.push(TAHAP.modal)
  for (const k of ['spektrum', 'pushover', 'riwayat']) if (a[k].aktif) t.push(TAHAP[k])
  return t
}

// Halaman baru dengan mesin lama membuat hasil tidak lengkap, jadi dicegah sejak awal.
export async function mesinBaru() {
  const h = await minta('hidup')
  if (h.usang === false) return true
  pesan('Mesin aplikasi masih versi lama. Simpan proyek, lalu buka lagi burgam.stud.bat dan muat ulang halaman ini.', true)
  return false
}
export async function jalankan() {
  if (s.proses || s.terkunci) return
  // model diperiksa dulu, supaya kesalahan tidak baru ketahuan setelah menunggu lama
  try {
    if (!(await mesinBaru())) return
    const { daftar } = await minta('cek', s.model)
    if (daftar.some((d) => d.tingkat === 'salah')) { atur({ dialog: { nama: 'cek', daftar } }); pesan('Analisis belum dijalankan. Perbaiki dulu kesalahan di daftar.', true); return }
  } catch (e) { pesan(e.message, true); return }
  if (s.proses || s.terkunci) return
  const p = { persen: 0, tahap: 'Menyiapkan model', daftar: daftarTahap(s.model), mulai: Date.now(), id: null }
  atur({ proses: p, pesan: null, dialog: null, alat: 'pilih' })
  try {
    const { id } = await minta('jalankan', s.model)
    atur({ proses: { ...s.proses, id } })
    for (;;) {
      await jeda(ONLINE ? 400 : 120)
      const t = await minta('status/' + id)
      if (s.proses?.batal) { atur({ proses: null }); pesan('Analisis dibatalkan.'); return }
      atur({ proses: { ...s.proses, persen: t.persen, tahap: t.tahap } })
      if (t.selesai) {
        if (t.pesan) throw new Error(t.pesan)
        break
      }
    }
    const h = await minta('hasil/' + id)
    if (h.pesan) throw new Error(h.pesan)
    atur({ proses: { ...s.proses, persen: 100, tahap: 'Selesai' } })
    await jeda(900)
    const sumber = h.pushover ? 'pushover' : h.riwayat ? 'riwayat' : 'linear|k:' + s.kasus
    const g = Object.entries(h.galat || {})
    atur({ proses: null, hasil: h, idHasil: id, desain: null, terkunci: true, pilih: s.pilih,
      tampil: { ...s.tampil, sumber, langkah: h.pushover ? h.pushover.langkah.length - 1 : 0, lendutan: true, animasi: false, desain: false } })
    if (g.length) pesan(g.map(([k, v]) => `${TAHAP[k] || k}: ${v}`).join(' '), true)
    else if (h.peringatan.length) pesan(h.peringatan.join(' '), true)
    else pesan('Analisis selesai.')
  } catch (e) {
    const batal = s.proses?.batal
    atur({ proses: null })
    batal ? pesan('Analisis dibatalkan.') : pesan(e.message, true)
  }
}
// ------------------------------------------------------------------ desain dan proyek
export async function hitungDesain(usulan) {
  if (!s.idHasil) return
  atur({ desainSibuk: true })
  try {
    const d = await minta('desain/' + s.idHasil, { model: s.model, usulan })
    atur({ desain: d, desainSibuk: false, tampil: { ...s.tampil, desain: true, tiga: s.tampil.tiga, animasi: false } })
    return d
  } catch (e) {
    atur({ desainSibuk: false, desain: null, tampil: { ...s.tampil, desain: false } })
    pesan(e.message === 'Analisis tidak ditemukan.' ? 'Hasil analisis di server sudah tidak ada. Jalankan analisis lagi.' : e.message, true)
  }
}
export async function simpanProyek(nama, timpa) {
  try {
    const r = await minta('proyek/simpan', { nama, model: s.model, timpa })
    if (r.ada) return 'ada'
    aturBerkas(nama)
    pesan(`Tersimpan sebagai proyek "${nama}".`)
    return 'ok'
  } catch (e) { pesan(e.message, true); return 'gagal' }
}
export const simpanCepat = () => (s.berkas ? simpanProyek(s.berkas, true) : atur({ dialog: { nama: 'simpan' } }))

export function batalkan() {
  if (!s.proses) return
  atur({ proses: { ...s.proses, batal: true } })
  if (s.proses.id) minta('batal/' + s.proses.id, {}).catch(() => {})
}
export function bukaKunci() {
  atur({ terkunci: false, hasil: null, idHasil: null, desain: null, dialog: null, pesan: null, tampil: { ...s.tampil, animasi: false, desain: false } })
}
