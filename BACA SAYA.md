# burgam.stud

Aplikasi analisis struktur 2D: rangka, bidang (CST dan Q4), penampang rancangan, nonlinier, dan dinamik.

## Menjalankan

Klik dua kali `burgam.stud.bat`. Browser terbuka di `http://127.0.0.1:8127`. Biarkan jendela hitamnya terbuka selama aplikasi dipakai.

## Menyimpan pekerjaan

- **Simpan (Ctrl+S)** menyimpan proyek ke folder `Proyek` di dalam folder aplikasi ini. Yang pertama kali menanyakan nama, selanjutnya langsung memperbarui berkas yang sama.
- **Buka proyek** menampilkan semua proyek di folder itu.
- Satu versi sebelumnya disimpan sebagai `.lama`. Proyek yang dibuang dipindah ke `Proyek/Dibuang`.
- Untuk pindah ke PC lain, salin berkas `.burgam.json`-nya, lalu buka lewat **File > Ambil dari berkas lain**.
- Ikon kecil di pojok kanan atas kanvas menyimpan gambar yang sedang tampil (PNG berlatar putih). Grafik punya ikon yang sama di pojok kanan bawahnya.
- Selain itu, model terakhir selalu diingat browser, jadi menutup tab tidak menghilangkan pekerjaan.

## Animasi dan tegangan

- Dengan **Lendutan** aktif, batang dan bidangnya sendiri yang bergerak; bentuk semula tinggal garis tipis. Diagram N, V, M, tegangan, beban, dan ekstrusi ikut menempel di elemen yang bergerak.
- Tombol **Animasi** menumbuhkan beban statik dari nol sampai penuh. Riwayat waktu dan pushover diputar menurut langkahnya.
- Tegangan batang dihitung elastis: σ = N/A − M y/I dan τ = V Q/(I b), tarik positif. Penampang beton dianggap belum retak; penampang gabungan ditransformasi ke material acuannya. Batang yang tampak terlalu tipis digambar minimal 12 piksel supaya warnanya terbaca.

- Warna tegangan juga tampil di tampilan 3D, dan skala warnanya ikut di gambar PNG yang disimpan.

## Pola dorong pushover

- **Otomatis: ragam getar utama** atau **sebanding massa**: gaya dorong dihitung dari massa struktur, jadi tidak perlu membuat beban mendatar. Jumlahnya sama dengan berat struktur, sehingga λ = V/W.
- Bisa juga memakai kasus beban sendiri, asalkan kasus itu sudah berisi beban.
- Kalau sendi plastis sudah leleh akibat beban tetap saja, aplikasi memberi tahu batang mana yang leleh.

## Bidang segitiga dan beban trapesium

- **Bidang kotak** memakai empat sudut (boleh miring), **Bidang segitiga** tiga sudut. Bidang yang berbagi satu sisi penuh otomatis dibagi sama banyak supaya menyatu. Bentuk lain disusun dari keduanya.
- **Beban trapesium**: isi besar beban serta panjang bagian naik dan turunnya.

## Laporan

Tombol **Laporan** membuka pilihan isi: data model, hasil analisis, ringkasan desain, dan lembar rinci tiap batang (rasio terbesar tiap penampang, batang terpilih, atau semua). Desain dihitung otomatis bila belum pernah dihitung. Instansi dan penyusun diisi di dialog yang sama.

## Pencegahan kesalahan

- Perubahan yang membuat model salah langsung ditolak dengan penjelasan: batang atau bidang ganda dan bertumpuk, bidang menyilang, jaring terlalu rapat, pegas di arah yang sudah ditahan tumpuan, sendi plastis di ujung yang sudah sendi, ukuran penampang yang tidak mungkin, serta gempa statik dan RS dalam satu kombinasi.
- Beban sejenis di tempat, arah, dan kasus yang sama menggantikan yang lama, tidak menumpuk.
- Model dan pengaturan analisis diperiksa dulu setiap kali **Jalankan Analisis** ditekan. Kalau ada kesalahan, analisis tidak dimulai.

## Di HP dan tablet

- Alat ada di deretan bawah (HP mendatar: di kiri) dan bisa digeser. Tombol di pojok kanan bawah kanvas membuka isian alat, properti, atau rincian hasil.
- Ketuk untuk menggambar atau memilih, cubit dua jari untuk memperbesar, seret satu jari di tempat kosong untuk menggeser gambar. Tahan dan geser jari dulu bila letak titiknya perlu ditepatkan; titik baru ditaruh saat jari diangkat.
- **Pilih banyak** di baris atas menggantikan tombol Shift.

## Versi online (Streamlit)

- `streamlit_app.py` memasang tampilan yang sama di dalam Streamlit. Coba di PC lewat `coba versi online.bat`.
- Tiap pengunjung punya analisis sendiri. Paling banyak dua analisis berjalan bersamaan; berikutnya menunggu giliran. Satu analisis paling lama 10 menit, dan model paling banyak sekitar 2.600 titik jaring.
- Proyek versi online tersimpan di browser masing-masing, tidak di server. Untuk pindah perangkat, pakai **File > Kirim salinan ke Unduhan**, lalu **Ambil dari berkas lain** di perangkat baru.
- Setelah kode tampilan diubah, jalankan `npm run build` di folder `frontend` sebelum push, karena Streamlit memakai isi `frontend/dist`.
- `.github/workflows/uji.yml` menjalankan semua uji di Linux setiap push. `.github/workflows/jaga-bangun.yml` membuka aplikasi tiap 6 jam supaya tidak tidur; alamatnya diisi di GitHub: Settings > Secrets and variables > Actions > Variables, dengan nama `STREAMLIT_URL`.

## Isi folder

| Folder | Isi |
|---|---|
| `backend/` | Mesin hitung dan server Python |
| `frontend/src/` | Kode tampilan React |
| `frontend/dist/` | Hasil bangun yang dibuka browser, jangan dihapus |
| `Proyek/` | Proyek yang kamu simpan |
| `uji/` | Pengujian otomatis |
| `.venv/` | Python khusus aplikasi ini |

| Berkas backend | Fungsi |
|---|---|
| `penampang.py` | Sifat penampang, momen-kelengkungan, interaksi P–M |
| `bidang.py` | Elemen CST dan Q4, tegangan, gaya potongan dinding |
| `rangka.py` | Data model dan solver kekakuan NumPy |
| `mesin.py` | OpenSeesPy: linear, P-Delta, pushover, riwayat waktu |
| `dinamik.py` | Modal dan respons spektrum SNI 1726:2019 |
| `desain.py` | Mengatur desain: menyatukan batang segaris, memilih peraturan, batas lendutan |
| `d_baja.py` | SNI 1729:2020 |
| `d_beton.py` | SNI 2847:2019 |
| `d_kayu.py` | SNI 7973:2013 |
| `d_ringan.py`, `strip.py` | SNI 7971:2013, Metode Kekuatan Langsung dengan strip hingga |
| `d_gempa.py` | Detail SRPMM/SRPMK, rangka momen baja SNI 7860, simpangan antar tingkat |
| `d_dinding.py` | Dinding geser SNI 2847 Pasal 11 dan 18.10 |
| `d_sambungan.py` | Sambungan baja SNI 1729 Bab J |
| `gabung.py` | Kombinasi beban yang memuat respons spektrum |
| `cek.py` | Pemeriksa model |
| `proyek.py` | Simpan dan buka proyek |
| `pekerja.py` | Menjalankan semua analisis di proses terpisah |
| `server.py` | Penghubung halaman dan analisis |

## Perjanjian tanda

- Satuan: kN, m, derajat Celsius. Ukuran penampang mm, tegangan MPa.
- N yang ditampilkan positif berarti tekan.
- M positif berarti sisi bawah batang mendatar tertarik (untuk batang yang digambar dari kiri ke kanan). Momen digambar di sisi tarik.

## Batasan yang perlu diingat

- Deformasi geser batang diabaikan (Euler-Bernoulli). SAP2000 memasukkannya secara bawaan, jadi lendutan bisa sedikit berbeda.
- Sendi plastis terpusat: Mp dihitung dari gaya aksial beban tetap, tidak berubah selama didorong, dan kekuatannya tidak turun sesudah CP. IO, LS, dan CP hanya penanda warna.
- Metode serat: interaksi N–M penuh, beton tanpa kuat tarik (Concrete01), tanpa tekuk tulangan dan tanpa slip.
- Jacketing: beton lama dan baru dianggap menyatu penuh. Beban awal kolom lama hanya masuk ke kurva momen-kelengkungan, tidak ke analisis struktur.
- Bidang selalu elastis linear. Batang yang bertemu bidang tidak menyalurkan momen ke bidang.
- P–M dan sendi plastis belum memperhitungkan tekuk.
- Gaya respons spektrum diskalakan ke gaya geser statik ekuivalen (SNI 1726 Pasal 7.9.1.4.1) untuk arah X. Tipe struktur untuk periode Ta dipilih di Pengaturan analisis.
- Hanya lentur satu arah (2D).

## Desain elemen

Jalankan analisis dengan kombinasi terfaktor, lalu tekan **Desain SNI**. Metodenya DFBK (LRFD).

| Bahan | Diperiksa | Belum diperiksa |
|---|---|---|
| Baja | Tekan (termasuk tekuk torsi dan elemen langsing), tarik, lentur dengan tekuk torsi lateral, geser, kombinasi H1, lendutan | Tumpu badan |
| Beton | Tulangan lentur balok, sengkang, tulangan kolom lewat P–M, kelangsingan, rasio tulangan | Torsi, penyaluran, retak |
| Dinding geser | Geser, P–M, tulangan minimum, elemen batas khusus | Tekuk keluar bidang, geser gesek, bukaan, balok perangkai |
| Gempa SRPMM/SRPMK | Kapasitas geser balok dan kolom, sengkang kekang, kolom kuat balok lemah, geser joint, kelangsingan dan pengekang baja, simpangan antar tingkat | Sambungan terprakualifikasi SNI 7972, sambungan lewatan, rangka bresing |
| Sambungan baja | Pelat sirip, pelat sayap momen beserta kolom J10, pelat buhul, pelat landas | Jebol beton angkur (SNI 2847 Pasal 17), las pelat buhul ke batang utama |
| Kayu | Lentur dengan CL, tekan dengan CP, tarik, geser, kombinasi, kelangsingan | Tumpu tegak lurus serat, sambungan, rangkak |
| Baja ringan | Kanal C berbibir: tekuk global, lokal, distorsi, geser, kombinasi | Tumpu badan, sekrup, lubang, sumbu lemah |

- Panjang tekuk bawaan sepanjang batang dan K = 1. **Periksa jarak pengekang lateral (Lb) dan panjang keluar bidang (Ly) tiap batang**, karena model 2D tidak mengetahuinya.
- Untuk portal bergoyang, aktifkan P-Delta. Tanpa itu pengaruh goyangan tidak masuk.
- Detail gempa dipilih di **Pengaturan desain > Sistem struktur**. Sambungan dipilih di panel desain setelah mengeklik batang bajanya.
- Respons spektrum ikut kombinasi lewat kolom **RS**. Hasilnya berupa rentang (statik ± spektrum), dan desain memeriksa semua pasangan tanda N dan M.
- Kalau P-Delta aktif, bagian statiknya memakai P-Delta, sedangkan bagian spektrumnya tetap linear.
- Jangan memakai kasus gempa statik (E) dan RS di kombinasi yang sama, karena gempanya terhitung dua kali.
- Batang lengkung dihitung sebagai rangkaian segmen lurus.
- SNI 7971 mengadopsi AS/NZS 4600 (Australia), bukan AISI (Amerika).
- Rumus ditulis dari peraturannya dan diuji dengan contoh hitungan, tetapi hasilnya tetap harus diperiksa insinyur sebelum dipakai membangun.

## Mengubah program

```
cd frontend
npm install
npm run build
```

Menjalankan uji:

```
.venv\Scripts\python.exe -m pytest uji -q
```
