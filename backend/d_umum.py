"""Alat bersama untuk semua modul desain elemen."""
import numpy as np

from penampang import Galat


class TidakDidukung(Galat):
    """Penampang atau kondisi yang belum bisa didesain; batang lain tetap diproses."""


class Lembar:
    """Kumpulan pemeriksaan satu batang; untuk tiap nama disimpan kombinasi yang paling menentukan."""

    def __init__(self):
        self.cek, self.catatan, self.data = {}, [], []

    def tambah(self, nama, pasal, perlu, kuat, satuan, komb, rinci=(), rasio=None):
        if rasio is None:
            rasio = abs(perlu) / kuat if kuat > 1e-12 else (0.0 if abs(perlu) < 1e-9 else 99.0)
        rasio = min(float(rasio), 99.0)
        lama = self.cek.get(nama)
        if lama is None or rasio > lama["rasio"]:
            self.cek[nama] = {"nama": nama, "pasal": pasal, "perlu": perlu, "kuat": kuat, "satuan": satuan,
                              "komb": komb, "rasio": rasio, "rinci": [list(r) for r in rinci]}

    def catat(self, teks):
        if teks not in self.catatan:
            self.catatan.append(teks)

    def hasil(self, jenis, **k):
        d = sorted(self.cek.values(), key=lambda c: -c["rasio"])
        r = d[0]["rasio"] if d else 0.0
        return {"_w": self, "jenis": jenis, "rasio": r, "status": "aman" if r <= 1.0005 else "gagal", "cek": d,
                "catatan": self.catatan, "data": self.data, **k}


def segarkan(h, tambahan=()):
    """Susun ulang daftar pemeriksaan setelah lembarnya ditambah, lalu buang data internal."""
    w = h.get("_w")
    if w:
        h["cek"] = sorted([*w.cek.values(), *tambahan], key=lambda c: -c["rasio"])
        h["catatan"] = w.catatan
        h["rasio"] = h["cek"][0]["rasio"] if h["cek"] else 0.0
        h["status"] = "aman" if h["rasio"] <= 1.0005 else "gagal"
    for k in [k for k in h if k.startswith("_")]:
        del h[k]
    return h


def faktor_cb(x, M, a, b):
    """Cb dari momen seperempat bentang pada segmen tak terkekang [a, b] (F1-1 / 3.3.3.2)."""
    m = np.abs(np.interp(np.linspace(a, b, 5), x, M))
    k = (x >= a) & (x <= b)
    mk = max(np.abs(M[k]).max(initial=0), m.max())
    if mk < 1e-9:
        return 1.0
    return float(min(3.0, 12.5 * mk / (2.5 * mk + 3 * m[1] + 4 * m[2] + 3 * m[3])))


def segmen(L, Lb):
    """Bagi panjang batang menjadi segmen antar pengekang lateral berjarak Lb."""
    n = max(1, int(np.ceil(L / Lb - 1e-6))) if Lb > 0 else 1
    t = np.linspace(0, L, n + 1)
    return list(zip(t[:-1], t[1:]))
