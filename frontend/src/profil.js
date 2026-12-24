// Profil WF dan H-Beam: ukuran dari tabel pemasok pilihan pengguna, r (radius sudut) dari JIS G 3192.
// WF 298x149 memakai tebal badan 5,5 mm karena beratnya (384 kg/12 m) hanya cocok dengan 5,5, bukan 6.
const WF = [[150, 75, 5, 7, 8], [198, 99, 4.5, 7, 11], [200, 100, 5.5, 8, 11], [248, 124, 5, 8, 12], [250, 125, 6, 9, 12],
  [298, 149, 5.5, 8, 13], [300, 150, 6.5, 9, 13], [346, 174, 6, 9, 14], [350, 175, 7, 11, 14], [396, 199, 7, 11, 16],
  [400, 200, 8, 13, 16], [450, 200, 9, 14, 18], [500, 200, 10, 16, 20], [588, 300, 12, 20, 28], [600, 200, 11, 17, 22],
  [700, 300, 13, 24, 28], [800, 300, 14, 26, 28], [900, 300, 16, 28, 28]]
const H = [[100, 100, 6, 8, 10], [125, 125, 6.5, 9, 10], [150, 150, 7, 10, 11], [200, 200, 8, 12, 13], [250, 250, 9, 14, 16],
  [300, 300, 10, 15, 18], [350, 350, 12, 19, 20], [400, 400, 13, 21, 22]]
const jadi = (awal) => ([h, b, tw, tf, r]) => ({ nama: `${awal} ${h}×${b}×${tw}×${tf}`.replace(/\./g, ','), jenis: 'I', h, b, tw, tf, r })
// Kanal C canai dingin JIS G 3350 (h, b, bibir, t) dan ukuran rangka atap yang umum di pasaran.
const C = [[75, 35, 8, 0.75], [75, 35, 8, 1], [100, 50, 20, 2.3], [100, 50, 20, 3.2], [125, 50, 20, 2.3], [125, 50, 20, 3.2], [150, 50, 20, 2.3], [150, 50, 20, 3.2], [150, 65, 20, 2.3], [150, 65, 20, 3.2], [200, 75, 20, 2.3], [200, 75, 20, 3.2]]
export const KANAL = C.map(([h, b, bibir, t]) => ({ nama: `C ${h}×${b}×${bibir}×${String(t).replace('.', ',')}`, jenis: 'C', h, b, bibir, t }))
export const PROFIL = [...WF.map(jadi('WF')), ...H.map(jadi('H'))]
