"""Desain komponen kayu gergajian menurut SNI 7973:2013 (adopsi NDS 2012), metode DFBK."""
import math

import numpy as np

from d_umum import Lembar, TidakDidukung, segmen

# Tabel 4.2.1: Fb, Ft, Fc, Fv, Fc tegak lurus, E, Emin (MPa)
MUTU = {f"E{e}": v + (e * 1000, e * 500) for e, v in {
    25: (26.0, 22.9, 22.9, 3.06, 6.11), 24: (24.4, 21.5, 21.5, 2.87, 5.74), 23: (23.2, 20.5, 20.5, 2.73, 5.46),
    22: (22.0, 19.4, 19.4, 2.59, 5.19), 21: (21.3, 18.8, 18.8, 2.50, 5.00), 20: (19.7, 17.4, 17.4, 2.31, 4.63),
    19: (18.5, 16.3, 16.3, 2.18, 4.35), 18: (17.3, 15.3, 15.3, 2.04, 4.07), 17: (16.5, 14.6, 14.6, 1.94, 3.89),
    16: (15.0, 13.2, 13.2, 1.76, 3.52), 15: (13.8, 12.2, 12.2, 1.62, 3.24), 14: (12.6, 11.1, 11.1, 1.48, 2.96),
    13: (11.8, 10.4, 10.4, 1.39, 2.78), 12: (10.6, 9.4, 9.4, 1.25, 2.50), 11: (9.1, 8.0, 8.0, 1.06, 2.13),
    10: (7.9, 6.9, 6.9, 0.93, 1.85), 9: (7.1, 6.3, 6.3, 0.83, 1.67), 8: (5.5, 4.9, 4.9, 0.65, 1.30),
    7: (4.3, 3.8, 3.8, 0.51, 1.02), 6: (3.1, 2.8, 2.8, 0.37, 0.74), 5: (2.0, 1.7, 1.7, 0.23, 0.46)}.items()}
KF = {"b": 2.54, "t": 2.70, "v": 2.88, "c": 2.40, "min": 1.76}      # Tabel 4.3.1
PHI = {"b": 0.85, "t": 0.80, "v": 0.75, "c": 0.90, "min": 0.85}


def stabil(q, c):
    """CL (c = 0,95) dan CP (c = 0,8) dari rasio tegangan kritis terhadap tegangan acuan."""
    a = (1 + q) / (2 * c)
    return a - math.sqrt(max(0.0, a * a - q / c))


def rebah(b, d):
    """Tabel 4.3.7: Cfu untuk kayu tebal 50 sampai 100 mm yang dilentur pada muka lebar; b lebar muka, d tebal."""
    if d > 101.6:
        return 1.0
    i = sum(b >= v for v in (100, 125, 150, 200, 250))
    return (1.0, 1.1, 1.1, 1.15, 1.15, 1.2)[i] if d < 87.5 else (1.0, 1.0, 1.05, 1.05, 1.05, 1.1)[i]


def desain(p, material, par, gaya, pdelta, putar, atur, efek):
    """efek: nama kombinasi -> faktor efek waktu (Lampiran N.3.3)."""
    m, w = material[p["material"]], Lembar()
    if p["jenis"] == "persegi":
        b, d = p["b"], p["h"]
    elif p["jenis"] == "lingkaran":
        b = d = p["d"] * math.sqrt(math.pi) / 2         # persegi berluas sama, 3.7.3
        w.catat("Penampang bundar dihitung sebagai persegi dengan luas sama.")
    else:
        raise TidakDidukung("Desain kayu mendukung penampang persegi dan bundar.")
    n = MUTU.get(m.get("mutu"))
    if not n:
        raise TidakDidukung("Mutu kayu belum dipilih di Material.")
    Fb, Ft, Fc, Fv, _, _, Emin = n
    basah, ulang = bool(atur.get("kayuBasah")), bool(atur.get("kayuBerulang"))
    CM = {"b": 0.85 if Fb > 8 else 1.0, "t": 1.0, "v": 0.97, "c": 0.8 if Fc > 5.2 else 1.0, "min": 0.9} if basah else dict.fromkeys(KF, 1.0)
    if putar:                                           # d selalu tinggi lentur di bidang gambar
        b, d = d, b
    Cfu = rebah(b, d) if b > d else 1.0
    CF = min(1.0, (305 / d) ** (1 / 9)) if min(b, d) >= 127 and d > 305 else 1.0
    Cr = 1.15 if ulang and min(b, d) <= 101.6 else 1.0
    A, S = b * d, b * d * d / 6
    L = par["L"]
    lx, ly, Lb = par["Kx"] * (par["Lx"] or L) * 1000, par["Ky"] * (par["Ly"] or L) * 1000, (par["Lb"] or L)
    Em = Emin * CM["min"] * KF["min"] * PHI["min"]
    FcEx, FcEy = 0.822 * Em / (lx / d)**2, 0.822 * Em / (ly / b)**2
    kel = max(lx / d, ly / b)
    w.data = [("Mutu", 0, m["mutu"]), ("Fb", Fb, "MPa"), ("Fc", Fc, "MPa"), ("Ft", Ft, "MPa"), ("Fv", Fv, "MPa"), ("Emin", Emin, "MPa"), ("CF", CF, ""), ("Cr", Cr, "")]
    if not pdelta:
        w.catat("P-Delta tidak dijalankan. Pengaruh P-δ sudah ada di rumus interaksi, tetapi goyangan (P-Δ) belum.")
    w.catat("Tumpu tegak lurus serat, sambungan, takikan, dan rangkak lendutan belum diperiksa.")
    for nama, x, N, V, M in gaya:
        lam = efek.get(nama, 0.8)
        f = lambda k, v: v * CM[k] * KF[k] * PHI[k] * lam
        C, T = max(0.0, float(-N.min())) * 1e3, max(0.0, float(N.max())) * 1e3
        Mu, Vu = float(np.abs(M).max()) * 1e6, float(np.abs(V).max()) * 1e3
        w.tambah("Geser", "3.4", 1.5 * Vu / A, f("v", Fv), "MPa", nama, [("fv", 1.5 * Vu / A, "MPa"), ("λ", lam, "")])
        fbs = f("b", Fb) * CF * Cr                      # Fb* tanpa Cfu dan CL
        terburuk, FbE, Fbt = 0.0, np.inf, fbs * Cfu
        for a, e in segmen(L, Lb):
            lu = (e - a) * 1000
            if d <= b:
                CL, RB, fE = 1.0, 0.0, np.inf
            else:                                       # Tabel 3.3.3, beban umum (catatan 1)
                q = lu / d
                le = 2.06 * lu if q < 7 else 1.63 * lu + 3 * d if q <= 14.3 else 1.84 * lu
                RB = math.sqrt(le * d) / b
                fE = 1.20 * Em / RB**2
                CL = stabil(fE / fbs, 0.95)
            k = (x >= a - 1e-6) & (x <= e + 1e-6)
            fb = max(float(np.abs(M[k]).max(initial=0)), float(np.abs(np.interp([a, e], x, M)).max())) * 1e6 / S
            Fbp = fbs * Cfu * CL
            if Mu > 1:
                w.tambah("Lentur", "3.3", fb, Fbp, "MPa", nama, [("fb", fb, "MPa"), ("λ", lam, ""), ("CL", CL, ""), ("RB", RB, ""), ("Cfu", Cfu, ""), ("Fb'", Fbp, "MPa")])
                if RB > 0:
                    w.tambah("Kelangsingan balok RB", "3.3.3.7", RB, 50, "", nama, [("RB", RB, "")])
            if fb / Fbp >= terburuk:
                terburuk, FbE, Fbt = fb / Fbp, fE, Fbp
        fb = Mu / S
        if C > 1:
            fcs, fc = f("c", Fc), C / A
            CP = min(stabil(FcEx / fcs, 0.8), stabil(FcEy / fcs, 0.8))
            w.tambah("Tekan", "3.6, 3.7", fc, fcs * CP, "MPa", nama, [("fc", fc, "MPa"), ("CP", CP, ""), ("le/d", kel, ""), ("λ", lam, ""), ("Fc'", fcs * CP, "MPa")])
            w.tambah("Kelangsingan kolom le/d", "3.7.1.4", kel, 50, "", nama, [("le/d", kel, "")])
            if Mu > 1:
                if fc >= FcEx or fc >= FcEy:
                    r = 99.0
                else:
                    r = max((fc / fcs / CP)**2 + fb / (Fbt * (1 - fc / FcEx)), fc / FcEy + (fb / FbE)**2)
                w.tambah("Kombinasi tekan dan lentur", "3.9.2", r, 1.0, "", nama, [("fc/Fc'", fc / fcs / CP, ""), ("fb/Fb'", fb / Fbt, ""), ("FcE1", FcEx, "MPa")], rasio=r)
        if T > 1:
            ft, Ftp = T / A / (par.get("U") or 1), f("t", Ft)
            w.tambah("Tarik", "3.8", ft, Ftp, "MPa", nama, [("ft", ft, "MPa"), ("λ", lam, ""), ("Ft'", Ftp, "MPa")])
            if Mu > 1:
                r = max(ft / Ftp + fb / (fbs * Cfu), (fb - ft) / Fbt)
                w.tambah("Kombinasi tarik dan lentur", "3.9.1", r, 1.0, "", nama, [("ft/Ft'", ft / Ftp, ""), ("fb/Fb*", fb / fbs / Cfu, "")], rasio=r)
    return w.hasil("kayu")
