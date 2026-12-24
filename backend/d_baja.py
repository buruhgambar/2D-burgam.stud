"""Desain komponen baja canai panas menurut SNI 1729:2020 (adopsi AISC 360-16), metode DFBK.

Satuan internal: N, mm, MPa. Gaya masukan kN, kN.m, dan m.
"""
import math

import numpy as np

from d_umum import Lembar, TidakDidukung, faktor_cb, segmen
from penampang import Penampang

E, G = 200000.0, 77200.0
PI2E = math.pi**2 * E


class Profil:
    """Sifat penampang baja untuk desain, x = sumbu kuat."""

    def __init__(self, p, material):
        self.p, self.jenis = p, p["jenis"]
        if self.jenis == "desain":
            b = p.get("bentuk") or []
            if not b or any(s["jenis"] != "I" for s in b):
                raise TidakDidukung("Penampang baja rancangan yang bisa didesain otomatis baru susunan profil H (misalnya cross H-Beam).")
            mats = {s["material"] for s in b}
            if len(mats) > 1:
                raise TidakDidukung("Profil pada penampang rancangan harus memakai satu material.")
            m = material[mats.pop()]
        elif self.jenis in ("I", "kotak", "pipa", "U"):
            m = material[p["material"]]
        else:
            raise TidakDidukung("Bentuk penampang baja ini belum didukung modul desain.")
        self.Fy, self.Fu = m.get("fy") or 0, m.get("fu") or 0
        if self.Fy <= 0:
            raise TidakDidukung("Nilai fy material belum diisi.")
        k, l = Penampang(p, material), Penampang(p, material, True)
        self.A, self.Ix, self.Iy = k.A, k.I, l.I
        self.Sx, self.Sy = min(k.Satas, k.Sbawah), min(l.Satas, l.Sbawah)
        self.Zx, self.Zy = k.Z, l.Z
        self.rx, self.ry = math.sqrt(self.Ix / self.A), math.sqrt(self.Iy / self.A)
        self.xo = 0.0
        if self.jenis == "I":
            h, b, tw, tf, r = p["h"], p["b"], p["tw"], p["tf"], p.get("r") or 0
            self.d, self.b, self.tw, self.tf, self.r = h, b, tw, tf, r
            self.ho, self.hw = h - tf, h - 2 * tf - 2 * r
            self.J = (2 * b * tf**3 + (h - tf) * tw**3) / 3
            self.Cw = self.Iy * self.ho**2 / 4
        elif self.jenis == "U":
            h, b, tw, tf = p["h"], p["b"], p["tw"], p["tf"]
            self.d, self.b, self.tw, self.tf, self.r = h, b, tw, tf, 0
            self.ho, self.hw = h - tf, h - 2 * tf
            c, a = b - tw / 2, h - tf
            q = 6 * c * tf + a * tw
            self.J = (2 * b * tf**3 + (h - 2 * tf) * tw**3) / 3
            self.Cw = tf * c**3 * a**2 / 12 * (3 * c * tf + 2 * a * tw) / q
            xb = l.yc + b / 2                           # titik berat dari punggung badan
            self.xo = xb - tw / 2 + 3 * c**2 * tf / q
        elif self.jenis == "kotak":
            t = p["t"]
            self.d, self.b, self.t = p["h"], p["b"], t
            a, c = self.b - t, self.d - t
            self.J, self.Cw = 2 * t * (a * c) ** 2 / (a + c), 0.0
        elif self.jenis == "pipa":
            self.d, self.t = p["d"], p["t"]
            self.J, self.Cw = 2 * self.Ix, 0.0
        else:
            self.J = sum((2 * s["b"] * s["tf"]**3 + (s["h"] - s["tf"]) * s["tw"]**3) / 3 for s in p["bentuk"])
            self.Cw = 0.0                               # diabaikan, konservatif
        self.ro2 = self.xo**2 + (self.Ix + self.Iy) / self.A

    # ------------------------------------------------------------ tekan, Bab E
    def tekan(self, Lx, Ly, Lz):
        """Kuat tekan nominal (N) dan rincian. Panjang efektif dalam mm."""
        Fy = self.Fy
        fex, fey = PI2E / max(Lx / self.rx, 1e-6)**2, PI2E / max(Ly / self.ry, 1e-6)**2
        Fe, ragam = (fex, "tekuk lentur sumbu x") if fex < fey else (fey, "tekuk lentur sumbu y")
        if self.jenis in ("I", "U", "desain"):
            fez = (PI2E * self.Cw / max(Lz, 1)**2 + G * self.J) / (self.A * self.ro2)
            if self.jenis == "U":
                H = 1 - self.xo**2 / self.ro2
                s = fex + fez
                fez = s / (2 * H) * (1 - math.sqrt(max(0, 1 - 4 * fex * fez * H / s**2)))
            if fez < Fe:
                Fe, ragam = fez, "tekuk torsi-lentur" if self.jenis == "U" else "tekuk torsi"
        Fcr = 0.658 ** (Fy / Fe) * Fy if Fy / Fe <= 2.25 else 0.877 * Fe
        Ae, langsing = self._luas_efektif(Fcr)
        return Fcr * Ae, [("KLx/rx", Lx / self.rx, ""), ("KLy/ry", Ly / self.ry, ""), ("Fe", Fe, "MPa", ragam),
                          ("Fcr", Fcr, "MPa"), ("Ae/Ag", Ae / self.A, "", "elemen langsing, E7" if langsing else ""),
                          ("φPn", 0.9e-3 * Fcr * Ae, "kN")]

    def _luas_efektif(self, Fcr):
        a = math.sqrt(E / self.Fy)
        if self.jenis == "pipa":
            q = self.d / self.t
            if q > 0.45 * E / self.Fy:
                raise TidakDidukung("Rasio D/t pipa melampaui batas SNI 1729.")
            if q <= 0.11 * E / self.Fy:
                return self.A, False
            return min(self.A, (0.038 * E / (self.Fy * q) + 2 / 3) * self.A), True

        def kurang(b, t, lr, c1, c2):
            l = b / t
            if l <= lr * math.sqrt(self.Fy / Fcr):
                return 0.0
            fel = (c2 * lr / l)**2 * self.Fy
            k = math.sqrt(fel / Fcr)
            return max(0.0, b - b * (1 - c1 * k) * k) * t
        if self.jenis == "kotak":
            lr, t = 1.40 * a, self.t
            q = 2 * (kurang(self.b - 3 * t, t, lr, 0.20, 1.38) + kurang(self.d - 3 * t, t, lr, 0.20, 1.38))
        elif self.jenis == "desain":
            q = 0.0
            for s in self.p["bentuk"]:
                if s["b"] / 2 / s["tf"] > 0.56 * a or (s["h"] - 2 * s["tf"]) / 2 / s["tw"] > 1.49 * a:
                    raise TidakDidukung("Elemen pelat penampang rancangan ini langsing; belum didukung.")
        elif self.jenis == "U":
            q = 2 * kurang(self.b, self.tf, 0.56 * a, 0.22, 1.49) + kurang(self.hw, self.tw, 1.49 * a, 0.18, 1.31)
        else:
            lr = 0.56 * a
            if self.r == 0:                             # profil tersusun: 0,64 akar(kc E/Fy)
                lr = 0.64 * a * math.sqrt(self._kc())
            q = 4 * kurang(self.b / 2, self.tf, lr, 0.22, 1.49) + kurang(self.hw, self.tw, 1.49 * a, 0.18, 1.31)
        return self.A - q, q > 0

    def _kc(self):
        return min(0.76, max(0.35, 4 / math.sqrt(self.hw / self.tw)))

    # ------------------------------------------------------------ lentur, Bab F
    def kelas(self):
        a = math.sqrt(E / self.Fy)
        n = lambda l, p, r: "kompak" if l <= p else "nonkompak" if l <= r else "langsing"
        if self.jenis in ("I", "U"):
            lf = self.b / (2 if self.jenis == "I" else 1) / self.tf
            rf = 1.0 * a if self.r or self.jenis == "U" else 0.95 * math.sqrt(self._kc() * E / (0.7 * self.Fy))
            return [("Sayap b/t", lf, "", n(lf, 0.38 * a, rf)), ("Badan h/tw", self.hw / self.tw, "", n(self.hw / self.tw, 3.76 * a, 5.70 * a))]
        if self.jenis == "kotak":
            lf, lw = (self.b - 3 * self.t) / self.t, (self.d - 3 * self.t) / self.t
            return [("Sayap b/t", lf, "", n(lf, 1.12 * a, 1.40 * a)), ("Badan h/t", lw, "", n(lw, 2.42 * a, 5.70 * a))]
        if self.jenis == "pipa":
            l = self.d / self.t
            return [("D/t", l, "", n(l, 0.07 * E / self.Fy, 0.31 * E / self.Fy))]
        return []

    def lentur_kuat(self, Lb, Cb):
        """Mn sumbu kuat (N.mm) untuk panjang tak terkekang Lb (mm)."""
        Fy, a = self.Fy, math.sqrt(E / self.Fy)
        Mp = Fy * self.Zx
        if self.jenis in ("I", "U"):
            lf = self.b / (2 if self.jenis == "I" else 1) / self.tf
            lw, FL = self.hw / self.tw, 0.7 * Fy
            kc = self._kc()
            lpf, lrf = 0.38 * a, (1.0 * a if self.r or self.jenis == "U" else 0.95 * math.sqrt(kc * E / FL))
            if lw <= 3.76 * a:
                Lp = 1.76 * self.ry * a
                c = 1.0 if self.jenis == "I" else self.ho / 2 * math.sqrt(self.Iy / self.Cw)
                rts = math.sqrt(math.sqrt(self.Iy * self.Cw) / self.Sx)
                j = self.J * c / (self.Sx * self.ho)
                Lr = 1.95 * rts * E / FL * math.sqrt(j + math.sqrt(j * j + 6.76 * (FL / E)**2))
                if Lb <= Lp:
                    Mltb = Mp
                elif Lb <= Lr:
                    Mltb = min(Mp, Cb * (Mp - (Mp - FL * self.Sx) * (Lb - Lp) / (Lr - Lp)))
                else:
                    F = Cb * PI2E / (Lb / rts)**2 * math.sqrt(1 + 0.078 * j * (Lb / rts)**2)
                    Mltb = min(Mp, F * self.Sx)
                if lf <= lpf:
                    Mflb = Mp
                elif lf <= lrf:
                    Mflb = Mp - (Mp - FL * self.Sx) * (lf - lpf) / (lrf - lpf)
                else:
                    Mflb = 0.9 * E * kc * self.Sx / lf**2
                pasal = "F2" if lf <= lpf else "F3"
            else:                                       # badan nonkompak/langsing: F5, boleh juga untuk F4
                if self.jenis == "U" or lw > 0.40 * E / Fy:
                    raise TidakDidukung("Badan profil terlalu langsing untuk ketentuan lentur SNI 1729.")
                aw = min(10.0, self.hw * self.tw / (self.b * self.tf))
                R = min(1.0, 1 - aw / (1200 + 300 * aw) * (lw - 5.7 * a))
                rt = self.b / math.sqrt(12 * (1 + aw / 6))
                Lp, Lr = 1.1 * rt * a, math.pi * rt * math.sqrt(E / FL)
                F = Fy if Lb <= Lp else min(Fy, Cb * (Fy - 0.3 * Fy * (Lb - Lp) / (Lr - Lp))) if Lb <= Lr \
                    else min(Fy, Cb * PI2E / (Lb / rt)**2)
                Mltb = R * F * self.Sx
                F = Fy if lf <= lpf else Fy - 0.3 * Fy * (lf - lpf) / (lrf - lpf) if lf <= lrf else 0.9 * E * kc / lf**2
                Mflb, Mp, pasal = R * F * self.Sx, R * Fy * self.Sx, "F5"
            Mn = min(Mp, Mltb, Mflb)
            return Mn, pasal, [("Lb", Lb / 1000, "m"), ("Lp", Lp / 1000, "m"), ("Lr", Lr / 1000, "m"), ("Cb", Cb, ""),
                               ("Mn leleh", Mp / 1e6, "kN·m"), ("Mn tekuk torsi lateral", Mltb / 1e6, "kN·m"),
                               ("Mn tekuk lokal sayap", Mflb / 1e6, "kN·m"), ("φMn", 0.9e-6 * Mn, "kN·m")]
        if self.jenis == "kotak":
            return self._lentur_kotak(self.b, self.d, self.Zx, self.Sx, self.Ix, Lb, Cb)
        if self.jenis == "pipa":
            q = self.d / self.t
            Mlb = Mp if q <= 0.07 * E / Fy else (0.021 * E / q + Fy) * self.Sx if q <= 0.31 * E / Fy else 0.33 * E / q * self.Sx
            Mn = min(Mp, Mlb)
            return Mn, "F8", [("Mn leleh", Mp / 1e6, "kN·m"), ("Mn tekuk lokal", Mlb / 1e6, "kN·m"), ("φMn", 0.9e-6 * Mn, "kN·m")]
        if self.Ix > 1.02 * self.Iy:
            raise TidakDidukung("Tekuk torsi lateral penampang rancangan yang tidak simetris dua arah belum didukung.")
        Mn = min(Mp, 1.6 * Fy * self.Sx)
        return Mn, "F1, F6", [("Mn leleh", Mn / 1e6, "kN·m", "tanpa tekuk torsi lateral karena Ix = Iy"), ("φMn", 0.9e-6 * Mn, "kN·m")]

    def _lentur_kotak(self, b, h, Z, S, I, Lb, Cb):
        Fy, t = self.Fy, self.t
        a, Mp = math.sqrt(E / Fy), Fy * Z
        lf, lw = (b - 3 * t) / t, (h - 3 * t) / t
        if lf <= 1.12 * a:
            Mf = Mp
        elif lf <= 1.40 * a:
            Mf = min(Mp, Mp - (Mp - Fy * S) * (3.57 * lf / a - 4.0))
        else:
            be = min(b - 3 * t, 1.92 * t * a * (1 - 0.38 / lf * a))
            q = (b - 3 * t) - be                        # bagian sayap tekan yang tidak efektif
            Mf = Fy * (I - 2 * q * t * ((h - t) / 2)**2) / (h / 2)       # dikurangi di kedua sayap, konservatif
        if lw <= 2.42 * a:
            Mw = Mp
        elif lw <= 5.70 * a:
            Mw = min(Mp, Mp - (Mp - Fy * S) * (0.305 * lw / a - 0.738))
        else:
            raise TidakDidukung("Badan profil kotak terlalu langsing.")
        ry = self.ry if h >= b else self.rx
        k = math.sqrt(self.J * self.A)
        Lp, Lr = 0.13 * E * ry * k / Mp, 2 * E * ry * k / (0.7 * Fy * S)
        if h <= b or Lb <= Lp:
            Ml = Mp
        elif Lb <= Lr:
            Ml = min(Mp, Cb * (Mp - (Mp - 0.7 * Fy * S) * (Lb - Lp) / (Lr - Lp)))
        else:
            Ml = min(Mp, 2 * E * Cb * k / (Lb / ry))
        Mn = min(Mp, Mf, Mw, Ml)
        return Mn, "F7", [("Mn leleh", Mp / 1e6, "kN·m"), ("Mn tekuk lokal sayap", Mf / 1e6, "kN·m"), ("Mn tekuk lokal badan", Mw / 1e6, "kN·m"),
                          ("Mn tekuk torsi lateral", Ml / 1e6, "kN·m"), ("φMn", 0.9e-6 * Mn, "kN·m")]

    def lentur_lemah(self, Lb):
        if self.jenis == "kotak":
            return self._lentur_kotak(self.d, self.b, self.Zy, self.Sy, self.Iy, Lb, 1.0)
        if self.jenis in ("pipa", "desain"):
            return self.lentur_kuat(Lb, 1.0)
        Fy, a = self.Fy, math.sqrt(E / self.Fy)
        Mp = min(Fy * self.Zy, 1.6 * Fy * self.Sy)
        l = self.b / (2 if self.jenis == "I" else 1) / self.tf
        if l <= 0.38 * a:
            Mf = Mp
        elif l <= 1.0 * a:
            Mf = Mp - (Mp - 0.7 * Fy * self.Sy) * (l - 0.38 * a) / (0.62 * a)
        else:
            Mf = 0.69 * E / l**2 * self.Sy
        Mn = min(Mp, Mf)
        return Mn, "F6", [("Mn leleh", Mp / 1e6, "kN·m"), ("Mn tekuk lokal sayap", Mf / 1e6, "kN·m"), ("φMn", 0.9e-6 * Mn, "kN·m")]

    # ------------------------------------------------------------ geser, Bab G
    def geser(self, lemah, L):
        """(phi, Vn, pasal, rincian) dalam N."""
        Fy = self.Fy

        def cv2(l, kv):
            q = math.sqrt(kv * E / Fy)
            return 1.0 if l <= 1.10 * q else 1.10 * q / l if l <= 1.37 * q else 1.51 * kv * E / (l * l * Fy)
        if self.jenis == "desain":
            s = [x for x in self.p["bentuk"]]
            A = min(sum(x["h"] * x["tw"] for x in s if abs(((x.get("sudut") or 0) - q) % 180) < 1) for q in (0, 90))
            lw = max((x["h"] - 2 * x["tf"]) / x["tw"] for x in s)
            if A <= 0:
                raise TidakDidukung("Arah badan profil rancangan harus 0° atau 90°.")
            c = cv2(lw, 5.34)
            return 0.9, 0.6 * Fy * A * c, "G2", [("Aw", A, "mm²", "badan searah geser saja"), ("Cv", c, ""), ("φVn", 0.9 * 0.6e-3 * Fy * A * c, "kN")]
        if self.jenis == "pipa":
            q = self.d / self.t
            F = min(0.6 * Fy, max(1.60 * E / (math.sqrt(max(L / 2, 1) / self.d) * q**1.25), 0.78 * E / q**1.5))
            return 0.9, F * self.A / 2, "G5", [("Fcr", F, "MPa"), ("φVn", 0.9e-3 * F * self.A / 2, "kN")]
        if self.jenis == "kotak":
            h = (self.b if lemah else self.d) - 3 * self.t
            c = cv2(h / self.t, 5.0)
            A = 2 * h * self.t
            return 0.9, 0.6 * Fy * A * c, "G4", [("Aw", A, "mm²"), ("Cv2", c, ""), ("φVn", 0.9 * 0.6e-3 * Fy * A * c, "kN")]
        if lemah:
            c = cv2(self.b / (2 if self.jenis == "I" else 1) / self.tf, 1.2)
            A = 2 * self.b * self.tf
            return 0.9, 0.6 * Fy * A * c, "G6", [("Asayap", A, "mm²"), ("Cv2", c, ""), ("φVn", 0.9 * 0.6e-3 * Fy * A * c, "kN")]
        l, A = self.hw / self.tw, self.d * self.tw
        phi, c = 0.9, 1.0
        if self.jenis == "I" and self.r and l <= 2.24 * math.sqrt(E / Fy):
            phi = 1.0
        else:
            q = 1.10 * math.sqrt(5.34 * E / Fy)
            c = 1.0 if l <= q else q / l
        return phi, 0.6 * Fy * A * c, "G2.1", [("Aw", A, "mm²"), ("h/tw", l, ""), ("Cv1", c, ""), ("φ", phi, ""), ("φVn", phi * 0.6e-3 * Fy * A * c, "kN")]


def desain(p, material, par, gaya, pdelta, putar=False):
    """gaya: [(nama kombinasi, x, N tarik+, V, M)], x sepanjang batang fisik (m)."""
    s, w = Profil(p, material), Lembar()
    L = par["L"]
    Lx = par["Kx"] * (par["Lx"] or L) * 1000            # lentur di bidang gambar
    Ly = par["Ky"] * (par["Ly"] or L) * 1000            # tekuk keluar bidang gambar
    Lb = (par["Lb"] or L)
    if putar:
        Pn, rt = s.tekan(Ly, Lx, Ly)
        EI = E * s.Iy
    else:
        Pn, rt = s.tekan(Lx, Ly, Ly)
        EI = E * s.Ix
    U = par.get("U") or 1.0
    Tn, Tr = 0.9 * s.Fy * s.A, 0.75 * s.Fu * s.A * U
    T = min(Tn, Tr) if s.Fu else Tn
    phiv, Vn, pv, rv = s.geser(putar, L * 1000)
    kel = max(Lx / (s.ry if putar else s.rx), Ly / (s.rx if putar else s.ry))
    w.data = [("Fy", s.Fy, "MPa")] + s.kelas()
    if not s.Fu:
        w.catat("Fu material belum diisi, jadi putus tarik (D2-2) tidak diperiksa.")
    if not pdelta:
        w.catat("P-Delta tidak dijalankan. Momen diperbesar dengan B1 (P-δ), tetapi pengaruh goyangan (P-Δ) belum termasuk.")
    if abs(par["Kx"] - 1) < 1e-9 and not pdelta:
        w.catat("K = 1 dipakai untuk tekuk di bidang gambar. Portal bergoyang memerlukan K lebih besar atau analisis P-Delta.")
    for nama, x, N, V, M in gaya:
        C, Ta = max(0.0, float(-N.min())), max(0.0, float(N.max()))
        Mu, Vu = float(np.abs(M).max()), float(np.abs(V).max())
        if C > 1e-6:
            w.tambah("Tekan", "E3, E4, E7", C, 0.9e-3 * Pn, "kN", nama, rt)
            if kel > 200:
                w.catat(f"KL/r = {kel:.0f}, melebihi 200 yang dianjurkan untuk batang tekan (catatan Pasal E2).")
        if Ta > 1e-6:
            w.tambah("Tarik", "D2", Ta, 1e-3 * T, "kN", nama, [("Leleh 0,9 Fy Ag", Tn / 1e3, "kN"), ("Putus 0,75 Fu Ae", Tr / 1e3, "kN")])
        w.tambah("Geser", pv, Vu, 1e-3 * phiv * Vn, "kN", nama, rv)
        # lentur diperiksa per segmen di antara pengekang lateral
        rasioM, Mc = 0.0, None
        for a, b in segmen(L, Lb):
            Cb = par.get("Cb") or faktor_cb(x, M, a, b)
            Mn, pm, rm = s.lentur_lemah((b - a) * 1000) if putar else s.lentur_kuat((b - a) * 1000, Cb)
            k = (x >= a - 1e-6) & (x <= b + 1e-6)
            Ms = max(float(np.abs(M[k]).max(initial=0)), float(np.abs(np.interp([a, b], x, M)).max()))
            c = 0.9e-6 * Mn
            w.tambah("Lentur", pm, Ms, c, "kN·m", nama, rm)
            if Mc is None or Ms / c > rasioM:
                rasioM, Mc = Ms / c, c
        for P, Pc, tekan in ((C, 0.9e-3 * Pn, True), (Ta, 1e-3 * T, False)):
            if P <= 1e-6 or Mu <= 1e-6:
                continue
            B1 = 1.0
            if tekan and not pdelta:
                Pe = math.pi**2 * EI / Lx**2 / 1e3
                B1 = 1 / (1 - P / Pe) if P < 0.99 * Pe else 99.0
            m, q = B1 * rasioM, P / Pc
            r = q + 8 / 9 * m if q >= 0.2 else q / 2 + m
            w.tambah("Kombinasi aksial dan lentur", "H1-1a" if q >= 0.2 else "H1-1b", r, 1.0, "", nama,
                     [("Pr/Pc", q, ""), ("Mr/Mc", rasioM, ""), ("B1", B1, "")], rasio=r)
    return w.hasil("baja", _s=s)
