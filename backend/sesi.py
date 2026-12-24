"""Analisis milik satu pengguna, dipakai bersama oleh versi PC (server.py) dan online (streamlit_app.py)."""
import collections
import json
import os
import re
import subprocess
import sys
import threading
import time
import uuid

import cek
import desain as modul_desain
import dinamik
from pekerja import _bersih
from penampang import Galat, Penampang, mander
from rangka import Rangka

SINI = os.path.dirname(os.path.abspath(__file__))
POLA = re.compile(r"^\[\s*(\d+)%\] (.+)$")
TUNGGU = "Menunggu giliran"
# perhitungan desain dan penampang menyimpan hasil antara di memori bersama, jadi dijalankan bergantian
HITUNG = threading.RLock()


class Tolak(Exception):
    """Permintaan yang tidak bisa dilayani, beserta kode HTTP-nya."""

    def __init__(self, kode, pesan):
        super().__init__(pesan)
        self.kode, self.pesan = kode, pesan


class Antrean:
    """Membatasi jumlah analisis yang berjalan bersamaan di satu server; yang lain menunggu berurutan."""

    def __init__(self, maks):
        self.maks, self.jalan = maks, 0
        self.tunggu, self.cv = collections.deque(), threading.Condition()

    def masuk(self, t):
        with self.cv:
            self.tunggu.append(t)
            while not t["batal"] and (self.jalan >= self.maks or self.tunggu[0] is not t):
                self.cv.wait(0.5)
            self.tunggu.remove(t)
            if not t["batal"]:
                self.jalan += 1
            self.cv.notify_all()
            return not t["batal"]

    def keluar(self):
        with self.cv:
            self.jalan -= 1
            self.cv.notify_all()


class Sesi:
    """Satu pengguna. Hanya hasil analisis terakhirnya yang disimpan."""

    def __init__(self, kerja, antrean=None, batas_waktu=None, batas_titik=None):
        self.kerja, self.antrean = kerja, antrean
        self.batas_waktu, self.batas_titik = batas_waktu, batas_titik
        self.tugas, self.kunci, self.terakhir = {}, threading.Lock(), time.time()

    # ---- daur hidup
    def _hentikan(self, t):
        t["batal"] = True
        p = t["proses"]
        if p and p.poll() is None:
            p.kill()

    def bersihkan(self):
        with self.kunci:
            self._bersihkan()

    def _bersihkan(self):
        for i, t in list(self.tugas.items()):
            self._hentikan(t)
            t["utas"].join(10)
            for f in (t["masuk"], t["keluar"], t["log"]):
                try:
                    os.remove(f)
                except OSError:
                    pass
            del self.tugas[i]

    @property
    def sibuk(self):
        return any(not t["selesai"] for t in list(self.tugas.values()))

    def _kerjakan(self, t):
        giliran = False
        try:
            if self.antrean:
                giliran = self.antrean.masuk(t)
                if not giliran:
                    return
            t["tahap"] = "Menyiapkan model"
            with open(t["log"], "w", encoding="utf-8") as log:
                p = subprocess.Popen([sys.executable, os.path.join(SINI, "pekerja.py"), t["masuk"], t["keluar"]], stdout=subprocess.PIPE,
                                     stderr=log, stdin=subprocess.DEVNULL, text=True, encoding="utf-8", errors="replace",
                                     env={**os.environ, "PYTHONIOENCODING": "utf-8"})
            t["proses"] = p
            if t["batal"]:                       # dibatalkan tepat saat proses dibuat
                p.kill()

            def habis():
                t["habis"] = True
                p.kill()
            jam = threading.Timer(self.batas_waktu, habis) if self.batas_waktu else None
            if jam:
                jam.daemon = True
                jam.start()
            for baris in p.stdout:
                c = POLA.match(baris.strip())
                if c:
                    t["persen"], t["tahap"] = int(c[1]), c[2]
                    if c[2] not in t["daftar"]:
                        t["daftar"].append(c[2])
            p.wait()
            if jam:
                jam.cancel()
            with open(t["log"], encoding="utf-8", errors="replace") as f:
                t["galat"] = f.read()[-1500:]
        except Exception as e:
            t["galat"] = f"{type(e).__name__}: {e}"
        finally:
            if giliran:
                self.antrean.keluar()
            t["selesai"] = True

    # ---- permintaan
    def _ambil(self, i):
        t = self.tugas.get(i)
        if not t:
            raise Tolak(404, "Analisis tidak ditemukan.")
        return t

    def _hasil(self, i):
        t = self._ambil(i)
        if not t["selesai"] or not os.path.exists(t["keluar"]):
            raise Tolak(409, "Analisis belum selesai.")
        return t["keluar"]

    def jalankan(self, m):
        if self.batas_titik:
            n = len(m["titik"]) + sum((int(b.get("nx") or 1) + 1) * (int(b.get("ny") or 1) + 1) for b in m.get("bidang", []))
            if n > self.batas_titik:
                raise Galat(f"Model ini punya sekitar {n} titik, melebihi batas versi online ({self.batas_titik}). "
                            "Kurangi pembagian bidangnya, atau jalankan di versi PC.")
        with self.kunci:
            self._bersihkan()
            i = uuid.uuid4().hex[:12]
            a, b, c = (os.path.join(self.kerja, i + x) for x in (".masuk.json", ".hasil.json", ".log"))
            with open(a, "w", encoding="utf-8") as f:
                json.dump(m, f)
            t = self.tugas[i] = {"proses": None, "masuk": a, "keluar": b, "log": c, "persen": 0, "tahap": TUNGGU if self.antrean else "Menyiapkan model",
                                 "daftar": [], "selesai": False, "batal": False, "habis": False, "galat": ""}
            t["utas"] = threading.Thread(target=self._kerjakan, args=(t,), daemon=True)
            t["utas"].start()
        return {"id": i}

    def status(self, i):
        t = self._ambil(i)
        h = {k: t[k] for k in ("persen", "tahap", "daftar", "selesai")}
        if h["selesai"] and not os.path.exists(t["keluar"]):
            h["pesan"] = (f"Analisis dihentikan karena melebihi {self.batas_waktu / 60:.0f} menit. Kurangi pembagian bidang atau durasi gempanya, "
                          "atau jalankan di versi PC.") if t["habis"] else "Analisis berhenti tanpa hasil. " + (t["galat"].strip().splitlines() or [""])[-1]
        return h

    def hasil(self, i):
        """Letak berkas hasil analisis."""
        return self._hasil(i)

    def batal(self, i):
        self._hentikan(self._ambil(i))
        return {"ok": True}

    def matriks(self, i, bebas=False, ringkas=False):
        """Baris CSV seluruh matriks kekakuan global, dihitung ulang dari model yang dianalisis."""
        with open(self._ambil(i)["masuk"], encoding="utf-8") as f:
            return Rangka(json.load(f)).siapkan().baris_csv(bebas, ringkas)

    def desain(self, i, d):
        """Desain memakai gaya dalam hasil analisis i dan pengaturan desain dari model terbaru."""
        with open(self._hasil(i), encoding="utf-8") as f:
            h = json.load(f)
        with HITUNG:
            return _bersih(modul_desain.desain(d["model"], h, d.get("usulan")))


def penampang(d):
    """Sifat satu penampang; 'kurva' meminta momen-kelengkungan dan interaksi P-M."""
    mat = {x["id"]: x for x in d["material"]}
    p = Penampang(d["penampang"], mat, bool(d.get("putar")))
    h = {"sifat": p.ringkas()}
    if not p.umum:
        lemah = Penampang(d["penampang"], mat, True)
        h["sifat"]["Iy"], h["sifat"]["Zy"] = lemah.I, lemah.Z
    k = d.get("kurva")
    if k:
        N, P0 = float(k.get("N") or 0), float(k.get("P0") or 0)
        for nama, t in (("positif", 1), ("negatif", -1)):
            h[nama] = p.momen_kelengkungan(N, t, P0)
        h["interaksi"] = p.interaksi()
    return h


UMUM = {
    "penampang": penampang,
    "mander": lambda d: mander(**{k: float(v) for k, v in d.items()}),
    "spektrum": dinamik.spektrum,
    "cek": lambda m: {"daftar": cek.periksa(m)},
}


def layani(s, alamat, isi):
    """Jalankan satu permintaan halaman untuk sesi s. Mengembalikan (kode, teks)."""
    s.terakhir = time.time()
    jalur, _, tanya = alamat.partition("?")
    nama, _, i = jalur.partition("/")
    try:
        if nama in UMUM and not i:
            with HITUNG:
                h = _bersih(UMUM[nama](isi))
        elif nama == "hidup":
            h = {"aplikasi": "burgam.stud", "usang": False}
        elif nama == "jalankan":
            h = s.jalankan(isi)
        elif nama in ("status", "batal"):
            h = getattr(s, nama)(i)
        elif nama == "desain":
            h = s.desain(i, isi)
        elif nama == "hasil":
            with open(s.hasil(i), encoding="utf-8") as f:
                return 200, f.read()
        elif nama == "matriks":
            return 200, "".join(s.matriks(i, "bebas=true" in tanya, "ringkas=true" in tanya))
        else:
            return 404, json.dumps({"pesan": "Permintaan tidak dikenal."})
        return 200, json.dumps(h, ensure_ascii=False)
    except Tolak as e:
        return e.kode, json.dumps({"pesan": e.pesan})
    except Galat as e:
        return 400, json.dumps({"pesan": str(e)})
    except (KeyError, TypeError, ValueError) as e:
        return 400, json.dumps({"pesan": f"Data belum lengkap atau salah ({type(e).__name__}: {e})."})


class Pusat:
    """Semua pengguna versi online di satu server, beserta pembersihan sesi yang ditinggalkan."""

    def __init__(self, kerja, maks=2, batas_waktu=300, batas_titik=2600, diam_analisis=180, diam_hasil=7200, jeda=15):
        self.kerja, self.antrean = kerja, Antrean(maks)
        self.batas_waktu, self.batas_titik = batas_waktu, batas_titik
        self.diam_analisis, self.diam_hasil = diam_analisis, diam_hasil
        self.daftar, self.kunci = [], threading.Lock()
        threading.Thread(target=self._jaga, args=(jeda,), daemon=True).start()

    def baru(self):
        s = Sesi(self.kerja, self.antrean, self.batas_waktu, self.batas_titik)
        with self.kunci:
            self.daftar.append(s)
        return s

    def catat(self, s):
        with self.kunci:
            if s not in self.daftar:
                self.daftar.append(s)

    def sapu(self):
        """Hentikan analisis yang halamannya sudah ditutup dan hapus hasil yang lama tidak dibuka."""
        kini = time.time()
        with self.kunci:
            d = list(self.daftar)
        for s in d:
            diam = kini - s.terakhir
            if diam > self.diam_hasil:
                s.bersihkan()
                with self.kunci:
                    if s in self.daftar and not s.tugas:
                        self.daftar.remove(s)
            elif s.sibuk and diam > self.diam_analisis:
                s.bersihkan()

    def _jaga(self, jeda):
        while True:
            time.sleep(jeda)
            try:
                self.sapu()
            except Exception as e:
                print("Pembersihan sesi gagal:", e, file=sys.stderr)
