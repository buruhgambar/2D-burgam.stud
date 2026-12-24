// Proyek versi online: tersimpan di browser masing-masing (IndexedDB), tidak pernah dikirim ke server.
// Bentuk jawabannya sama dengan backend/proyek.py.
const PESANAN = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i
export function rapikanNama(n) {
  n = (n || '').trim().replace(/\.+$/, '')
  // eslint-disable-next-line no-control-regex
  if (!n || n.length > 100 || /[\\/:*?"<>|\x00-\x1f]/.test(n) || PESANAN.test(n)) throw new Error('Nama proyek tidak boleh kosong atau memuat karakter \\ / : * ? " < > |.')
  return n
}
let db
const buka = () => (db ??= new Promise((ok, gagal) => {
  const r = indexedDB.open('burgam', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('proyek', { keyPath: 'nama' })
  r.onsuccess = () => ok(r.result)
  r.onerror = () => { db = undefined; gagal(new Error('Penyimpanan browser tidak tersedia. Matikan mode penyamaran, atau pakai File > Kirim salinan ke Unduhan.')) }
}))
const jalan = async (mode, f) => {
  const d = await buka()
  return new Promise((ok, gagal) => {
    const t = d.transaction('proyek', mode), r = f(t.objectStore('proyek'))
    t.oncomplete = () => ok(r.result)
    t.onerror = t.onabort = () => gagal(new Error('Proyek gagal disimpan di browser. Ruang penyimpanannya mungkin penuh.'))
  })
}
export async function proyekLokal(alamat, isi) {
  if (alamat === 'proyek') return { folder: null, proyek: (await jalan('readonly', (s) => s.getAll())).map(({ nama, waktu }) => ({ nama, waktu })).sort((a, b) => b.waktu - a.waktu) }
  const nama = rapikanNama(isi.nama), ada = await jalan('readonly', (s) => s.get(nama))
  if (alamat === 'proyek/simpan') {
    if (ada && !isi.timpa) return { ada: true }
    await jalan('readwrite', (s) => s.put({ nama, waktu: Date.now() / 1000, model: isi.model }))
    navigator.storage?.persist?.()                          // minta browser tidak membuangnya saat ruang menipis
    return { ada: false }
  }
  if (!ada) throw new Error(`Proyek ${nama} tidak ditemukan.`)
  if (alamat === 'proyek/buka') return ada.model
  await jalan('readwrite', (s) => s.delete(nama))
  return { ok: true }
}
