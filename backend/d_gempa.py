"""Detail gempa: SRPMM/SRPMK beton (SNI 2847:2019 Pasal 18), rangka momen baja (SNI 7860:2020),
dan simpangan antar tingkat (SNI 1726:2019)."""
import math

import numpy as np

from d_beton import _sengkang, akar, luas
from penampang import Penampang

E = 200000.0


def _mpr(p, material, putar, P):
    """Momen nominal terbesar dengan baja tulangan 1,25 fy pada rentang gaya tekan P (kN)."""
    kuat = {i: ({**m, "fy": 1.25 * m["fy"]} if m["jenis"] == "tulangan" else m) for i, m in material.items()}
    r = np.array(Penampang(p, kuat, putar).interaksi(40)["positif"])
    k = (r[:, 0] >= min(P)) & (r[:, 0] <= max(P))
    return max([float(r[k, 1].max(initial=0))] + [_mn(r, x) for x in P])


def _mn(r, P):
    """Momen nominal pada gaya tekan P dari titik-titik diagram P-M [P, M, ...]."""
    d = [a[1] + (P - a[0]) / (b[0] - a[0]) * (b[1] - a[1]) for a, b in zip(r, r[1:]) if (a[0] - P) * (b[0] - P) <= 0 and a[0] != b[0]]
    return float(max(d, default=0.0))


def _ujung(R, rantai):
    a, z = R.ele[rantai[0][0]], R.ele[rantai[-1][0]]
    return (a.i if rantai[0][1] else a.j), (z.j if rantai[-1][1] else z.i)


class Simpul:
    """Balok dan kolom yang bertemu di satu titik."""

    def __init__(self):
        self.kiri = self.kanan = self.atas = self.bawah = None


def susun(R, daftar):
    s = {}
    for d in daftar:
        i, j = d["ujung"] = _ujung(R, d["rantai"])
        a, b = s.setdefault(i, Simpul()), s.setdefault(j, Simpul())
        if d["tegak"]:
            a.atas, b.bawah = d, d                      # batang selalu diurutkan dari bawah ke atas
        else:
            a.kanan, b.kiri = d, d                      # dan dari kiri ke kanan
    return s


def terapkan(R, m, daftar, hasil, atur, faktor_grav):
    """Tambahkan ketentuan gempa pada hasil desain yang sudah ada. daftar: data tiap batang fisik."""
    sis = atur.get("sistem") or "biasa"
    if sis not in ("SRPMM", "SRPMK"):
        return
    simpul = susun(R, daftar)
    balok = [d for d in daftar if d["h"].get("_b")]
    kolom = [d for d in daftar if d["h"].get("_k")]
    for d in balok:
        _balok(R, m, d, hasil, simpul, sis, faktor_grav)
    for d in kolom:
        _kolom(R, d, simpul, sis)
    if sis == "SRPMK":
        for n, s in simpul.items():
            _join(R, n, s)
    baja = [d for d in daftar if d["h"]["jenis"] == "baja" and d["p"]["jenis"] == "I" and not d["rangka"]]
    for d in baja:
        _baja(d, sis, atur)
    if sis == "SRPMK":
        for n, s in simpul.items():
            _kuat_baja(R, n, s, atur)


# ------------------------------------------------------------------ balok beton
def _tinggi_kolom(R, simpul, n):
    """Ukuran kolom searah balok (mm) di titik n."""
    k = [d["h"]["_k"]["h"] for d in (simpul[n].atas, simpul[n].bawah) if d and d["h"].get("_k")]
    return max(k, default=0.0)


def _balok(R, m, d, hasil, simpul, sis, fg):
    from desain import gaya_fisik
    h, w = d["h"], d["h"]["_w"]
    b = h["_b"]
    q, n, a = b["q"], b["n"], b["a"]
    if any(v is None for v in n.values()):
        w.catat("Ketentuan gempa balok belum dihitung karena tulangan lenturnya belum cukup.")
        return
    K = sis == "SRPMK"
    i, j = d["ujung"]
    c1, c2 = _tinggi_kolom(R, simpul, i), _tinggi_kolom(R, simpul, j)
    ln = d["par"]["L"] * 1000 - (c1 + c2) / 2
    komb = "ketentuan detail"
    maks = 2 * q.perlapis
    if K:
        w.tambah("Bentang bersih / tinggi", "18.6.2.1", 4 * q.tinggi(2), ln, "mm", komb, [("ln", ln, "mm"), ("4d", 4 * q.tinggi(2), "mm")])
        w.tambah("Lebar minimum balok", "18.6.2.1", max(250.0, 0.3 * q.h), q.b, "mm", komb)
    # momen positif tumpuan dan kuat momen minimum sepanjang bentang
    muka, tengah = (2, 4) if K else (3, 5)
    pasal = "18.6.3.2" if K else "18.4.2.2"
    for z in ("kiri", "kanan"):
        while q.kuat(n["bawah", z])[0] < q.kuat(n["atas", z])[0] / muka and n["bawah", z] < maks:
            n["bawah", z] += 1
        if K:                                           # tulangan atas juga minimal setengah tulangan bawah
            while q.kuat(n["atas", z])[0] < q.kuat(n["bawah", z])[0] / muka and n["atas", z] < maks:
                n["atas", z] += 1
        w.tambah(f"Momen positif tumpuan {z}", pasal, q.kuat(n["atas", z])[0] / muka / 1e6, q.kuat(n["bawah", z])[0] / 1e6, "kN·m", komb, [("Syarat", 0, f"1/{muka} momen negatif")])
    besar = max(q.kuat(v)[0] for (s, z), v in n.items() if z != "tengah")
    for k in n:
        while q.kuat(n[k])[0] < besar / tengah and n[k] < maks:
            n[k] += 1
    if K:
        rho = max(luas(a["d"], v) / (q.b * q.tinggi(v)) for v in n.values()) * 100
        w.tambah("Rasio tulangan maksimum balok", "18.6.3.1", rho, 2.5, "%", komb)
    h["tulangan"]["lentur"] = [[s, z, v] for (s, z), v in n.items()]
    # geser desain dari kapasitas lentur kedua ujung
    f = 1.25 if K else 1.0
    mp = lambda v: _momen(q, v, f)
    M1 = mp(n["atas", "kiri"]) + mp(n["bawah", "kanan"])
    M2 = mp(n["bawah", "kiri"]) + mp(n["atas", "kanan"])
    Vs = max(M1, M2) / ln                               # N
    Vg = 0.0
    for k, fk in fg.items():                            # reaksi balok sederhana akibat 1,2D + 1,0L
        x, _, V, M, _, L = gaya_fisik(R, d["rantai"], hasil["linear"]["k:" + k])
        g = (M[-1] - M[0]) / L
        Vg += fk * max(abs(V[0] - g), abs(V[-1] - g))
    Ve = Vs / 1e3 + Vg
    dd = q.tinggi(2)
    db, ds = a["d"], a["ds"]
    Pu = max(float(np.max(-N)) for _, _, N, _, _ in d["gaya"]) * 1e3
    Vu = max(float(np.abs(V).max()) for _, _, _, V, _ in d["gaya"])
    kap = max(Ve, Vu) if K else Ve
    nol = K and Vs / 1e3 >= 0.5 * kap and Pu < q.b * q.h * q.fc / 20
    Vc = 0.0 if nol else 0.17 * akar(q.fc) * q.b * dd
    s0 = min(dd / 4, 6 * db, 150) if K else min(dd / 4, 8 * db, 24 * ds, 300)
    for nm in ("Geser tumpuan", "Geser lapangan"):
        w.cek.pop(nm, None)
    s1 = _sengkang(w, q.b, dd, q.fc, min(a["fyt"], 420), a, "tumpuan (kapasitas)", Vc, kap, "Mpr kedua ujung + 1,2D + 1,0L" if K else "Mn kedua ujung + 1,2D + 1,0L", tambahan=s0)
    r = 2 * q.h / ln                                    # di luar 2h geser berkurang mengikuti beban gravitasi
    s2 = _sengkang(w, q.b, dd, q.fc, min(a["fyt"], 420), a, "lapangan (kapasitas)", 0.17 * akar(q.fc) * q.b * dd, max(Vs / 1e3 + Vg * max(0, 1 - 2 * r), 0), "kapasitas di luar 2h", tambahan=dd / 2)
    c = w.cek.get("Geser tumpuan (kapasitas)")
    if c:
        c["pasal"] = "18.6.5" if K else "18.4.2.3"
        c["rinci"] = [["Ve lentur", Vs / 1e3, "kN"], ["V gravitasi", Vg, "kN"], ["Vc", Vc / 1e3, "kN", "diabaikan, 18.6.5.2" if nol else ""]] + c["rinci"]
    t = lambda s: f"{a['kaki']}D{ds:g}-{s:g}" if s else "tidak cukup"
    h["tulangan"]["sengkang"] = [[f"sepanjang 2h = {2 * q.h:g} mm dari muka tumpuan", t(s1)], ["lapangan", t(s2)]]
    h["_b"]["Mpr"] = {"atas_i": mp(n["atas", "kiri"]), "bawah_i": mp(n["bawah", "kiri"]), "atas_j": mp(n["atas", "kanan"]), "bawah_j": mp(n["bawah", "kanan"])}
    w.catat(f"Detail {sis}: sengkang pertama paling jauh 50 mm dari muka kolom, minimal dua batang menerus atas dan bawah"
            + (", sambungan lewatan tidak boleh di daerah 2h." if K else "."))
    if K and db:
        for nn, c in ((i, c1), (j, c2)):
            s = simpul[nn]
            if s.kiri and s.kanan and c:                # tulangan balok menerus melewati joint
                w.tambah("Tinggi kolom terhadap diameter tulangan", "18.8.2.3", 20 * db, c, "mm", komb, [("20 db", 20 * db, "mm")])


def _momen(q, n, f):
    """Momen nominal balok dengan fy dikali f, tanpa phi (N.mm)."""
    T = luas(q.a["d"], n) * f * q.fy
    return T * (q.tinggi(n) - T / (0.85 * q.fc * q.b) / 2)


# ------------------------------------------------------------------ kolom beton
def _baris(bentuk, tahap=None):
    """Jarak terbesar antar tulangan di tiap sisi dan jumlah batang tiap sisi."""
    t = [(b["x"], b["y"]) for b in bentuk if b["jenis"] == "tulangan"]
    xs, ys = sorted({round(x, 1) for x, _ in t}), sorted({round(y, 1) for _, y in t})
    j = lambda v: max((b - a for a, b in zip(v, v[1:])), default=0.0)
    return len(xs), len(ys), max(j(xs), j(ys)), xs, ys


def _kolom(R, d, simpul, sis):
    h, w = d["h"], d["h"]["_w"]
    k = h["_k"]
    a, fc, db, ds = k["a"], k["fc"], k["db"], k["a"]["ds"]
    fyt = a["fyt"]
    K = sis == "SRPMK"
    H, B, Ag = k["h"], k["lebar"], k["Ag"]
    i, j = d["ujung"]
    hb = max([x["h"]["_b"]["q"].h for n in (i, j) for x in (simpul[n].kiri, simpul[n].kanan) if x and x["h"].get("_b")], default=0.0)
    lu = d["par"]["L"] * 1000 - hb
    P = [float(v) for _, _, N, _, _ in d["gaya"] for v in (-N.min(), -N.max())]
    Pmax, komb = max(P), "ketentuan detail"
    lo = max(H, B, lu / 6, 450)
    luar = k["s"]["bentuk"][0]
    persegi = luar["jenis"] == "persegi"
    if K:
        w.tambah("Ukuran kolom minimum", "18.7.2.1", 300, min(H, B), "mm", komb)
        w.tambah("Rasio sisi kolom", "18.7.2.1", 0.4, min(H, B) / max(H, B), "", komb)
        w.tambah("Rasio tulangan maksimum kolom", "18.7.4.1", k["rho"], 6.0, "%", komb)
    s_max = min(min(H, B) / 4, 6 * db) if K else min(8 * db, 24 * ds, min(H, B) / 2, 300)
    kaki = {"x": a["kaki"], "y": a["kaki"]}
    teks = ""
    if K:
        nx, ny, hx, *_ = _baris(k["s"]["bentuk"])
        so = min(150.0, max(100.0, 100 + (350 - hx) / 3))
        s_max = min(s_max, so)
        tinggi = Pmax * 1e3 > 0.3 * Ag * fc or fc > 70
        w.tambah("Jarak batang terkekang hx", "18.7.5.2", hx, 200 if tinggi else 350, "mm", komb)
        s = max(50, math.floor(s_max / 5) * 5)
        if persegi:
            bx, by = luar["b"] - 2 * a["selimut"], luar["h"] - 2 * a["selimut"]
            Ach = bx * by
            r = max(0.3 * (Ag / Ach - 1) * fc / fyt, 0.09 * fc / fyt)
            if tinggi:
                nl = nx * 2 + ny * 2 - 4
                r = max(r, 0.2 * max(1.0, fc / 175 + 0.6) * nl / max(nl - 2, 1) * Pmax * 1e3 / (fyt * Ach))
            # kaki searah x menahan inti selebar by, dan sebaliknya; paling banyak satu kaki per batang
            for arah, bc, mk in (("x", by, ny), ("y", bx, nx)):
                kaki[arah] = min(mk, max(2, math.ceil(r * s * bc / luas(ds) - 1e-9)))
            while any(kaki[u] * luas(ds) < r * s * bc for u, bc in (("x", by), ("y", bx))) and s > 50:
                s -= 5
            for arah, bc in (("x", by), ("y", bx)):
                w.tambah(f"Luas sengkang kekang arah {arah}", "18.7.5.4", r * s * bc, kaki[arah] * luas(ds), "mm²", komb,
                         [("Ash/(s bc) perlu", r * 100, "%"), ("s", s, "mm"), ("bc", bc, "mm"), ("kaki", kaki[arah], "")])
        else:
            D = luar["d"] - 2 * a["selimut"]
            r = max(0.45 * ((luar["d"] / D)**2 - 1) * fc / fyt, 0.12 * fc / fyt)
            s = max(25, math.floor(min(s, 4 * luas(ds) / (D * r)) / 5) * 5)
            w.tambah("Rasio volumetrik spiral", "18.7.5.4", r * 100, 4 * luas(ds) / (D * s) * 100, "%", komb, [("s", s, "mm")])
    else:
        s = max(50, math.floor(s_max / 25) * 25)
    # geser kapasitas: momen ujung kolom dibatasi kapasitas balok yang bertemu di joint
    Mk = _mpr(k["s"], k["material"], k["putar"], P) if K else max(_mn(np.array(k["sp"].interaksi(40)["positif"]), x) for x in P)

    def ujung(n):
        t = simpul[n]
        if R.jepit[n].any():
            return Mk
        M = [0.0, 0.0]
        for x, u, v in ((t.kiri, "bawah_j", "atas_j"), (t.kanan, "atas_i", "bawah_i")):
            if x and x["h"].get("_b") and "Mpr" in x["h"]["_b"]:
                M = [M[0] + x["h"]["_b"]["Mpr"][u] / 1e6, M[1] + x["h"]["_b"]["Mpr"][v] / 1e6]
        if max(M) <= 0:
            return Mk
        return min(Mk, max(M) * (0.5 if t.atas and t.bawah else 1.0))
    Ve = (ujung(i) + ujung(j)) / (lu / 1000)
    Vu = max(float(np.abs(V).max()) for _, _, _, V, _ in d["gaya"])
    Vd = max(Ve, Vu)
    dv = 0.8 * H
    nol = K and Ve >= 0.5 * Vd and min(P) * 1e3 < Ag * fc / 20
    Vc = 0.0 if nol else 0.17 * max(0.0, 1 + min(P) * 1e3 / (14 * Ag)) * akar(fc) * B * dv
    w.cek.pop("Geser kolom", None)
    n_kaki = kaki["y"] if not k["putar"] else kaki["x"]
    sv = _sengkang(w, B, dv, fc, min(fyt, 420), {**a, "kaki": n_kaki}, "kolom (kapasitas)", Vc, Vd, "kapasitas momen ujung", tambahan=max(s, 50) if s >= 50 else None) if s >= 50 else None
    c = w.cek.get("Geser kolom (kapasitas)")
    if c:
        c["pasal"] = "18.7.6" if K else "18.4.3.1"
        c["rinci"] = [["Ve", Ve, "kN"], ["Mpr kolom" if K else "Mn kolom", Mk, "kN·m"], ["Vc", Vc / 1e3, "kN", "diabaikan, 18.7.6.2.1" if nol else ""]] + c["rinci"]
    s_akhir = min(s, sv) if sv else s
    s_luar = min(6 * db, 150) if K else min(16 * db, 48 * ds, min(H, B))
    s_luar = max(50, math.floor(min(s_luar, max(sv or 0, s_akhir) * (1 if K else 2)) / 25) * 25) if sv else s_luar
    teks = f"{kaki['x']}×{kaki['y']} kaki " if K and persegi else f"{a['kaki']} kaki "
    h["tulangan"]["sengkang"] = [[f"sepanjang lo = {lo:.0f} mm di kedua ujung", f"{teks}D{ds:g}-{s_akhir:g}" if sv else "tidak cukup"], ["di luar lo", f"{teks}D{ds:g}-{s_luar:g}"]]
    h["_k"]["Mn"] = [_mn(np.array(k["sp"].interaksi(40)["positif"]), x) for x in P]
    if K:
        w.catat("Detail SRPMK: sambungan lewatan hanya di setengah tinggi tengah kolom, kait gempa 135°, dan sengkang lo diteruskan ke dalam joint.")


# ------------------------------------------------------------------ joint SRPMK
def _join(R, n, s):
    b = [(x, u) for x, u in ((s.kiri, "j"), (s.kanan, "i")) if x and x["h"].get("_b") and "Mpr" in x["h"]["_b"]]
    k = [x for x in (s.bawah, s.atas) if x and x["h"].get("_k") and "Mn" in x["h"]["_k"]]
    if not b or not k:
        return
    q = {u: x["h"]["_b"] for x, u in b}
    # dua arah goyangan: balok kiri tertarik bawah dan kanan tertarik atas, lalu sebaliknya
    arah = []
    for kiri, kanan in (("bawah", "atas"), ("atas", "bawah")):
        Mn = T = Mp = 0.0
        for u, sisi in (("j", kiri), ("i", kanan)):
            if u in q:
                z = "kanan" if u == "j" else "kiri"
                v = q[u]["n"][sisi, z]
                Mn += _momen(q[u]["q"], v, 1.0) / 1e6
                Mp += q[u]["Mpr"][f"{sisi}_{u}"] / 1e6
                T += 1.25 * q[u]["q"].fy * luas(q[u]["a"]["d"], v)
        arah.append((Mn, T, Mp))
    Mnb = max(z[0] for z in arah)
    Mnc = sum(min(x["h"]["_k"]["Mn"]) for x in k)
    nama = R.idt[n]
    puncak = s.atas is None and all(max(float(np.max(-N)) for _, _, N, _, _ in x["gaya"]) * 1e3 < 0.1 * x["h"]["_k"]["Ag"] * x["h"]["_k"]["fc"] for x in k)
    for x in k:
        w = x["h"]["_w"]
        if puncak:
            w.catat(f"Kolom kuat balok lemah tidak disyaratkan di titik {nama} karena kolom berakhir di sana dan Pu < 0,1 Ag f'c.")
        else:
            w.tambah(f"Kolom kuat balok lemah di {nama}", "18.7.3.2", 1.2 * Mnb, Mnc, "kN·m", "kuat nominal", [("ΣMnb balok", Mnb, "kN·m"), ("ΣMnc kolom", Mnc, "kN·m"), ("ΣMnc/ΣMnb", Mnc / Mnb if Mnb else 0, "")])
    _, T, Mp = max(arah, key=lambda z: z[1])
    lc = sum(x["par"]["L"] for x in k) / len(k)
    Vkol = Mp / (lc if len(k) == 2 else lc) if lc else 0.0
    Vj = T / 1e3 - Vkol
    kk = k[0]["h"]["_k"]
    bb = min(v["q"].b for v in q.values())
    lebar = min(kk["lebar"], bb + kk["h"], bb + 2 * max(0.0, (kk["lebar"] - bb) / 2))
    g = 1.2 if len(b) == 2 else 1.0
    Vn = 0.85 * g * akar(kk["fc"]) * lebar * kk["h"] / 1e3
    for x in k[:1]:
        x["h"]["_w"].tambah(f"Geser joint di {nama}", "18.8.4", Vj, Vn, "kN", "Mpr balok", [("Gaya tarik 1,25 As fy", T / 1e3, "kN"), ("V kolom", Vkol, "kN"), ("Faktor joint", g, "", "tanpa pengekangan balok tegak lurus bidang gambar")])


# ------------------------------------------------------------------ baja, SNI 7860
def ry(fy, atur):
    """Rasio tegangan leleh terkira terhadap minimum."""
    return float(atur.get("Ry") or (1.5 if fy <= 250 else 1.1))


def _baja(d, sis, atur):
    h, w, p = d["h"], d["h"]["_w"], d["p"]
    s = h["_s"]
    K, Ry = sis == "SRPMK", ry(s.Fy, atur)
    a, komb = math.sqrt(E / (Ry * s.Fy)), "ketentuan detail"
    P = max([0.0] + [float(np.max(-N)) for _, _, N, _, _ in d["gaya"]]) * 1e3
    Ca = P / (0.9 * Ry * s.Fy * s.A)
    lw = (2.57 * a * (1 - 1.04 * Ca) if Ca <= 0.114 else max(0.88 * a * (2.68 - Ca), 1.57 * a)) if K else \
         (3.96 * a * (1 - 3.04 * Ca) if Ca <= 0.114 else max(1.29 * a * (2.12 - Ca), 1.57 * a))
    n = "daktilitas tinggi" if K else "daktilitas sedang"
    w.tambah("Kelangsingan sayap gempa", "SNI 7860, D1.1", s.b / 2 / s.tf, (0.32 if K else 0.40) * a, "", komb, [("Syarat", 0, n), ("Ry", Ry, "")])
    w.tambah("Kelangsingan badan gempa", "SNI 7860, D1.1", s.hw / s.tw, lw, "", komb, [("Syarat", 0, n), ("Ca", Ca, "")])
    if not d["tegak"]:
        Lb = (d["par"]["Lb"] or d["par"]["L"]) * 1000
        w.tambah("Jarak pengekang lateral gempa", "SNI 7860, D1.2", Lb / 1000, (0.095 if K else 0.19) * s.ry * E / (Ry * s.Fy) / 1000, "m", komb, [("Ry", Ry, "")])
    w.catat(f"Rangka momen baja {sis}: sambungan balok-kolom harus terprakualifikasi (SNI 7972) atau diuji; pemeriksaan ini tidak menggantikannya.")


def _kuat_baja(R, n, s, atur):
    b = [x for x in (s.kiri, s.kanan) if x and x["h"].get("_s") and x["p"]["jenis"] == "I" and not x["rangka"]]
    k = [x for x in (s.bawah, s.atas) if x and x["h"].get("_s") and x["p"]["jenis"] == "I" and not x["rangka"]]
    if not b or not k:
        return
    Mb = 0.0
    for x in b:
        q = x["h"]["_s"]
        Mp = 1.1 * ry(q.Fy, atur) * q.Fy * (q.Zy if x["putar"] else q.Zx) / 1e6
        dc = max(z["h"]["_s"].d for z in k) / 1000
        L = max(x["par"]["L"] - dc, 0.1)
        Mb += Mp + 2 * Mp / L * dc / 2                  # momen dibawa dari muka ke sumbu kolom
    Mc = 0.0
    for x in k:
        q = x["h"]["_s"]
        P = max(0.0, max(float(np.max(-N)) for _, _, N, _, _ in x["gaya"])) * 1e3
        Mc += (q.Zy if x["putar"] else q.Zx) * max(0.0, q.Fy - P / q.A) / 1e6
    for x in k:
        w = x["h"]["_w"]
        if s.atas is None:
            w.catat(f"Kolom kuat balok lemah tidak disyaratkan di titik {R.idt[n]} (tingkat paling atas) selama Pr/Pc < 0,3.")
        else:
            w.tambah(f"Kolom kuat balok lemah di {R.idt[n]}", "SNI 7860, E3.4a", Mb, Mc, "kN·m", "kuat terkira", [("ΣMpb*", Mb, "kN·m"), ("ΣMpc*", Mc, "kN·m")])


# ------------------------------------------------------------------ simpangan antar tingkat
def simpangan(R, m, hasil, atur):
    """Simpangan antar tingkat dari setiap kolom tegak untuk kasus gempa dan respons spektrum."""
    Cd, Ie, batas, rho = (float(atur.get(k) or v) for k, v in (("Cd", 5.5), ("Ie", 1.0), ("batasSimpangan", 0.02), ("rho", 1.0)))
    kasus = [("k:" + k["id"], k.get("nama") or k["id"]) for k in m["kasus"] if k.get("jenis") == "gempa"]
    tegak = [e for e in R.ele if abs(e.c) < 0.02]
    # dinding tanpa rangka: tepi tegaknya dipakai, satu bidang dianggap satu tingkat
    for j in ([] if tegak else R.bidang):
        if j.kisi:
            for t in (0, -1):
                tegak += [(j.kisi[0][t], j.kisi[-1][t])]
    baris = {}

    def catat(nama, i, j, d):
        if R.xy[i][1] > R.xy[j][1]:
            i, j = j, i
        y0, y1 = float(R.xy[i][1]), float(R.xy[j][1])
        if y1 - y0 < 0.5:
            return
        k = (round(y0, 2), round(y1, 2), nama)
        baris[k] = max(baris.get(k, 0.0), abs(d))
    spek = hasil.get("spektrum")
    for e in tegak:
        i, j = e if isinstance(e, tuple) else (e.i, e.j)
        for k, nama in kasus:
            t = hasil["linear"][k]["titik"]
            catat(nama, i, j, t[R.idt[j]][0] - t[R.idt[i]][0])
        if spek and spek["arah"] == "x" and not isinstance(e, tuple):
            v = spek.get("beda", {}).get(e.id)
            if v is not None:
                catat("Respons spektrum", i, j, v)
    out = []
    for (y0, y1, nama), d in sorted(baris.items()):
        D, izin = Cd * d / Ie * 1000, batas * (y1 - y0) * 1000 / rho
        out.append({"y0": y0, "y1": y1, "kasus": nama, "elastis": d * 1000, "desain": D, "izin": izin, "rasio": D / izin})
    return out

