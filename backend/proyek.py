"""Penyimpanan proyek sebagai berkas di folder Proyek."""
import json
import os
import re
import shutil
import time

from penampang import Galat

AKAR = os.environ.get("BURGAM_PROYEK") or os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "Proyek")
EKOR = ".burgam.json"
TERLARANG = re.compile(r'[\\/:*?"<>|\x00-\x1f]')
PESANAN = {"con", "prn", "aux", "nul", *(f"{a}{i}" for a in ("com", "lpt") for i in range(1, 10))}


def _jalur(nama):
    nama = (nama or "").strip().rstrip(".")
    if not nama or len(nama) > 100 or TERLARANG.search(nama) or nama.split(".")[0].lower() in PESANAN:
        raise Galat('Nama proyek tidak boleh kosong atau memuat karakter \\ / : * ? " < > |.')
    return os.path.join(AKAR, nama + EKOR)


def daftar():
    os.makedirs(AKAR, exist_ok=True)
    h = []
    for f in os.scandir(AKAR):
        if f.is_file() and f.name.endswith(EKOR):
            s = f.stat()
            h.append({"nama": f.name[:-len(EKOR)], "waktu": s.st_mtime, "ukuran": s.st_size})
    return {"folder": AKAR, "proyek": sorted(h, key=lambda x: -x["waktu"])}


def buka(nama):
    p = _jalur(nama)
    if not os.path.exists(p):
        raise Galat(f"Proyek {nama} tidak ditemukan.")
    try:
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    except ValueError:
        raise Galat(f"Berkas proyek {nama} rusak. Salinan sebelumnya mungkin ada di {os.path.basename(p)}.lama.") from None


def simpan(nama, model, timpa):
    p = _jalur(nama)
    if os.path.exists(p) and not timpa:
        return {"ada": True}
    os.makedirs(AKAR, exist_ok=True)
    with open(p + ".tmp", "w", encoding="utf-8") as f:
        json.dump(model, f, ensure_ascii=False, indent=1)
    if os.path.exists(p):
        shutil.copy2(p, p + ".lama")                    # satu versi sebelumnya selalu disimpan
    os.replace(p + ".tmp", p)
    return {"ada": False, "jalur": p}


def buang(nama):
    """Dipindah ke subfolder, tidak dihapus permanen."""
    p = _jalur(nama)
    if not os.path.exists(p):
        raise Galat(f"Proyek {nama} tidak ditemukan.")
    s = os.path.join(AKAR, "Dibuang")
    os.makedirs(s, exist_ok=True)
    os.replace(p, os.path.join(s, f"{nama.strip()} {time.strftime('%Y%m%d-%H%M%S')}{EKOR}"))
    return {"ok": True}
