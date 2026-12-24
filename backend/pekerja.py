"""Proses analisis: membaca model JSON, menjalankan semua analisis aktif, menulis hasil.

Dijalankan sebagai proses terpisah karena OpenSeesPy hanya memegang satu model per proses
dan supaya analisis bisa dibatalkan. Kemajuan dicetak dengan format "[ 35%] Nama tahap".
"""
import json
import math
import sys
import time
import traceback

import numpy as np

import dinamik
import gabung
import mesin
from penampang import Galat
from rangka import Rangka


def faktor_dari(m, kunci):
    """'k:DL' = kasus, 'c:K1' = kombinasi -> {kasus: faktor}."""
    if not kunci:
        return {}
    jenis, _, i = kunci.partition(":")
    if jenis == "k":
        return {i: 1.0}
    c = next((c for c in m.get("kombinasi", []) if c["id"] == i), None)
    if not c:
        raise Galat("Kombinasi yang dipilih sudah tidak ada.")
    return {k: float(v) for k, v in c["faktor"].items() if v}


def jalankan(m, lapor=lambda p, t: None):
    t0 = time.perf_counter()
    A = m.get("analisis") or {}
    # kombinasi yang memuat respons spektrum menyalakan analisisnya secara otomatis
    aktif = lambda k: bool((A.get(k) or {}).get("aktif")) or (k == "spektrum" and gabung.dipakai(m))
    tahap = [("linear", "Analisis linear")]
    if aktif("pdelta"):
        tahap.append(("pdelta", "Analisis P-Delta"))
    if aktif("modal") or aktif("spektrum") or aktif("riwayat"):
        tahap.append(("modal", "Analisis modal"))
    if aktif("spektrum"):
        tahap.append(("spektrum", "Respons spektrum"))
    if aktif("pushover"):
        tahap.append(("pushover", "Pushover"))
    if aktif("riwayat"):
        tahap.append(("riwayat", "Riwayat waktu"))
    bobot = {"linear": 1, "pdelta": 2, "modal": 1, "spektrum": 1, "pushover": 5, "riwayat": 8}
    total = sum(bobot[k] for k, _ in tahap) + 0.5
    lalu = 0.0

    def maju(k, nama, f=0.0):
        lapor(min(99, 100 * (lalu + bobot[k] * f) / total), nama)

    mesin.tekan_galat()
    R = Rangka(m)
    hasil = {"galat": {}, "peringatan": []}
    for k, nama in tahap:
        maju(k, nama)
        lap = lambda f, k=k, nama=nama: maju(k, nama, f)
        try:
            if k == "linear":
                hasil["linear"] = _linear(m, R, hasil, lap)
            elif k == "pdelta":
                hasil["pdelta"] = _pdelta(m, R, lap)
            elif k == "modal":
                H, ragam, mt, hasil["modal"] = _modal(R, A.get("modal") or {}, A)
            elif k == "spektrum":
                hasil["spektrum"] = dinamik.respons(H, R, ragam, A.get("spektrum") or {}, float(mt.sum()))
                gabung.pasang(m, hasil)
                hasil["selubung"] = _selubung(m, R, hasil["linear"])
                if hasil["spektrum"]["massaIkut"] < 0.9:
                    hasil["peringatan"].append(
                        "Partisipasi massa respons spektrum kurang dari 90%. Tambah jumlah ragam.")
            elif k == "pushover":
                a = A["pushover"]
                otomatis = a.get("dorong") in dinamik.POLA_DORONG
                pola = dinamik.pola_dorong(R, NDIV, A.get("modal") or {}, a) if otomatis else None
                hasil["pushover"] = mesin.pushover(R, faktor_dari(m, a.get("tetap")),
                                                   {} if otomatis else faktor_dari(m, a.get("dorong")), a, lap, pola)
            elif k == "riwayat":
                a = A["riwayat"]
                hasil["riwayat"] = mesin.riwayat(R, faktor_dari(m, a.get("tetap")), _massa_ops(mt), a,
                                                 [r["w"] for r in ragam], lap)
        except Galat as g:
            if k == "linear":
                raise
            hasil["galat"][k] = str(g)       # analisis lain tetap dilanjutkan
            if k == "modal":
                for q in ("spektrum", "riwayat"):
                    if aktif(q):
                        hasil["galat"][q] = "Memerlukan analisis modal yang berhasil."
                tahap[:] = [t for t in tahap if t[0] not in ("spektrum", "riwayat")]
        for d in ("pushover", "riwayat"):
            if k == d and d in hasil:
                hasil["peringatan"] += hasil[d].pop("peringatan")
        lalu += bobot[k]
    if gabung.dipakai(m) and "spektrum" not in hasil:
        hasil["peringatan"].append("Kombinasi yang memuat respons spektrum hanya berisi bagian statiknya karena respons spektrum gagal dihitung.")
    hasil["waktu"] = time.perf_counter() - t0
    lapor(100, "Selesai")
    return hasil


def _linear(m, R, hasil, lapor):
    R.siapkan()
    kunci = [("k:" + k["id"], k.get("nama") or k["id"]) for k in m.get("kasus", [])]
    kunci += [("c:" + c["id"], c.get("nama") or c["id"]) for c in m.get("kombinasi", [])]
    beban = {k: R.beban(faktor_dari(m, k)) for k, _ in kunci}
    st = R.stasiun([B for _, B in beban.values()])
    sets, beda, seimbang = {}, 0.0, 0.0
    for n, (k, _) in enumerate(kunci):
        F, B = beban[k]
        u = R.selesaikan(F, B)
        if k[0] == "k":                      # setiap kasus dihitung ulang oleh OpenSeesPy
            uo = mesin.linear(R, F, B)
            besar = np.abs(u[:, :2]).max()
            if besar > 1e-12:
                beda = max(beda, float(np.abs(uo[:, :2] - u[:, :2]).max() / besar))
        sets[k] = R.set_hasil(u, F, B, st)
        seimbang = max(seimbang, _keseimbangan(R, sets[k]["reaksi"], F, B))
        lapor((n + 1) / len(kunci))
    if beda > 1e-3:
        hasil["peringatan"].append(f"Solver NumPy dan OpenSeesPy berbeda {beda * 100:.2f}%. Periksa model."
                                   .replace(".", ",", 1))
    hasil["selubung"] = _selubung(m, R, sets)
    hasil["jaring"] = R.data_jaring()
    hasil["sifatBatang"] = R.sifat_tegangan()
    hasil["cek"] = {"beda": beda, "seimbang": seimbang}
    hasil["matriks"] = R.matriks({k: R.vektor(*beban[k]) for k, _ in kunci})
    return sets


def _selubung(m, R, sets):
    k = ["c:" + c["id"] for c in m.get("kombinasi", [])]
    return gabung.selubung(R, sets, k) if len(k) > 1 else None


def _keseimbangan(R, reaksi, F, B):
    """Sisa gaya setelah beban dan reaksi dijumlahkan, relatif terhadap bebannya."""
    s = F[:, :2].sum(axis=0)
    besar = np.abs(F[:, :2]).sum()
    for e, b in zip(R.ele, B):
        r = np.array(mesin._resultan(e, b))
        s = s + r
        besar += np.abs(r).sum()
    s = s + sum((np.array(r[:2]) for r in reaksi.values()), np.zeros(2))
    return float(np.abs(s).max() / besar) if besar > 1e-9 else 0.0


def _pdelta(m, R, lapor):
    kunci = ["c:" + c["id"] for c in m.get("kombinasi", [])] or ["k:" + k["id"] for k in m.get("kasus", [])]
    h = {}
    for n, k in enumerate(kunci):
        F, B = R.beban(faktor_dari(m, k))
        if np.any(F) or any(B):
            try:
                h[k] = mesin.pdelta(R, F, B)
            except Galat as g:
                h[k] = {"galat": str(g)}
        lapor((n + 1) / len(kunci))
    if h and all("galat" in x for x in h.values()):
        raise Galat(next(iter(h.values()))["galat"])
    return {k: v for k, v in h.items() if "galat" not in v}


NDIV = 4


def _modal(R, a, A):
    H = R.bagi(NDIV)
    mt = dinamik.massa_titik(H, R, a)
    n = max(int(a.get("jumlah") or 12), 3 if (A.get("riwayat") or {}).get("aktif") else 1)
    ragam, mtot = dinamik.modal(H, mt, n)
    nb = min(len(ragam), 6)
    ada = int((mt > 0).sum())
    wo = mesin.eigen(R, _massa_ops(mt), nb, NDIV) if nb < ada else None
    beda = max(abs(x / r["w"] - 1) for x, r in zip(wo, ragam)) if wo else None
    kum = [0.0, 0.0]
    baris = []
    for r in ragam:
        kum = [kum[0] + r["mx"], kum[1] + r["my"]]
        baris.append({"T": 2 * math.pi / r["w"], "f": r["w"] / 2 / math.pi, "w": r["w"], "mx": r["mx"], "my": r["my"],
                      "kx": kum[0], "ky": kum[1], "set": dinamik.bentuk_ragam(H, R, r["phi"])})
    return H, ragam, mt, {"ragam": baris, "massa": mtot, "beda": beda}


def _massa_ops(mt):
    """Pasang massa model halus NumPy ke node OpenSees yang letaknya sama."""
    def pasang(model):
        R = model.R
        nR = len(R.xy)
        m = {i + 1: float(mt[i]) for i in range(nR)}
        k = nR
        for e, anak in zip(R.ele, model.anak):
            for q in range(1, NDIV):         # urutan node sama dengan Rangka.bagi
                x = q * e.L / NDIV
                node = min(((abs(a[4] - x), a[2]) for a in anak), key=lambda z: z[0])[1]
                m[node] = m.get(node, 0) + float(mt[k])
                k += 1
        for node, v in m.items():
            if v > 0:
                x = y = v
                if node <= nR and R.sudut[node - 1] == 0:       # massa di tumpuan ikut tanah, bukan beban gempa struktur
                    x, y = (0.0 if R.jepit[node - 1, q] else v for q in (0, 1))
                if x or y:
                    mesin.ops.mass(node, x, y, 0.0)
    return pasang


def main(masuk, keluar):
    def lapor(p, t):
        print(f"[{p:3.0f}%] {t}", flush=True)
    try:
        with open(masuk, encoding="utf-8") as f:
            m = json.load(f)
        h = jalankan(m, lapor)
    except Galat as g:
        h = {"pesan": str(g)}
    except Exception as e:                   # noqa: BLE001 - dilaporkan ke pengguna
        traceback.print_exc()
        h = {"pesan": f"Analisis gagal karena kesalahan program ({type(e).__name__}: {e})."}
    with open(keluar, "w", encoding="utf-8") as f:
        json.dump(_bersih(h), f, separators=(",", ":"))


def _bersih(x):
    """Bilangan tak hingga dan tipe NumPy dijadikan bentuk yang sah untuk JSON."""
    if isinstance(x, dict):
        return {k: _bersih(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [_bersih(v) for v in x]
    if isinstance(x, (float, np.floating)):
        return round(float(x), 10) if math.isfinite(x) else None
    if isinstance(x, np.integer):
        return int(x)
    if isinstance(x, np.bool_):
        return bool(x)
    if isinstance(x, np.ndarray):
        return _bersih(x.tolist())
    return x


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
