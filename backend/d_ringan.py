"""Desain baja canai dingin menurut SNI 7971:2013 (adopsi modifikasi AS/NZS 4600:2005).

Kuat tekan dan lentur memakai Metode Kekuatan Langsung (Pasal 7). Tekuk lokal dihitung dengan
metode strip hingga, tekuk distorsi dengan rumus tertutup, keduanya elastis. Satuan: N, mm, MPa.
"""
import math

import numpy as np

from d_umum import Lembar, TidakDidukung, faktor_cb, segmen
from strip import bagi, faktor_tekuk

E, G, NU = 200000.0, 80000.0, 0.3
_lokal_simpan = {}                      # tekuk lokal hanya bergantung pada ukuran penampang


class KanalC:
    """Kanal C berbibir, dihitung pada garis tengah pelat dengan sudut tajam."""

    def __init__(self, p, m):
        h, b, d, t = (float(p[k]) for k in ("h", "b", "bibir", "t"))
        if d <= t or h <= 2 * d or b <= 2 * t:
            raise TidakDidukung("Ukuran kanal C tidak wajar: periksa tinggi, lebar, bibir, dan tebal.")
        self.t, self.h, self.b, self.d = t, h - t, b - t, d - t / 2       # ukuran garis tengah
        self.hluar, self.bluar, self.dluar = h, b, d
        fy, fu = float(m.get("fy") or 0), float(m.get("fu") or m.get("fy") or 0)
        if fy <= 0:
            raise TidakDidukung("Nilai fy material belum diisi.")
        self.reduksi = None
        if fy >= 550 and t < 0.9:                       # 1.5.1.4: mutu G550 berpelat tipis
            q, maks = (0.90, 495.0) if t >= 0.6 else (0.75, 410.0)
            self.reduksi = (fy, min(q * fy, maks))
            fy, fu = min(q * fy, maks), min(q * fu, maks)
        self.fy, self.fu = fy, fu
        H, B, D = self.h, self.b, self.d
        self.titik = [(B, H / 2 - D), (B, H / 2), (0, H / 2), (0, -H / 2), (B, -H / 2), (B, -H / 2 + D)]
        self._sifat()

    def _sifat(self):
        p, t = np.array(self.titik, float), self.t
        l = np.hypot(*np.diff(p, axis=0).T)

        def I(f, g):                                    # integral hasil kali dua fungsi linear per ruas
            return float((l * t / 6 * (2 * f[:-1] * g[:-1] + f[:-1] * g[1:] + f[1:] * g[:-1] + 2 * f[1:] * g[1:])).sum())
        satu = np.ones(len(p))
        self.A = float(l.sum() * t)
        self.xc = I(p[:, 0], satu) / self.A
        x, y = p[:, 0] - self.xc, p[:, 1]
        self.Ix, self.Iy = I(y, y), I(x, x)
        om = np.concatenate([[0], np.cumsum(x[:-1] * y[1:] - x[1:] * y[:-1])])
        om -= I(om, satu) / self.A
        a, b = I(om, y) / self.Ix, I(om, x) / self.Iy
        os = om - a * y - b * x
        self.Cw, self.J = I(os, os), float(l.sum() * t**3 / 3)
        self.xo = -abs(a)                               # pusat geser di sisi punggung badan
        self.rx, self.ry = math.sqrt(self.Ix / self.A), math.sqrt(self.Iy / self.A)
        self.ro2 = self.rx**2 + self.ry**2 + self.xo**2
        self.Sx = self.Ix / (self.hluar / 2)
        self.Ny, self.My = self.A * self.fy, self.Sx * self.fy

    # -------------------------------------------------------- tekuk elastis
    def lokal(self, lentur):
        """Tegangan tekuk lokal: minimum kurva strip hingga pada setengah gelombang pendek."""
        kunci = (self.h, self.b, self.d, self.t, lentur)
        if kunci not in _lokal_simpan:
            _lokal_simpan[kunci] = self._lokal_hitung(lentur)
        return _lokal_simpan[kunci]

    def _lokal_hitung(self, lentur):
        p = bagi(self.titik, 5)
        s = p[:, 1] / (self.h / 2) if lentur else np.ones(len(p))
        g = max(self.h, self.b) * np.geomspace(0.2, 1.25, 14)
        f = [faktor_tekuk(p, self.t, s, a, E, NU) for a in g]
        i = int(np.argmin(f))
        for a in np.linspace(g[max(i - 1, 0)], g[min(i + 1, len(g) - 1)], 7):
            f.append(faktor_tekuk(p, self.t, s, a, E, NU))
        return float(min(f))

    def distorsi(self, lentur, Lm=None):
        """Tegangan tekuk distorsi elastis dari kekakuan putar sambungan sayap dan badan."""
        t, b, d, ho = self.t, self.b, self.d, self.h
        s = b + d
        Af, Jf = s * t, s * t**3 / 3
        Ixf = t * (t**2 * b**2 + 4 * b * d**3 + t**2 * b * d + d**4) / (12 * s)
        Iyf = t * (b**4 + 4 * d * b**3) / (12 * s)
        Ixy = t * b**2 * d**2 / (4 * s)
        xof, hxf, yof = b**2 / (2 * s), -(b**2 + 2 * d * b) / (2 * s), -d**2 / (2 * s)
        q = xof - hxf
        X = Ixf * q**2 - Ixy**2 / Iyf * q**2
        c = 12 * (1 - NU**2) / t**3
        if lentur:
            Lcr = (math.pi**4 * ho * c / 3 * X + math.pi**4 * ho**4 / 720) ** 0.25
        else:
            Lcr = (math.pi**4 * ho * c / 2 * X) ** 0.25
        L = min(Lcr, Lm) if Lm else Lcr
        k = math.pi / L
        kfe = k**4 * E * X + k**2 * G * Jf
        kfg = k**2 * (Af * (q**2 * (Ixy / Iyf)**2 - 2 * yof * q * (Ixy / Iyf) + hxf**2 + yof**2) + Ixf + Iyf)
        if lentur:
            kwe = E / c * (3 / ho + k**2 * 19 * ho / 60 + k**4 * ho**3 / 240)
            r, z = L / ho, 2.0                          # z = (f1 - f2)/f1 = 2 untuk lentur murni
            kwg = ho * t * math.pi**2 / 13440 * (((45360 * (1 - z) + 62160) * r**2 + 448 * math.pi**2 + (53 + 3 * (1 - z)) * math.pi**4 / r**2)
                                                / (math.pi**4 + 28 * math.pi**2 * r**2 + 420 * r**4))
        else:
            kwe, kwg = 2 * E / c / ho, k**2 * t * ho**3 / 60
        return (kfe + kwe) / (kfg + kwg), Lcr

    # -------------------------------------------------------- kuat nominal, Pasal 7
    def tekan(self, Lx, Ly, Lz):
        fox, foy = math.pi**2 * E / (Lx / self.rx)**2, math.pi**2 * E / (Ly / self.ry)**2
        foz = (G * self.J + math.pi**2 * E * self.Cw / Lz**2) / (self.A * self.ro2)
        be = 1 - self.xo**2 / self.ro2
        fxz = ((fox + foz) - math.sqrt((fox + foz)**2 - 4 * be * fox * foz)) / (2 * be)
        foc = min(foy, fxz)
        Ny = self.Ny
        lc2 = self.fy / foc
        Nce = 0.658**lc2 * Ny if lc2 <= 2.25 else 0.877 / lc2 * Ny
        fol, (fod, _) = self.lokal(False), self.distorsi(False)
        Ncl = _lokal(Nce, fol * self.A)
        Nd = fod * self.A
        Ncd = Ny if math.sqrt(Ny / Nd) <= 0.561 else (1 - 0.25 * (Nd / Ny)**0.6) * (Nd / Ny)**0.6 * Ny
        Ns = min(_lokal(Ny, fol * self.A), Ncd)         # kuat penampang (tanpa tekuk global)
        Nc = min(Nce, Ncl, Ncd)
        ragam = "tekuk lentur sumbu y" if foy < fxz else "tekuk torsi-lentur"
        return Nc, Ns, [("fo global", foc, "MPa", ragam), ("fo lokal", fol, "MPa"), ("fo distorsi", fod, "MPa"),
                        ("Nc global", Nce / 1e3, "kN"), ("Nc lokal", Ncl / 1e3, "kN"), ("Nc distorsi", Ncd / 1e3, "kN"), ("φNc", 0.85e-3 * Nc, "kN")]

    def lentur(self, Lb, Cb):
        My = self.My
        foy = math.pi**2 * E / (Lb / self.ry)**2
        foz = (G * self.J + math.pi**2 * E * self.Cw / Lb**2) / (self.A * self.ro2)
        Mo = Cb * self.A * math.sqrt(self.ro2) * math.sqrt(foy * foz)
        Mbe = Mo if Mo <= 0.56 * My else 10 / 9 * My * (1 - 10 * My / 36 / Mo) if Mo <= 2.78 * My else My
        fol, (fod, _) = self.lokal(True), self.distorsi(True)
        Mbl = _lokal(Mbe, fol * self.Sx)
        Md = fod * self.Sx
        Mbd = My if math.sqrt(My / Md) <= 0.673 else (1 - 0.22 * math.sqrt(Md / My)) * math.sqrt(Md / My) * My
        Ms = min(_lokal(My, fol * self.Sx), Mbd)
        Mb = min(Mbe, Mbl, Mbd)
        return Mb, Ms, [("Lb", Lb / 1e3, "m"), ("Cb", Cb, ""), ("fo lokal", fol, "MPa"), ("fo distorsi", fod, "MPa"), ("My", My / 1e6, "kN·m"),
                        ("Mb global", Mbe / 1e6, "kN·m"), ("Mb lokal", Mbl / 1e6, "kN·m"), ("Mb distorsi", Mbd / 1e6, "kN·m"), ("φMb", 0.9e-6 * Mb, "kN·m")]

    def geser(self):
        d1, t, kv = self.hluar - 2 * self.t, self.t, 5.34
        l, q = d1 / t, math.sqrt(E * kv / self.fy)
        if l <= q:
            V = 0.64 * self.fy * d1 * t
        elif l <= 1.415 * q:
            V = 0.64 * t * t * math.sqrt(E * kv * self.fy)
        else:
            V = 0.905 * E * kv * t**3 / d1
        return V, [("d1/tw", l, ""), ("φVv", 0.9e-3 * V, "kN")]


def _lokal(Mbe, Mol):
    if math.sqrt(Mbe / Mol) <= 0.776:
        return Mbe
    q = (Mol / Mbe)**0.4
    return (1 - 0.15 * q) * q * Mbe


_simpan = {}


def desain(p, material, par, gaya, pdelta, putar=False):
    if p["jenis"] != "C":
        raise TidakDidukung("Desain baja ringan baru mendukung kanal C berbibir.")
    if putar and any(np.abs(M).max() > 1e-6 for *_, M in gaya):
        raise TidakDidukung("Kanal C yang dilentur pada sumbu lemah belum didukung.")
    m, w = material[p["material"]], Lembar()
    s = KanalC(p, m)
    L = par["L"]
    Lx, Ly, Lb = par["Kx"] * (par["Lx"] or L) * 1000, par["Ky"] * (par["Ly"] or L) * 1000, par["Lb"] or L
    if putar:
        Lx, Ly = Ly, Lx
    Nc, Ns, rn = s.tekan(Lx, Ly, Ly)
    Vv, rv = s.geser()
    U = par.get("U") or 1.0
    Nt = min(s.A * s.fy, 0.85 * U * s.A * s.fu)
    w.data = [("fy pakai", s.fy, "MPa", f"diturunkan dari {s.reduksi[0]:.0f} MPa, 1.5.1.4" if s.reduksi else ""),
              ("h/t", s.hluar / s.t, ""), ("b/t", s.bluar / s.t, ""), ("bibir/t", s.dluar / s.t, "")]
    if not (s.hluar / s.t < 472 and s.bluar / s.t < 159 and 4 < s.dluar / s.t < 33 and 0.7 < s.hluar / s.bluar < 5 and 0.05 < s.dluar / s.bluar < 0.41):
        w.catat("Proporsi penampang di luar batas prakualifikasi Metode Kekuatan Langsung, jadi φ seharusnya diambil lebih kecil.")
    w.catat("Tumpu badan (web crippling), sambungan sekrup, dan lubang belum diperiksa.")
    if not pdelta:
        w.catat("P-Delta tidak dijalankan. Pembesaran momen hanya memakai αn (P-δ).")
    kel = max(Lx / s.rx, Ly / s.ry)
    for nama, x, N, V, M in gaya:
        C, Ta = max(0.0, float(-N.min())), max(0.0, float(N.max()))
        if C > 1e-6:
            w.tambah("Tekan", "7.2.1", C, 0.85e-3 * Nc, "kN", nama, rn)
            w.tambah("Kelangsingan tekan", "3.4.1", kel, 200, "", nama, [("le/r", kel, "")])
        if Ta > 1e-6:
            w.tambah("Tarik", "3.2", Ta, 0.9e-3 * Nt, "kN", nama, [("Ag fy", s.A * s.fy / 1e3, "kN"), ("0,85 kt An fu", 0.85e-3 * U * s.A * s.fu, "kN")])
        Vu, Mu = float(np.abs(V).max()), float(np.abs(M).max())
        w.tambah("Geser", "3.3.4", Vu, 0.9e-3 * Vv, "kN", nama, rv)
        if Mu <= 1e-6:
            continue
        rm = rs = 0.0
        for a, b in segmen(L, Lb):
            Cb = par.get("Cb") or faktor_cb(x, M, a, b)
            kunci = (p["h"], p["b"], p["bibir"], p["t"], s.fy, round(b - a, 5), round(Cb, 4))
            if kunci not in _simpan:
                _simpan[kunci] = s.lentur((b - a) * 1000, Cb)
            Mb, Ms, rr = _simpan[kunci]
            k = (x >= a - 1e-6) & (x <= b + 1e-6)
            Mi = max(float(np.abs(M[k]).max(initial=0)), float(np.abs(np.interp([a, b], x, M)).max()))
            w.tambah("Lentur", "7.2.2", Mi, 0.9e-6 * Mb, "kN·m", nama, rr)
            rm, rs = max(rm, Mi / (0.9e-6 * Mb)), max(rs, Mi / (0.9e-6 * Ms))
        mv = float(np.max((np.abs(M) / (0.9e-6 * Ms))**2 + (np.abs(V) / (0.9e-3 * Vv))**2))
        w.tambah("Kombinasi lentur dan geser", "3.3.5", mv, 1.0, "", nama, [("M/φMs", rs, ""), ("V/φVv", Vu / (0.9e-3 * Vv), "")], rasio=mv)
        if C > 1e-6:
            Ne = math.pi**2 * E * s.Ix / Lx**2 / 1e3
            q = C / (0.85e-3 * Nc)
            al = 1.0 if pdelta else max(1e-2, 1 - C / Ne)
            r = max(q + rm / al if q > 0.15 else q + rm, C / (0.85e-3 * Ns) + rm)
            w.tambah("Kombinasi tekan dan lentur", "3.5.1", r, 1.0, "", nama, [("N/φNc", q, ""), ("M/φMb", rm, ""), ("αn", al, "")], rasio=r)
        if Ta > 1e-6:
            r = Ta / (0.9e-3 * Nt) + rm
            w.tambah("Kombinasi tarik dan lentur", "3.5.2", r, 1.0, "", nama, [("N/φNt", Ta / (0.9e-3 * Nt), ""), ("M/φMb", rm, "")], rasio=r)
    return w.hasil("ringan")
