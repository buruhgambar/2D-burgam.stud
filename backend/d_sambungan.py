"""Sambungan baja menurut SNI 1729:2020 Bab J: pelat sirip, pelat sayap momen, pelat buhul, dan pelat landas.

Gaya diambil dari ujung batang pada setiap kombinasi. Ukuran yang tidak diisi dicarikan otomatis. N, mm, MPa.
"""
import math

import numpy as np

from d_umum import Lembar, TidakDidukung

E = 200000.0
MUTU = {"A307": (310, 186), "A325-N": (620, 372), "A325-X": (620, 469), "A490-N": (780, 469), "A490-X": (780, 579)}     # Tabel J3.2
LUBANG = {16: 18, 20: 22, 22: 24, 24: 27, 27: 30, 30: 33, 36: 39}                                                     # Tabel J3.3M
TEPI = {16: 22, 20: 26, 22: 28, 24: 30, 27: 34, 30: 38, 36: 46}                                                       # Tabel J3.4M
PELAT = (6, 8, 10, 12, 16, 19, 22, 25, 28, 32, 36, 40, 45, 50)


def naik(v, k):
    return math.ceil(v / k - 1e-9) * k


class Baut:
    def __init__(self, par, atur):
        self.d = int(par.get("d") or atur.get("dBaut") or 20)
        if self.d not in LUBANG:
            raise TidakDidukung("Diameter baut harus M16, M20, M22, M24, M27, M30, atau M36.")
        self.mutu = par.get("mutu") or atur.get("mutuBaut") or "A325-N"
        self.Fnt, self.Fnv = MUTU[self.mutu]
        self.A = math.pi * self.d**2 / 4
        self.dh, self.dn = LUBANG[self.d], LUBANG[self.d] + 2       # lubang nominal dan untuk luas netto, B4.3b
        self.s, self.le = naik(3 * self.d, 5), max(naik(1.5 * self.d, 5), TEPI[self.d])
        self.geser = 0.75 * self.Fnv * self.A

    def tumpu(self, t, Fu, lc):
        return 0.75 * min(1.2 * lc * t * Fu, 2.4 * self.d * t * Fu)     # J3-6a


def las_min(t):
    return 3 if t <= 6 else 5 if t <= 13 else 6 if t <= 19 else 8       # Tabel J2.4


def blok(t, Fy, Fu, Agv, Anv, Ant):
    return 0.75 * t * (min(0.6 * Fu * Anv, 0.6 * Fy * Agv) + Fu * Ant)  # J4-5, Ubs = 1


def _pelat(atur):
    return float(atur.get("fyPelat") or 240), float(atur.get("fuPelat") or 370), float(atur.get("fexx") or 482)


# ------------------------------------------------------------------ pelat sirip (geser)
def sirip(w, gaya, s, q, n, tp, a, atur, awalan=""):
    """gaya: [(kombinasi, N tarik +, V, M)] dalam kN."""
    Fy, Fu, Fexx = _pelat(atur)
    hp = (n - 1) * q.s + 2 * q.le
    e = a / 2 if n <= 5 else a
    I = q.s**2 * n * (n * n - 1) / 12
    las = max(naik(5 / 8 * tp, 1), las_min(min(tp, s.tw)))
    Vy, Vr = 0.6 * Fy * hp * tp, 0.75 * 0.6 * Fu * (hp - n * q.dn) * tp
    Agv = (n - 1) * q.s + q.le
    Vb = blok(tp, Fy, Fu, Agv, Agv - (n - 0.5) * q.dn, q.le - q.dn / 2)
    Zn = hp * hp / 4 - q.dn * q.s * (n * n - (n % 2)) / 4
    Mn = min(0.9 * Fy * tp * hp * hp / 4, 0.75 * Fu * tp * Zn)
    lc = min(q.s - q.dh, q.le - q.dh / 2)
    kt = min(q.tumpu(tp, Fu, lc), q.tumpu(s.tw, s.Fu or 1.2 * s.Fy, min(q.s - q.dh, q.le - q.dh / 2 if any(abs(g[1]) > 1 for g in gaya) else 1e9)))
    for nama, N, V, _ in gaya:
        N, V = abs(N) * 1e3, abs(V) * 1e3
        r = math.hypot(V * e * (n - 1) * q.s / 2 / I + N / n, V / n)
        w.tambah(awalan + "Geser baut", "J3.6", r / 1e3, q.geser / 1e3, "kN", nama, [("Gaya tiap baut", r / 1e3, "kN"), ("Eksentrisitas", e, "mm"), ("φrn", q.geser / 1e3, "kN")])
        w.tambah(awalan + "Tumpu dan sobek lubang", "J3.10", r / 1e3, kt / 1e3, "kN", nama, [("lc", lc, "mm"), ("Tebal badan balok", s.tw, "mm")])
        w.tambah(awalan + "Leleh geser pelat", "J4.2(a)", V / 1e3, Vy / 1e3, "kN", nama)
        w.tambah(awalan + "Putus geser pelat", "J4.2(b)", V / 1e3, Vr / 1e3, "kN", nama)
        w.tambah(awalan + "Blok geser pelat", "J4.3", V / 1e3, Vb / 1e3, "kN", nama)
        x = (V / min(Vy, Vr))**2 + (V * a / Mn + N / (0.9 * Fy * hp * tp))**2
        w.tambah(awalan + "Lentur dan geser pelat", "J4.5", x, 1.0, "", nama, [("Mu", V * a / 1e6, "kN·m"), ("φMn", Mn / 1e6, "kN·m")], rasio=x)
        f = math.hypot(V / (2 * hp), 3 * V * a / hp**2 + N / (2 * hp))
        k = 0.75 * 0.6 * Fexx * 0.707 * las
        w.tambah(awalan + "Las sudut pelat", "J2.4", f, k, "N/mm", nama, [("Kaki las", las, "mm", "dua sisi")])
    w.tambah(awalan + "Daktilitas rotasi", "AISC Manual Bagian 10", min(tp, s.tw), q.d / 2 + 2, "mm", "ketentuan detail", [("Syarat", 0, "t ≤ d/2 + 2 mm")])
    return {"n": n, "tp": tp, "hp": hp, "a": a, "s": q.s, "le": q.le, "d": q.d, "las": las, "mutu": q.mutu, "lebar": a + q.le}


def rancang_sirip(gaya, s, par, atur):
    if s.jenis not in ("I", "U"):
        raise TidakDidukung("Pelat sirip hanya untuk balok profil I atau kanal.")
    q, a = Baut(par, atur), float(par.get("a") or 60)
    muat = [n for n in range(2, 13) if (n - 1) * q.s + 2 * q.le <= s.hw]
    if not muat:
        raise TidakDidukung(f"Badan balok terlalu pendek untuk dua baut M{q.d}. Pakai baut lebih kecil.")
    ns = [int(par["n"])] if par.get("n") else [n for n in muat if (n - 1) * q.s + 2 * q.le >= s.hw / 2] or muat[-1:]
    ts = [float(par["tp"])] if par.get("tp") else [t for t in PELAT if t <= q.d / 2 + 2 + 1e-9]
    for n in ns:
        for t in ts:
            w = Lembar()
            u = sirip(w, gaya, s, q, n, t, a, atur)
            h = w.hasil("sirip")
            if h["rasio"] <= 1:
                break
        if h["rasio"] <= 1:
            break
    if u["hp"] > s.hw:
        w.tambah("Tinggi pelat", "ukuran", u["hp"], s.hw, "mm", "ketentuan detail")
        h = w.hasil("sirip")
    w.catat("Kolom atau balok penumpu tempat pelat dilas belum diperiksa kekuatan lokalnya.")
    return h, u


# ------------------------------------------------------------------ sambungan momen pelat sayap
def rancang_momen(gaya, s, par, atur, kol, lawan):
    """lawan: momen balok di seberang kolom untuk kombinasi yang sama (kN.m), untuk zona panel."""
    if s.jenis != "I":
        raise TidakDidukung("Sambungan momen hanya untuk balok profil I.")
    q = Baut(par, atur)
    Fy, Fu, Fexx = _pelat(atur)
    g = max(s.tw + 2 * (s.r + q.d), 0.55 * s.b)
    if (s.b - g) / 2 < TEPI[q.d]:
        raise TidakDidukung(f"Sayap balok terlalu sempit untuk baut M{q.d}. Pakai baut lebih kecil.")
    bp = s.b
    a = q.le + 20
    ns = [int(par["n"])] if par.get("n") else range(2, 11)
    ts = [float(par["tp"])] if par.get("tp") else [t for t in PELAT if t >= 8]

    def coba(nr, tp):
        w = Lembar()
        Afg, Afn = s.b * s.tf, (s.b - 2 * q.dn) * s.tf
        Fub = s.Fu or 1.2 * s.Fy
        Yt = 1.0 if s.Fy / Fub <= 0.8 else 1.1
        Mbr = Fub * Afn / Afg * s.Sx if Fub * Afn < Yt * s.Fy * Afg else s.Fy * s.Zx
        r = tp / math.sqrt(12)
        kl = 0.65 * a / r
        Fe = math.pi**2 * E / kl**2
        Fcr = Fy if kl <= 25 else 0.658**(Fy / Fe) * Fy
        lc = min(q.s - q.dh, q.le - q.dh / 2)
        kt = min(q.tumpu(tp, Fu, lc), q.tumpu(s.tf, Fub, lc), q.geser)
        L = (nr - 1) * q.s + q.le
        Vb = blok(tp, Fy, Fu, 2 * L, 2 * (L - (nr - 0.5) * q.dn), 2 * ((bp - g) / 2 - q.dn / 2))
        for nama, N, V, M in gaya:
            P = abs(M) * 1e6 / s.d + abs(N) * 1e3 / 2
            I = [("Gaya sayap Puf", P / 1e3, "kN")]
            w.tambah("Baut sayap", "J3.6, J3.10", P / 1e3, 2 * nr * kt / 1e3, "kN", nama, I + [("Jumlah baut", 2 * nr, "tiap sayap"), ("φrn tiap baut", kt / 1e3, "kN")])
            w.tambah("Leleh tarik pelat sayap", "J4.1(a)", P / 1e3, 0.9e-3 * Fy * bp * tp, "kN", nama, I)
            w.tambah("Putus tarik pelat sayap", "J4.1(b)", P / 1e3, 0.75e-3 * Fu * min(bp - 2 * q.dn, 0.85 * bp) * tp, "kN", nama, I)
            w.tambah("Blok geser pelat sayap", "J4.3", P / 1e3, Vb / 1e3, "kN", nama, I)
            w.tambah("Tekan pelat sayap", "J4.4", P / 1e3, 0.9e-3 * Fcr * bp * tp, "kN", nama, I + [("KL/r", kl, "")])
            w.tambah("Lentur balok di lubang baut", "F13.1", abs(M), 0.9e-6 * Mbr, "kN·m", nama)
        return w
    pilih = None
    for tp in ts:                                       # pelat dulu, baru jumlah baut
        for nr in ns:
            w = coba(nr, tp)
            h = w.hasil("momen")
            if pilih is None or h["rasio"] < pilih[1]["rasio"] - 1e-9:
                pilih = (w, h, nr, tp)
            if h["rasio"] <= 1:
                break
        if pilih[1]["rasio"] <= 1:
            break
    w, h, nr, tp = pilih
    qs = Baut({**par, "n": None}, atur)
    muat = [n for n in range(2, 13) if (n - 1) * qs.s + 2 * qs.le <= s.hw]
    if not muat:
        raise TidakDidukung("Badan balok terlalu pendek untuk pelat geser.")
    gv = [(k, 0.0, V, 0.0) for k, _, V, _ in gaya]      # gaya aksial dan momen sudah dipikul sayap
    for n in muat:
        for t in (6, 8, 10, 12):
            if t > qs.d / 2 + 2:
                continue
            c = Lembar()
            badan = sirip(c, gv, s, qs, n, t, 60, atur, "Badan: ")
            if c.hasil("x")["rasio"] <= 1:
                break
        if c.hasil("x")["rasio"] <= 1:
            break
    w.cek.update(c.cek)
    kolom = _kolom(w, gaya, s, tp, kol, lawan) if kol else None
    if not kol:
        w.catat("Kolom profil I di ujung ini tidak ditemukan, jadi kekuatan lokal kolom (J10) tidak diperiksa.")
    w.catat("Pelat sayap dilas ke kolom dengan las tumpul penetrasi penuh. Untuk SRPMK sambungan harus terprakualifikasi SNI 7972; jenis ini tidak dihitung menurut prosedur itu.")
    return w.hasil("momen"), {"n": nr, "tp": tp, "bp": bp, "g": g, "a": a, "s": q.s, "le": q.le, "d": q.d, "mutu": q.mutu, "badan": badan, "kolom": kolom, "panjang": a + (nr - 1) * q.s + q.le}


def _kolom(w, gaya, s, lb, k, lawan):
    """Kekuatan lokal kolom J10; kekurangannya dijadikan kebutuhan pelat pengaku dan pengganda."""
    Pf = max(abs(M) * 1e6 / s.d + abs(N) * 1e3 / 2 for _, N, _, M in gaya)
    kd = k.tf + k.r
    R = {"Lentur lokal sayap kolom (J10.1)": 0.9 * 6.25 * k.Fy * k.tf**2,
         "Leleh lokal badan kolom (J10.2)": k.Fy * k.tw * (5 * kd + lb),
         "Lipat badan kolom (J10.3)": 0.75 * 0.80 * k.tw**2 * (1 + 3 * lb / k.d * (k.tw / k.tf)**1.5) * math.sqrt(E * k.Fy * k.tf / k.tw)}
    lemah = min(R, key=R.get)
    kaku = None
    if Pf > R[lemah]:
        bs = math.floor((min(k.b, s.b) - k.tw) / 2)
        A = (Pf - R[lemah]) / (0.9 * k.Fy)
        ts = max(A / (2 * bs), lb / 2, bs * math.sqrt(k.Fy / E) / 0.56)
        kaku = {"t": next((t for t in PELAT if t >= ts), PELAT[-1]), "b": bs}
        w.catat(f"Kolom perlu sepasang pelat pengaku {kaku['b']}×{kaku['t']} mm sejajar tiap sayap balok, karena {lemah[0].lower() + lemah[1:]} hanya {R[lemah] / 1e3:.0f} kN.")
    for a, r in R.items():
        w.data.append((a, r / 1e3, "kN", "φRn tanpa pengaku"))
    ganda = 0
    for nama, N, V, M in gaya:
        Vp = abs(M - lawan.get(nama, 0.0)) * 1e6 / (s.d - s.tf)
        Rn = 0.9 * 0.6 * k.Fy * k.d * k.tw
        if Vp > Rn:
            ganda = max(ganda, (Vp - Rn) / (0.9 * 0.6 * k.Fy * k.d))
    if ganda:
        ganda = next((t for t in PELAT if t >= ganda), PELAT[-1])
        w.catat(f"Zona panel kolom perlu pelat pengganda badan setebal {ganda} mm.")
    for nama, N, V, M in gaya:
        Vp = abs(M - lawan.get(nama, 0.0)) * 1e6 / (s.d - s.tf)
        w.tambah("Geser zona panel kolom", "J10.6", Vp / 1e3, 0.9e-3 * 0.6 * k.Fy * k.d * (k.tw + ganda), "kN", nama, [("Pelat pengganda", ganda, "mm"), ("Tebal badan kolom", k.tw, "mm")])
    return {"d": k.d, "b": k.b, "tf": k.tf, "tw": k.tw, "kaku": kaku, "ganda": ganda}


# ------------------------------------------------------------------ pelat buhul
def rancang_buhul(gaya, s, par, atur):
    las = par.get("alat") == "las" or s.jenis in ("pipa", "kotak")
    Fy, Fu, Fexx = _pelat(atur)
    Fum = s.Fu or 1.2 * s.Fy
    te = s.tw if s.jenis in ("I", "U") else s.t if s.jenis in ("pipa", "kotak") else None
    if te is None:
        raise TidakDidukung("Bentuk batang ini belum didukung untuk pelat buhul.")
    lb = float(par.get("Lb") or 100)                    # panjang pelat yang bebas menekuk
    ts = [float(par["tp"])] if par.get("tp") else PELAT
    tinggi = s.hw if s.jenis in ("I", "U") else s.d

    def pelat(w, tp, lebar):
        r = tp / math.sqrt(12)
        kl = 1.2 * lb / r                               # K = 1,2: ujung pelat dapat bergoyang, konservatif
        Fe = math.pi**2 * E / max(kl, 1e-6)**2
        Fcr = Fy if kl <= 25 else 0.658**(Fy / Fe) * Fy if Fy / Fe <= 2.25 else 0.877 * Fe
        for nama, N, _, _ in gaya:
            P = abs(N)
            I = [("Lebar Whitmore", lebar, "mm")]
            if N >= 0:
                w.tambah("Leleh pelat buhul", "J4.1(a)", P, 0.9e-3 * Fy * lebar * tp, "kN", nama, I)
            else:
                w.tambah("Tekuk pelat buhul", "J4.4", P, 0.9e-3 * Fcr * lebar * tp, "kN", nama, I + [("KL/r", kl, "")])
    if las:
        garis = 4 if s.jenis in ("pipa", "kotak") else 2
        for tp in ts:
            kaki = float(par.get("kaki") or min(max(las_min(min(te, tp)), 5 if te > 5 else 3), te if te < 6 else te - 2))
            f = 0.75 * min(0.6 * Fexx * 0.707 * kaki, 0.6 * Fum * te)       # logam las atau logam dasar batang
            Pm = max(abs(N) for _, N, _, _ in gaya) * 1e3
            Ls = float(par.get("Llas") or naik(max(Pm / f / garis, 4 * kaki, tinggi if garis == 4 else 40), 10))
            w = Lembar()
            pelat(w, tp, tinggi + 2 * Ls * math.tan(math.radians(30)))
            x = s.d / math.pi if s.jenis == "pipa" else (s.b**2 + 2 * s.b * s.d) / (4 * (s.b + s.d)) if s.jenis == "kotak" else 0
            U = max(0.0, 1 - x / Ls) if garis == 4 else 1.0
            Ae = (s.A - 2 * (tp + 2) * te if garis == 4 else tinggi * te) * U
            for nama, N, _, _ in gaya:
                w.tambah("Las sudut", "J2.4", abs(N), f * garis * Ls / 1e3, "kN", nama, [("Kaki las", kaki, "mm"), ("Panjang tiap garis", Ls, "mm"), ("Jumlah garis", garis, "")])
                if N > 0:
                    w.tambah("Putus batang di sambungan", "D2(b), D3", N, 0.75e-3 * Fum * Ae, "kN", nama, [("U", U, ""), ("Ae", Ae, "mm²")])
                w.tambah("Geser pelat di sepanjang las", "J4.2", abs(N), min(0.6 * Fy, 0.75 * 0.6 * Fu) * 2 * tp * Ls / 1e3, "kN", nama)
            h = w.hasil("buhul")
            if h["rasio"] <= 1:
                break
        u = {"las": True, "tp": tp, "kaki": kaki, "Llas": Ls, "garis": garis, "tinggi": tinggi}
    else:
        q = Baut(par, atur)
        if tinggi < 2 * q.le:
            raise TidakDidukung(f"Badan batang terlalu sempit untuk baut M{q.d}. Pakai las atau baut lebih kecil.")
        garis = 2 if tinggi >= 2 * q.le + q.s else 1
        ns = [int(par["n"])] if par.get("n") else range(2, 13)
        pilih = None
        for tp in ts:
            for n in ns:
                w = Lembar()
                L = (n - 1) * q.s
                pelat(w, tp, (garis - 1) * q.s + 2 * L * math.tan(math.radians(30)) if n > 1 else q.s)
                lc = min(q.s - q.dh, q.le - q.dh / 2)
                kt = min(q.geser, q.tumpu(tp, Fu, lc), q.tumpu(te, Fum, lc))
                U = 1.0 if garis > 1 else 0.7
                for nama, N, _, _ in gaya:
                    P = abs(N)
                    w.tambah("Baut", "J3.6, J3.10", P, garis * n * kt / 1e3, "kN", nama, [("Jumlah baut", garis * n, ""), ("φrn tiap baut", kt / 1e3, "kN"), ("Tebal badan batang", te, "mm")])
                    if N > 0:
                        for bg, t_, fy_, fu_ in (("pelat", tp, Fy, Fu), ("batang", te, s.Fy, Fum)):
                            Agv = garis * (L + q.le) if garis == 2 else L + q.le
                            Anv = Agv - garis * (n - 0.5) * q.dn
                            Ant = q.s - q.dn if garis == 2 else q.le - q.dn / 2
                            w.tambah(f"Blok geser {bg}", "J4.3", P, blok(t_, fy_, fu_, Agv, Anv, Ant) / 1e3, "kN", nama)
                        An = s.A - garis * q.dn * te
                        Ub = max(0.6, min(0.9, U)) if s.jenis == "I" else U
                        Ae = max(An * min(Ub, max(0.0, 1 - (s.b / 4) / L)), tinggi * te - garis * q.dn * te)
                        w.tambah("Putus batang di lubang baut", "D2(b), D3", P, 0.75e-3 * Fum * Ae, "kN", nama, [("Ae", Ae, "mm²", "hanya badan yang tersambung")])
                h = w.hasil("buhul")
                if pilih is None or h["rasio"] < pilih[1]["rasio"] - 1e-9:
                    pilih = (w, h, n, tp)
                if h["rasio"] <= 1:
                    break
            if pilih[1]["rasio"] <= 1:
                break
        w, h, n, tp = pilih
        u = {"las": False, "n": n, "garis": garis, "tp": tp, "d": q.d, "mutu": q.mutu, "s": q.s, "le": q.le, "tinggi": tinggi}
    w.catat("Las atau baut pelat buhul ke batang utama belum dihitung karena bergantung pada bentuk pelat dan semua batang yang bertemu.")
    return w.hasil("buhul"), u


# ------------------------------------------------------------------ pelat landas
def rancang_landas(gaya, s, par, atur):
    """Prosedur AISC Design Guide 1 dengan tumpu beton J8."""
    Fy, Fu, _ = _pelat(atur)
    fc, rasio = float(atur.get("fcPondasi") or 25), float(atur.get("rasioA") or 1)
    q = Baut({"d": par.get("d") or 20, "mutu": "A307"}, atur)
    fua = float(atur.get("fuAngkur") or 400)
    Fnt, Fnv = 0.75 * fua, 0.45 * fua                   # batang berulir, Tabel J3.2
    bf = s.b if hasattr(s, "b") else s.d
    lb = naik(max(1.5 * q.d + 10, 40), 5)
    fp = 0.65 * 0.85 * fc * min(2.0, math.sqrt(rasio))
    ns = [int(par["n"])] if par.get("n") else (2, 3, 4)
    ukur = [(float(par["N"]), float(par.get("B") or par["N"]))] if par.get("N") else [(naik(s.d + 2 * (lb + q.d) + 50 * i, 50), naik(max(bf + 50 + 50 * i, bf * 1.1), 50)) for i in range(20)]

    def coba(N, B, n, tp):
        w = Lembar()
        f = N / 2 - lb
        m, nn = (N - 0.95 * s.d) / 2, (B - 0.80 * bf) / 2
        perlu = 0.0
        for nama, Nx, V, M in gaya:
            P, M, V = -Nx * 1e3, abs(M) * 1e6, abs(V) * 1e3
            q_ = fp * B
            T, fb, Y = 0.0, 0.0, N
            if P > 1:
                e = M / P
                if e <= N / 2 - P / (2 * q_):           # momen kecil: angkur tidak tertarik
                    Y = N - 2 * e
                    fb = P / (B * Y)
                else:
                    D = (f + N / 2)**2 - 2 * P * (e + f) / q_
                    if D < 0:
                        w.tambah("Tumpu beton", "J8", 99, 1, "", nama, [("Pelat", 0, "terlalu kecil untuk momennya")], rasio=99)
                        continue
                    Y = f + N / 2 - math.sqrt(D)
                    fb, T = fp, q_ * Y - P
            else:                                       # tarik: angkur kedua sisi, momen lewat jarak antar angkur
                T = -P / 2 + M / (2 * f)
                Y = 0.0
            w.tambah("Tumpu beton", "J8", fb, fp, "MPa", nama, [("Panjang tekan Y", Y, "mm")])
            l = max(m, nn, math.sqrt(s.d * bf) / 4 if M < 1 else 0)
            tb = 0.0
            for lx in (l, nn):
                if fb > 0 and lx > 0:
                    tb = max(tb, 1.49 * lx * math.sqrt(fb / Fy) if Y >= lx else 2.11 * math.sqrt(fb * Y * (lx - Y / 2) / Fy))
            x = max(0.0, f - s.d / 2 + (s.tf if hasattr(s, "tf") else s.t) / 2)
            tt = 2.11 * math.sqrt(max(T, 0) * x / (B * Fy)) if T > 0 else 0.0
            perlu = max(perlu, tb, tt)
            if tp:
                w.tambah("Tebal pelat landas", "DG1, F11", max(tb, tt), tp, "mm", nama, [("Akibat tumpu", tb, "mm"), ("Akibat tarik angkur", tt, "mm")])
            gesek = 0.75 * 0.4 * max(P, 0)
            Vb = max(0.0, V - gesek)
            fv = Vb / (2 * n * q.A)
            Fnt2 = min(Fnt, max(0.0, 1.3 * Fnt - Fnt / (0.75 * Fnv) * fv))
            w.tambah("Geser angkur", "J3.6", Vb / 1e3, 0.75e-3 * Fnv * 2 * n * q.A, "kN", nama, [("Ditahan gesekan", gesek / 1e3, "kN", "μ = 0,4")])
            if T > 0:
                w.tambah("Tarik angkur", "J3.7", T / 1e3, 0.75e-3 * Fnt2 * n * q.A, "kN", nama, [("Jumlah angkur tertarik", n, ""), ("F'nt", Fnt2, "MPa")])
        return w, perlu
    selesai = False
    for N, B in ukur:
        for n in ns:
            if (n - 1) * 3 * q.d + 2 * lb > B:
                continue
            w, perlu = coba(N, B, n, None)
            tp = float(par.get("tp") or next((t for t in PELAT if t >= perlu), PELAT[-1]))
            w, _ = coba(N, B, n, tp)
            h = w.hasil("landas")
            if h["rasio"] <= 1:
                selesai = True
                break
        if selesai:
            break
    else:
        if "h" not in locals():
            raise TidakDidukung("Angkur tidak muat di pelat. Perbesar pelat atau kurangi jumlah angkur.")
    w.catat("Kekuatan jebol beton, panjang penanaman, dan jarak tepi angkur (SNI 2847 Pasal 17) belum diperiksa.")
    w.catat("Las kolom ke pelat landas belum dihitung.")
    return w.hasil("landas"), {"N": N, "B": B, "n": n, "tp": tp, "d": q.d, "lb": lb, "kolomD": s.d, "kolomB": bf}


# ------------------------------------------------------------------ pengatur
def semua(R, m, daftar, atur):
    ujung = {}
    for d in daftar:
        a, z = d["rantai"][0], d["rantai"][-1]
        i = R.ele[a[0]].i if a[1] else R.ele[a[0]].j
        j = R.ele[z[0]].j if z[1] else R.ele[z[0]].i
        ujung.setdefault(i, []).append((d, 0))
        ujung.setdefault(j, []).append((d, -1))
    for d in daftar:
        x0, hasil = 0.0, {}
        for n, searah in d["rantai"]:
            e, b = R.ele[n], m["batang"][n]
            for sisi, par in (b.get("sambungan") or {}).items():
                if not par or not par.get("jenis"):
                    continue
                titik = e.i if sisi == "i" else e.j
                x = x0 if (sisi == "i") == searah else x0 + e.L
                hasil[f"{e.id}:{sisi}"] = _satu(R, d, titik, x, par, atur, ujung)
            x0 += e.L
        if hasil:
            d["h"]["sambungan"] = hasil


def _satu(R, d, titik, x, par, atur, ujung):
    try:
        s = d["h"].get("_s")
        if s is None:
            raise TidakDidukung("Sambungan hanya dihitung untuk batang baja canai panas.")
        if d["putar"] and par["jenis"] != "buhul":
            raise TidakDidukung("Sambungan batang yang diputar 90° belum didukung.")
        gaya = [(k, *(float(np.interp(x, X, v)) for v in (N, V, M))) for k, X, N, V, M in d["gaya"]]
        j = par["jenis"]
        if j == "sirip":
            h, u = rancang_sirip(gaya, s, par, atur)
            if any(abs(M) > 0.05 * 0.9e-6 * s.Fy * s.Zx for *_, M in gaya):
                h["catatan"].insert(0, "Ujung batang ini memikul momen di model, sedangkan pelat sirip dianggap sendi. Lepas momen ujungnya, atau pakai sambungan momen.")
        elif j == "momen":
            kol = next((z["h"]["_s"] for z, _ in ujung.get(titik, []) if z["tegak"] and z["h"].get("_s") and z["h"]["_s"].jenis == "I" and not z["putar"]), None)
            lawan = {}
            for z, i in ujung.get(titik, []):
                if z is not d and not z["tegak"]:
                    lawan = {k: float(M[i]) for k, _, _, _, M in z["gaya"]}
            h, u = rancang_momen(gaya, s, par, atur, kol, lawan)
        elif j == "buhul":
            h, u = rancang_buhul(gaya, s, par, atur)
        elif j == "landas":
            if not d["tegak"]:
                raise TidakDidukung("Pelat landas hanya untuk kolom.")
            h, u = rancang_landas(gaya, s, par, atur)
        else:
            raise TidakDidukung("Jenis sambungan tidak dikenal.")
        h.pop("_w", None)
        return {**h, "ukuran": u, "titik": R.idt[titik]}
    except TidakDidukung as g:
        return {"jenis": par.get("jenis"), "rasio": None, "status": "tidak", "cek": [], "catatan": [str(g)], "data": [], "titik": R.idt[titik]}

