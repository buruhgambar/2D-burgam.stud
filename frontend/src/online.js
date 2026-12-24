// Jembatan ke Streamlit. Di versi online halaman ini berada di dalam bingkai Streamlit, jadi permintaan ke
// Python dikirim sebagai nilai komponen dan jawabannya kembali sebagai argumen. Versi PC tidak memakainya.
export const ONLINE = typeof location !== 'undefined' && window.parent !== window && new URLSearchParams(location.search).has('streamlitUrl')

const kirim = (type, isi = {}) => window.parent.postMessage({ isStreamlitMessage: true, type, ...isi }, '*')
const awalan = Math.random().toString(36).slice(2), menunggu = new Map()
let nomor = 0, antre = Promise.resolve()

async function buka(j) {
  if (!j.gz) return j.isi
  const b = Uint8Array.from(atob(j.isi), (c) => c.charCodeAt(0))
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
}
export function mulai() {
  if (!ONLINE) return
  addEventListener('message', (e) => {
    if (e.source !== window.parent || e.data?.type !== 'streamlit:render') return
    const j = e.data.args?.jawaban, t = j && menunggu.get(j.id)
    if (t) { menunggu.delete(j.id); t(j) }
  })
  document.documentElement.classList.add('online')
  kirim('streamlit:componentReady', { apiVersion: 1 })
  kirim('streamlit:setFrameHeight', { height: 800 })
}
// Satu permintaan pada satu waktu, karena nilai baru membuat Streamlit menghentikan yang sebelumnya.
function satu(alamat, isi) {
  const id = `${awalan}-${++nomor}`, nilai = { id, alamat, isi: isi === undefined ? null : isi }
  return new Promise((ok, gagal) => {
    const pos = (n) => kirim('streamlit:setComponentValue', { value: { ...nilai, n }, dataType: 'json' })
    // sambungan yang sempat putus membuat permintaan hilang, jadi dikirim ulang sekali
    const ulang = setTimeout(() => pos(2), 45000), habis = setTimeout(() => { menunggu.delete(id); gagal(new Error('Server tidak menjawab. Muat ulang halaman ini; model terakhirmu tetap tersimpan di browser.')) }, 120000)
    menunggu.set(id, (j) => { clearTimeout(ulang); clearTimeout(habis); buka(j).then((teks) => ok({ kode: j.kode, teks }), gagal) })
    pos(1)
  })
}
export function lewatStreamlit(alamat, isi) {
  const h = antre.then(() => satu(alamat, isi))
  antre = h.catch(() => {})
  return h
}
