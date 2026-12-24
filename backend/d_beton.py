"""Desain beton bertulang menurut SNI 2847:2019 (adopsi ACI 318M-14), untuk sistem struktur biasa.

Satuan internal: N, mm, MPa. Gaya masukan kN, kN.m, dan m; N tarik positif.
"""
import math

import numpy as np

from d_umum import Lembar, TidakDidukung
from penampang import Penampang

DIA = (10, 13, 16, 19, 22, 25, 29, 32)
ZONA = (("kiri", 0.0, 0.25), ("tengah", 0.25, 0.75), ("kanan", 0.75, 1.0))


def akar(fc):
    return min(math.sqrt(fc), 8.3)                      # 22.5.3.1


def luas(d, n=1):
    return n * math.pi * d * d / 4


def _maks(x, y, a, b, L):
    k = (x >= a * L - 1e-6) & (x <= b * L + 1e-6)
    return max(float(y[k].max(initial=0)), float(np.interp([a * L, b * L], x, y).max()), 0.0)


# ------------------------------------------------------------------ balok persegi
class Balok:
    def __init__(self, b, h, fc, fy, a):
        self.b, self.h, self.fc, self.fy, self.a = b, h, fc, fy, a
        self.b1 = min(0.85, max(0.65, 0.85 - 0.05 * (fc - 28) / 7))
        jarak = max(25.0, a["d"])
        bersih = b - 2 * a["selimut"] - 2 * a["ds"]
        self.perlapis = int((bersih + jarak) // (a["d"] + jarak))
        if self.perlapis < 2:
            raise TidakDidukung("Lebar balok tidak cukup untuk dua tulangan.")

    def tinggi(self, n):
        """Tinggi efektif; lapis kedua berjarak bersih 25 mm."""
        a = self.a
        d1 = self.h - a["selimut"] - a["ds"] - a["d"] / 2
        n2 = max(0, n - self.perlapis)
        return d1 - n2 / n * (a["d"] + 25)

    def kuat(self, n):
        """phi Mn (N.mm) tulangan tunggal, regangan tarik, dan phi."""
        As, d = luas(self.a["d"], n), self.tinggi(n)
        t = As * self.fy / (0.85 * self.fc * self.b)
        et = 0.003 * (d * self.b1 / t - 1)
        ey = self.fy / 200000
        phi = min(0.9, max(0.65, 0.65 + 0.25 * (et - ey) / (0.005 - ey)))
        return phi * As * self.fy * (d - t / 2), et, phi

    def minimum(self, d):
        return max(0.25 * akar(self.fc) / self.fy, 1.4 / self.fy) * self.b * d      # 9.6.1.2

    def pilih(self, Mu):
        """Jumlah tulangan terkecil untuk Mu (kN.m)."""
        for n in range(2, 2 * self.perlapis + 1):
            M, et, phi = self.kuat(n)
            if et < 0.004:                              # 9.3.3.1
                break
            Asm = self.minimum(self.tinggi(n))
            cukup = luas(self.a["d"], n) >= Asm or M >= 4 / 3 * Mu * 1e6
            if M >= Mu * 1e6 and cukup:
                return n
        return None


def _sengkang(w, b, d, fc, fyt, a, zona, Vc, Vu, nama, dl=None, tambahan=None):
    """Jarak sengkang untuk Vu (kN); mengembalikan jarak (mm)."""
    r, Av = akar(fc), luas(a["ds"], a["kaki"])
    Vs = max(0.0, Vu * 1e3 / 0.75 - Vc)
    batas = 0.66 * r * b * d                            # 22.5.1.2
    if Vs > batas:
        w.tambah(f"Geser {zona}", "22.5.1.2", Vu, 0.75e-3 * (Vc + batas), "kN", nama, [("φVc", 0.75e-3 * Vc, "kN"), ("Vs maksimum", batas / 1e3, "kN", "penampang harus diperbesar")])
        return None
    s = 0.25 * d if Vs > 0.33 * r * b * d else 0.5 * d  # 9.7.6.2.2
    s = min(s, 300 if Vs > 0.33 * r * b * d else 600)
    if Vu * 1e3 > 0.5 * 0.75 * Vc:                      # 9.6.3
        s = min(s, Av * fyt / max(0.062 * r * b, 0.35 * b))
    if Vs > 0:
        s = min(s, Av * fyt * d / Vs)
    if tambahan:
        s = min(s, tambahan)
    s = math.floor(s / 25) * 25
    if s < 50:
        w.tambah(f"Geser {zona}", "22.5.10", Vu, 0.75e-3 * (Vc + Av * fyt * d / 50), "kN", nama, [("s perlu", s, "mm", "terlalu rapat, perbanyak kaki atau diameter sengkang")])
        return None
    kap = 0.75e-3 * (Vc + min(batas, Av * fyt * d / s))
    w.tambah(f"Geser {zona}", "22.5", Vu, kap, "kN", nama, [("φVc", 0.75e-3 * Vc, "kN"), ("Vs perlu", Vs / 1e3, "kN"), ("Sengkang", 0, f"{a['kaki']}D{a['ds']:g}-{s:g}"), ("φVn", kap, "kN")])
    return s


def balok(p, m, a, L, gaya):
    w = Lembar()
    q, fc = Balok(p["b"], p["h"], m["fc"], a["fy"], a), m["fc"]
    D = a["d"]
    tul = {}
    for sisi, tanda in (("bawah", 1), ("atas", -1)):
        for z, u, v in ZONA:
            Mk, kk = 0.0, gaya[0][0]
            for nama, x, N, V, M in gaya:
                r = _maks(x, tanda * M, u, v, L)
                if r > Mk:
                    Mk, kk = r, nama
            n = q.pilih(Mk) if Mk > 1e-6 else 2
            if n is None:
                k = max((q.kuat(i)[0] for i in range(2, 2 * q.perlapis + 1) if q.kuat(i)[1] >= 0.004), default=q.kuat(2)[0])
                w.tambah(f"Lentur {sisi} {z}", "9.5, 22.2", Mk, k / 1e6, "kN·m", kk, [("φMn maksimum tulangan tunggal", k / 1e6, "kN·m", "perbesar balok")])
                tul[sisi, z] = None
                continue
            M_, et, phi = q.kuat(n)
            d = q.tinggi(n)
            w.tambah(f"Lentur {sisi} {z}", "9.5, 22.2", Mk, M_ / 1e6, "kN·m", kk,
                     [("Tulangan", 0, f"{n}D{D:g}"), ("As", luas(D, n), "mm²"), ("As minimum", q.minimum(d), "mm²", "9.6.1.2"), ("d", d, "mm"), ("εt", et, ""), ("φ", phi, ""), ("φMn", M_ / 1e6, "kN·m")])
            tul[sisi, z] = n
    d = q.tinggi(2)
    sk = {}
    for z, u, v in (("tumpuan", 0, 0.25), ("lapangan", 0.25, 0.75), ("tumpuan", 0.75, 1.0)):
        for nama, x, N, V, M in gaya:
            Vu, Nt = _maks(x, np.abs(V), u, v, L), max(0.0, float(N.max())) * 1e3
            Vc = max(0.0, 0.17 * (1 - 0.29 * Nt / (p["b"] * p["h"])) * akar(fc) * p["b"] * d)     # 22.5.5.1, 22.5.7
            s = _sengkang(w, p["b"], d, fc, min(a["fyt"], 420), a, z, Vc, Vu, nama)
            sk[z] = min(sk.get(z, 1e9), s or 0)
    if any(float(-N.min()) * 1e3 > 0.1 * fc * p["b"] * p["h"] for _, _, N, _, _ in gaya):
        w.catat("Gaya tekan balok lebih dari 0,1 f'c Ag. Ubah jenis desainnya menjadi kolom.")
    w.catat("Lentur dihitung sebagai tulangan tunggal. Panjang penyaluran, torsi, dan retak belum diperiksa.")
    if p["h"] > 900:
        w.catat("Tinggi balok lebih dari 900 mm memerlukan tulangan pinggang (9.7.2.3).")
    w.data = [("f'c", fc, "MPa"), ("fy", a["fy"], "MPa"), ("Maksimum per lapis", q.perlapis, "batang")]
    return w.hasil("beton", _b={"q": q, "n": tul, "a": a}, tulangan={"tipe": "balok", "D": D, "lentur": [[s, z, n] for (s, z), n in tul.items()],
                                      "sengkang": [[z, f"{a['kaki']}D{a['ds']:g}-{s:g}" if s else "tidak cukup"] for z, s in sk.items()]})


# ------------------------------------------------------------------ kolom dan penampang bertulangan
def susun_kolom(p, a, id_tul):
    """Susunan tulangan kolom dari yang paling sedikit, rasio 1% sampai 4%."""
    c = a["selimut"] + a["ds"]
    Ag = p["b"] * p["h"] if p["jenis"] == "persegi" else math.pi * p["d"]**2 / 4
    h = []
    for D in (x for x in DIA if x >= 13):
        if p["jenis"] == "persegi":
            x0, y0 = p["b"] / 2 - c - D / 2, p["h"] / 2 - c - D / 2
            for nx in range(2, 11):
                for ny in range(2, 11):
                    n = 2 * nx + 2 * ny - 4
                    # jarak bersih 40 mm atau 1,5 db; jarak antar batang paling jauh 200 mm
                    jx, jy = 2 * x0 / (nx - 1), 2 * y0 / (ny - 1)
                    if min(x0, y0) <= 0 or min(jx, jy) - D < max(40, 1.5 * D) or max(jx, jy) > 200 + 1e-6 and n < 8 and max(p["b"], p["h"]) > 300:
                        continue
                    if abs(jx - jy) > 0.6 * max(jx, jy):
                        continue
                    r = luas(D, n) / Ag
                    if 0.01 <= r <= 0.04:
                        t = [(-x0 + i * jx, s * y0) for i in range(nx) for s in (-1, 1)] + [(s * x0, -y0 + i * jy) for i in range(1, ny - 1) for s in (-1, 1)]
                        h.append((r, D, n, t))
        else:
            R = p["d"] / 2 - c - D / 2
            for n in range(6, 25, 2):
                if R <= 0 or 2 * R * math.sin(math.pi / n) - D < max(40, 1.5 * D):
                    continue
                r = luas(D, n) / Ag
                if 0.01 <= r <= 0.04:
                    h.append((r, D, n, [(R * math.sin(2 * math.pi * i / n), R * math.cos(2 * math.pi * i / n)) for i in range(n)]))
    if not h:
        raise TidakDidukung("Ukuran kolom tidak memungkinkan tulangan 1% sampai 4%.")
    h.sort(key=lambda z: (round(z[0], 4), z[2]))
    pilih, akhir = [], 0
    for z in h:                                         # cukup satu calon untuk tiap kenaikan 4%
        if z[0] > akhir * 1.04:
            pilih.append(z)
            akhir = z[0]
    return [(D, n, {"jenis": "desain", "nama": p.get("nama", ""), "bentuk": [{**p, "x": 0, "y": 0, "sudut": 0}] +
                    [{"jenis": "tulangan", "x": x, "y": y, "d": D, "material": id_tul} for x, y in t]}) for _, D, n, t in pilih]


_pm, _nominal = {}, {}


def kurva(p, material, putar):
    k = (repr(p.get("bentuk") or p), repr(sorted((i, sorted(m.items(), key=str)) for i, m in material.items())), putar)
    if k not in _pm:
        if len(_pm) > 400:
            _pm.clear()
            _nominal.clear()
        s = Penampang(p, material, putar)
        i = s.interaksi(40)
        pos = np.array([[q[3], q[2]] for q in i["positif"]])
        neg = np.array([[-q[3], q[2]] for q in i["negatif"]])
        _pm[k] = (s, np.vstack([pos, neg[::-1]]))
        _nominal[id(s)] = [[[q[1], q[0]] for q in i["positif"]], [[q[3], q[2]] for q in i["positif"]]]
    return _pm[k]


def pakai_pm(c, P, M):
    """Rasio jarak titik (M, P) terhadap batas kurva searah garis dari titik asal; P tekan positif."""
    if abs(P) < 1e-9 and abs(M) < 1e-9:
        return 0.0
    a, b = c, np.roll(c, -1, axis=0)
    d = b - a
    # titik asal + t (M, P) = a + u d
    det = M * -d[:, 1] + P * d[:, 0]
    with np.errstate(divide="ignore", invalid="ignore"):
        t = (a[:, 0] * -d[:, 1] + a[:, 1] * d[:, 0]) / det
        u = (M * a[:, 1] - P * a[:, 0]) / det
    k = (np.abs(det) > 1e-12) & (u >= -1e-9) & (u <= 1 + 1e-9) & (t > 1e-9)
    return float(1 / t[k].min()) if k.any() else 99.0


def kolom(p, material, a, par, gaya, pdelta, putar, id_tul):
    """Kolom: persegi/lingkaran polos dicarikan tulangannya, penampang bertulangan diperiksa."""
    berisi = p["jenis"] == "desain"
    if berisi and not any(b["jenis"] == "tulangan" for b in p["bentuk"]):
        raise TidakDidukung("Penampang beton rancangan ini belum mempunyai tulangan.")
    if not berisi and p["jenis"] not in ("persegi", "lingkaran"):
        raise TidakDidukung("Bentuk penampang beton ini belum didukung.")
    calon = [(None, None, p)] if berisi else susun_kolom(p, a, id_tul)
    dasar = Penampang(p, material, putar)
    fc = min(material[k]["fc"] for k in {s[3] for s in dasar.kotor} if material[k]["jenis"] == "beton")
    Ag, h = dasar.A, dasar.h
    L = par["L"]
    klu = par["Kx"] * (par["Lx"] or L) * 1000
    r = math.sqrt(dasar.I / Ag)
    kel = klu / r
    EI = 0.25 * dasar.EI / dasar.fI                     # kN.m2; 0,4 Ec Ig / (1 + 0,6)
    Pc = math.pi**2 * EI / (klu / 1000)**2
    tuntut = []
    for nama, x, N, V, M in gaya:
        P = -N
        d = 1.0
        if kel > 22 and not pdelta and P.max() > 0:     # 6.6.4.5, ragam tidak bergoyang, Cm = 1
            d = 1 / (1 - P.max() / 0.75 / Pc) if P.max() < 0.74 * Pc else 99.0
        Mm = np.maximum(P, 0) * (15 + 0.03 * h) / 1000  # 6.6.4.5.4
        Mu = np.where(np.abs(M) * d >= Mm, M * d, np.where(M < 0, -Mm, Mm) if kel > 22 else M)
        tuntut.append((nama, P, Mu, d))

    def terburuk(c, awal=np.inf):
        t = (0.0, None)
        for nama, P, Mu, d in tuntut:
            i = {int(np.argmax(np.abs(Mu))), int(np.argmax(P)), int(np.argmin(P)), int(np.argmax(Mu)), int(np.argmin(Mu)), 0, len(P) - 1}
            for j in i:
                q = pakai_pm(c, float(P[j]), float(Mu[j]))
                if q >= t[0]:
                    t = (q, (nama, float(P[j]), float(Mu[j]), d))
                if q > awal:
                    return t
        return t
    # rasio tidak selalu turun merata terhadap luas, jadi calon dicoba berurutan
    for D, n, s in calon:
        sp, c = kurva(s, material, putar)
        rasio, k = terburuk(c, 1.0 if s is not calon[-1][2] else np.inf)
        if rasio <= 1.0:
            break
    w = Lembar()
    nama, P, Mu, d = k
    teks = f"{n}D{D:g}" if n else "sesuai gambar"
    rho = sp.As / Ag * 100
    w.tambah("Aksial dan lentur (P–M)", "22.4, 10.5", rasio, 1.0, "", nama,
             [("Tulangan", 0, teks), ("Rasio tulangan", rho, "%"), ("Pu", P, "kN"), ("Mu terfaktor", Mu, "kN·m"), ("Pembesaran δ", d, ""), ("k lu/r", kel, "")], rasio=rasio)
    if berisi:
        w.tambah("Rasio tulangan minimum", "10.6.1.1", 1.0, max(rho, 1e-6), "%", nama, [("ρ", rho, "%")])
        w.tambah("Rasio tulangan maksimum", "10.6.1.1", rho, 8.0, "%", nama, [("ρ", rho, "%")])
    if d >= 99:
        w.catat("Beban aksial mendekati beban tekuk kolom. Perbesar penampang atau pendekkan panjang tekuk.")
    db = D or min(b["d"] for b in p["bentuk"] if b["jenis"] == "tulangan")
    lebar = Ag / h
    dv = 0.8 * h
    jarak = min(16 * db, 48 * a["ds"], min(lebar, h))   # 25.7.2.1
    sk = []
    for nama, x, N, V, M in gaya:
        P = -N * 1e3
        Pm, Vu = float(P.min()), float(np.abs(V).max())
        f = 1 + Pm / (14 * Ag) if Pm >= 0 else max(0.0, 1 + 0.29 * Pm / Ag)
        sk.append(_sengkang(w, lebar, dv, fc, min(a["fyt"], 420), a, "kolom", 0.17 * f * akar(fc) * lebar * dv, Vu, nama, tambahan=jarak) or 0)
    if not pdelta and kel > 22:
        w.catat("Kolom langsing: momen diperbesar sebagai rangka tidak bergoyang. Jalankan P-Delta kalau rangkanya bergoyang.")
    w.catat("Tekuk dan lentur keluar bidang gambar serta sambungan tulangan belum diperiksa.")
    w.data = [("f'c", fc, "MPa"), ("fy", a["fy"], "MPa") if n else ("Luas tulangan", sp.As, "mm²"), ("k lu/r", kel, "")]
    return w.hasil("beton", _k={"s": s, "sp": sp, "a": a, "fc": fc, "db": db, "h": h, "lebar": lebar, "Ag": Ag, "rho": rho, "material": material, "putar": putar},
                   tulangan={"tipe": "kolom", "utama": teks, "rho": rho, "sengkang": [["seluruh tinggi", f"{a['kaki']}D{a['ds']:g}-{min(sk):g}" if min(sk) else "tidak cukup"]],
                                      "bentuk": s["bentuk"] if n else None},
                   pm={"kurva": c.tolist(), "nominal": _nominal[id(sp)][0], "rencana": _nominal[id(sp)][1], "titik": [[float(m), float(q), nm] for nm, P_, M_, _ in tuntut for m, q in ((M_[int(np.argmax(np.abs(M_)))], P_[int(np.argmax(np.abs(M_)))]),)]})


def desain(p, material, par, gaya, pdelta, putar, atur, tegak):
    tul = next((m for m in material.values() if m["id"] == atur.get("tulangan")), None) or next((m for m in material.values() if m["jenis"] == "tulangan"), None)
    if not tul:
        raise TidakDidukung("Belum ada material tulangan. Tambahkan di Material.")
    a = {"selimut": float(atur.get("selimut") or 40), "d": float(atur.get("dUtama") or 16), "ds": float(atur.get("dSengkang") or 10),
         "kaki": int(atur.get("kaki") or 2), "fy": tul["fy"], "fyt": tul["fy"]}
    jenis = par.get("jenis") or "otomatis"
    if jenis == "otomatis":
        s = Penampang(p, material)
        fcA = sum(q[2] * material[q[3]].get("fc", 0) for q in s.kotor)
        tekan = max(float(-N.min()) for _, _, N, _, _ in gaya) * 1e3
        jenis = "kolom" if tegak or tekan > 0.1 * fcA else "balok"
    if jenis == "balok" and p["jenis"] == "persegi":
        q = {**p, "b": p["h"], "h": p["b"]} if putar else p
        return balok(q, material[p["material"]], a, par["L"], gaya)
    h = kolom(p, material, a, par, gaya, pdelta, putar, tul["id"])
    if jenis == "balok":
        h["catatan"].insert(0, "Balok dengan tulangan tergambar diperiksa memakai diagram P–M penampangnya.")
    return h
