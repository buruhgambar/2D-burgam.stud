"""Desain dinding geser beton menurut SNI 2847:2019 Pasal 11 dan 18.10.

Gaya N, V, M diambil dari potongan mendatar jaring elemen bidang pada setiap kombinasi.
"""
import math

import numpy as np

from d_beton import _nominal, akar, kurva, luas, pakai_pm
from d_umum import Lembar, TidakDidukung, segarkan
from penampang import Galat


def _bentuk(j):
    """Panjang dan tinggi dinding; hanya segi empat tegak yang didukung."""
    a, b, c, d = j.sudut
    if j.kisi is None:
        raise TidakDidukung("Bidang segitiga tidak didesain sebagai dinding.")
    if abs(a[1] - b[1]) > 1e-3 or abs(d[1] - c[1]) > 1e-3 or abs(a[0] - d[0]) > 1e-3 or abs(b[0] - c[0]) > 1e-3 or b[0] <= a[0]:
        # sudut boleh dimulai dari titik mana pun, jadi arah potongan diperiksa lewat hasilnya
        raise TidakDidukung("Desain dinding memerlukan bidang persegi panjang tegak yang digambar mulai dari sudut kiri bawah.")
    return float(b[0] - a[0]), float(d[1] - a[1])


def _tinggi_total(R, j):
    """hw: tinggi seluruh dinding bila beberapa bidang bertumpuk di garis yang sama."""
    x0, x1 = j.sudut[0][0], j.sudut[1][0]
    y = [p[1] for k in R.bidang for p in k.sudut if k.kisi is not None and abs(k.sudut[0][0] - x0) < 1e-3 and abs(k.sudut[1][0] - x1) < 1e-3]
    return float(max(y) - min(y))


def _susun(t, lw, c, Dv, sv, lapis, lbe, nb, Db, mat, tul):
    """Penampang dinding: tulangan tersebar dua lapis dan tulangan ujung sepanjang lbe (mm)."""
    b = [{"jenis": "persegi", "x": 0, "y": 0, "b": t, "h": lw, "sudut": 0, "material": mat, "tahap": 1}]
    x = [-(t / 2 - c), t / 2 - c] if lapis == 2 else [0.0]
    T = lambda u, y, D: {"jenis": "tulangan", "x": round(u, 2), "y": round(y, 2), "d": D, "material": tul, "tahap": 1}
    for s in (-1, 1):
        for i in range(nb):
            y = s * (lw / 2 - c - i * (lbe - 2 * c) / max(nb - 1, 1))
            b += [T(u, y, Db) for u in x]
    bersih = lw - 2 * lbe
    n = max(0, math.ceil(bersih / sv) - 1)
    for i in range(1, n + 1):
        b += [T(u, -bersih / 2 + bersih * i / (n + 1), Dv) for u in x]
    return {"jenis": "desain", "nama": "dinding", "bentuk": b}


def _netral(s, P):
    """Kedalaman garis netral (mm) pada kuat nominal dengan gaya tekan P (kN)."""
    r = s.interaksi(60)["positif"]
    for a, b in zip(r, r[1:]):
        if (a[0] - P) * (b[0] - P) <= 0 and a[0] != b[0] and a[4] < 1e5:
            return a[4] + (P - a[0]) / (b[0] - a[0]) * (b[4] - a[4])
    return s.h if P > 0 else 0.0


def desain(R, j, gaya, atur, sis):
    """gaya: [(kombinasi, larik N tekan+, V, M)] dari semua potongan."""
    lw, _ = _bentuk(j)
    hw = _tinggi_total(R, j)
    m = R.mat[j.b["material"]]
    if m["jenis"] != "beton":
        raise TidakDidukung("Desain dinding hanya untuk material beton.")
    tul = next((x for x in R.mat.values() if x["id"] == atur.get("tulangan")), None) or next((x for x in R.mat.values() if x["jenis"] == "tulangan"), None)
    if not tul:
        raise TidakDidukung("Belum ada material tulangan. Tambahkan di Material.")
    w, t, fc, fy, L = Lembar(), j.t * 1000, m["fc"], tul["fy"], lw * 1000
    K = sis == "SRPMK"                                  # dinding struktural khusus
    fyt = min(fy, 420)
    Ds = float(atur.get("dDinding") or 13)
    c = float(atur.get("selimutDinding") or 20) + Ds + Ds / 2
    Acv = L * t
    Vu, kv = max(((float(np.abs(V).max()), k) for k, _, V, _ in gaya), default=(0.0, "-"))
    if t < 100:
        w.tambah("Tebal minimum", "11.3.1.1", 100, t, "mm", "ketentuan detail")
    # ---- geser dan tulangan mendatar
    d = 0.8 * L
    dua = t > 250 or (K and (Vu * 1e3 > 0.17 * Acv * akar(fc) or hw / lw >= 2))
    lapis = 2 if dua or t >= 150 else 1
    if t / 2 - c < Ds / 2 + 10:
        lapis = 1
    if lapis == 1 and dua:
        w.catat("Dinding terlalu tipis untuk dua lapis tulangan yang disyaratkan. Tebalkan dindingnya.")
    phi = 0.60 if K else 0.75                           # 21.2.4.1: konservatif, dinding dianggap dikendalikan geser
    rmin = 0.0025 if (K and Vu * 1e3 > 0.083 * Acv * akar(fc)) or (not K and Vu * 1e3 > 0.5 * 0.75 * 0.17 * akar(fc) * t * d) else 0.0020
    if K:
        q = hw / lw
        ac = 0.25 if q <= 1.5 else 0.17 if q >= 2 else 0.25 - 0.08 * (q - 1.5) / 0.5
        dasar, maks = ac * akar(fc) * Acv, 0.83 * akar(fc) * Acv
        kuat = lambda r: min(maks, dasar + r * fyt * Acv)
        pasal = "18.10.4"
    else:
        dasar, maks = 0.17 * akar(fc) * t * d, 0.83 * akar(fc) * t * d
        kuat = lambda r: min(maks, dasar + r * fyt * t * d)
        pasal = "11.5.4"
    perlu = max(rmin, (Vu * 1e3 / phi - dasar) / (fyt * (Acv if K else t * d)))
    As = lapis * luas(Ds)
    sh = min(As / (perlu * t), 3 * t, 450)
    sh = max(50, math.floor(sh / 25) * 25)
    rt = As / (sh * t)
    w.tambah("Geser dinding", pasal, Vu, phi * kuat(rt) / 1e3, "kN", kv,
             [("Tulangan mendatar", 0, f"{lapis} lapis D{Ds:g}-{sh:g}"), ("ρt", rt * 100, "%"), ("ρ perlu", perlu * 100, "%"), ("φ", phi, ""), ("Batas atas φVn", phi * maks / 1e3, "kN"), ("hw/lw", hw / lw, "")])
    # ---- tulangan tegak dan ujung lewat P-M
    rl = max(0.0025 if rmin == 0.0025 else 0.0015, rt if hw / lw <= 2 and K else 0)
    sv = max(50, math.floor(min(As / (rl * t), 3 * t, 450) / 25) * 25)
    lbe0 = max(0.1 * L, 2 * c + 100)
    pilih = None
    calon = sorted(((nb, Db) for Db in (Ds, 16, 19, 22, 25, 29) if Db >= Ds for nb in (2, 3, 4, 5, 6, 8, 10)), key=lambda z: z[0] * z[1]**2)
    titik = [(k, float(p), float(q)) for k, P, _, M in gaya for p, q in zip(P, M)]
    # titik terluar saja supaya cepat
    if len(titik) > 60:
        titik = sorted(titik, key=lambda z: -abs(z[2]))[:40] + sorted(titik, key=lambda z: z[1])[:10] + sorted(titik, key=lambda z: -z[1])[:10]
    lalu = 0
    for nb, Db in calon:
        if nb * Db**2 <= lalu * 1.05:
            continue
        lbe = max(lbe0, 2 * c + (nb - 1) * max(2.5 * Db, 75))
        if lbe > 0.3 * L:
            continue
        lalu = nb * Db**2
        s = _susun(t, L, c, Ds, sv, lapis, lbe, nb, Db, m["id"], tul["id"])
        sp, kv_ = kurva(s, R.mat, False)
        r, k = max((pakai_pm(kv_, p, q), (n, p, q)) for n, p, q in titik)
        pilih = (nb, Db, lbe, s, sp, kv_, r, k)
        if r <= 1.0:
            break
    if not pilih:
        raise TidakDidukung("Dinding terlalu pendek untuk disusun tulangannya.")
    nb, Db, lbe, s, sp, kv_, r, k = pilih
    w.tambah("Aksial dan lentur dinding (P–M)", "11.5.2, 22.4", r, 1.0, "", k[0],
             [("Tulangan tiap ujung", 0, f"{nb * lapis}D{Db:g}"), ("Tulangan tegak tersebar", 0, f"{lapis} lapis D{Ds:g}-{sv:g}"), ("Pu", k[1], "kN"), ("Mu", k[2], "kN·m"), ("ρ total", sp.As / Acv * 100, "%")], rasio=r)
    # ---- elemen batas khusus
    batas = None
    if K:
        W = t * L * L / 6
        sg, kk = max((p * 1e3 / Acv + abs(q) * 1e6 / W, n) for n, p, q in titik)
        w.data.append(("Tegangan tekan serat tepi", sg, "MPa", f"batas 0,2 f'c = {0.2 * fc:.1f} MPa".replace(".", ",")))
        if sg > 0.2 * fc:
            Pm = max(p for _, p, _ in titik)
            cn = _netral(sp, Pm)
            le = max(cn - 0.1 * L, cn / 2)
            so = 150.0 if lapis == 2 else 100.0
            sb = max(50, math.floor(min(t / 3, 6 * Db, so) / 5) * 5)
            bc = t - 2 * (c - Ds - Ds / 2)
            Ag, Ach = le * t, max(le - (c - 1.5 * Ds), 1) * bc
            ra = max(0.3 * (Ag / Ach - 1) * fc / fyt, 0.09 * fc / fyt)
            hx = min(350.0, 2 / 3 * t)                  # jarak antar kaki paling jauh, 18.10.6.4(e)
            kaki = max(2, math.ceil(ra * sb * le / luas(Ds)), math.ceil((le - 2 * (c - Ds)) / hx) + 1)
            batas = {"panjang": le, "s": sb, "kaki": kaki, "D": Ds}
            if cn / L >= 3 / 8:
                w.tambah("Tebal elemen batas khusus", "18.10.6.4", 300, t, "mm", kk, [("Syarat", 0, "≥ 300 mm bila c/lw ≥ 3/8"), ("c/lw", cn / L, "")])
            w.tambah("Kekangan elemen batas khusus", "18.10.6.4", ra * sb * le, kaki * luas(Ds), "mm²", kk,
                     [("Panjang elemen batas", le, "mm"), ("Jarak kaki maksimum hx", hx, "mm"), ("Garis netral c", cn, "mm"), ("Sengkang", 0, f"{kaki} kaki D{Ds:g}-{sb:g}")])
            if lbe < le:
                w.catat(f"Tulangan ujung disebar sepanjang elemen batas {le:.0f} mm; susunan yang dihitung memakai {lbe:.0f} mm.")
        else:
            w.catat("Elemen batas khusus tidak diperlukan menurut 18.10.6.3 (tegangan tepi ≤ 0,2 f'c).")
    w.catat("Tekuk keluar bidang, geser gesek di sambungan cor, bukaan, dan balok perangkai belum diperiksa.")
    w.data = [("f'c", fc, "MPa"), ("fy", fy, "MPa"), ("lw", L, "mm"), ("hw", hw, "m"), ("tebal", t, "mm")] + w.data
    h = w.hasil("beton", tulangan={"tipe": "dinding", "mendatar": f"{lapis} lapis D{Ds:g}-{sh:g}", "tegak": f"{lapis} lapis D{Ds:g}-{sv:g}",
                                   "ujung": f"{nb * lapis}D{Db:g} sepanjang {lbe:.0f} mm", "batas": batas and f"{kaki} kaki D{Ds:g}-{batas['s']:g} sepanjang {batas['panjang']:.0f} mm", "bentuk": s["bentuk"]},
                pm={"kurva": kv_.tolist(), "nominal": _nominal[id(sp)][0], "rencana": _nominal[id(sp)][1], "titik": [[q, p, n] for n, p, q in titik[:40]]}, sni="SNI 2847:2019", L=hw)
    return segarkan(h)


def semua(R, kombinasi, atur):
    """kombinasi: kunci -> daftar (nama, set gaya)."""
    out = {}
    for j in R.bidang:
        try:
            gaya = []
            for daftar in kombinasi.values():
                for nama, s in daftar:
                    p = (s["bidang"].get(j.id) or {}).get("potong")
                    if not p:
                        raise TidakDidukung("Gaya potongan dinding tidak tersedia untuk bentuk ini.")
                    gaya.append((nama, np.array([-q["N"] for q in p]), np.array([q["V"] for q in p]), np.array([q["M"] for q in p])))
            out[j.id] = desain(R, j, gaya, atur, atur.get("sistem") or "biasa")
        except (TidakDidukung, Galat) as g:
            out[j.id] = {"jenis": "-", "rasio": None, "status": "tidak", "cek": [], "catatan": [str(g)], "data": [], "sni": ""}
    return out
