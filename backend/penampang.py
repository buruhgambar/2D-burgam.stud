"""Sifat penampang, momen-kelengkungan, dan diagram interaksi P-M.

Satuan masukan: mm dan MPa. Regangan dan tegangan positif = tarik.
Momen positif = serat bawah tertarik. Gaya aksial N pada masukan/keluaran fungsi
analisis penampang: positif = TEKAN, dalam kN; momen dalam kN.m.

Semua bentuk diubah menjadi poligon, lalu diiris mendatar menjadi lapis serat. Bila
bentuk bertumpuk, bentuk yang digambar belakangan menutup yang di bawahnya. Itulah
sebabnya jacketing (kolom lama di atas jaket) dan cross H-Beam tidak dihitung dobel.
"""
import math

import numpy as np

EPS_CU = 0.003          # regangan tekan batas beton, SNI 2847


class Galat(Exception):
    """Kesalahan data yang pesannya ditampilkan ke pengguna."""


# ---------------------------------------------------------------- bentuk -> poligon
def _putar(cincin, sudut, x, y):
    t = math.radians(sudut or 0)
    c, s = math.cos(t), math.sin(t)
    return [np.array([[x + c * p - s * q, y + s * p + c * q] for p, q in r]) for r in cincin]


def _kotak(b, h):
    return [(-b / 2, -h / 2), (b / 2, -h / 2), (b / 2, h / 2), (-b / 2, h / 2)]


def _lingkaran(d, n=96):
    # jari-jari disesuaikan supaya luas poligon sama dengan luas lingkaran
    r = d / 2 * math.sqrt(2 * math.pi / n / math.sin(2 * math.pi / n))
    return [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n)) for i in range(n)]


def _profil_i(h, b, tw, tf, r=0, n=8):
    r = r or 0
    kuadran = [(b / 2, h / 2), (b / 2, h / 2 - tf)]
    if r > 0:
        cx, cy = tw / 2 + r, h / 2 - tf - r
        for i in range(n + 1):
            a = math.pi / 2 + i * math.pi / 2 / n
            kuadran.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    else:
        kuadran.append((tw / 2, h / 2 - tf))
    kanan = kuadran + [(x, -y) for x, y in reversed(kuadran)]
    return kanan + [(-x, y) for x, y in reversed(kanan)]


def poligon(b):
    """Cincin-cincin poligon satu bentuk (cincin kedua = lubang)."""
    j = b["jenis"]
    try:
        if j == "persegi":
            c = [_kotak(b["b"], b["h"])]
        elif j == "lingkaran":
            c = [_lingkaran(b["d"])]
        elif j == "pipa":
            if b["d"] <= 2 * b["t"]:
                raise Galat("Tebal pipa terlalu besar terhadap diameternya.")
            c = [_lingkaran(b["d"]), _lingkaran(b["d"] - 2 * b["t"])]
        elif j == "kotak":
            if min(b["b"], b["h"]) <= 2 * b["t"]:
                raise Galat("Tebal profil kotak terlalu besar terhadap ukurannya.")
            c = [_kotak(b["b"], b["h"]), _kotak(b["b"] - 2 * b["t"], b["h"] - 2 * b["t"])]
        elif j == "I":
            h, bf, tw, tf, r = b["h"], b["b"], b["tw"], b["tf"], b.get("r") or 0
            if h <= 2 * (tf + r) or bf < tw + 2 * r:
                raise Galat(f"Dimensi H {h:g}x{bf:g}x{tw:g}x{tf:g} tidak membentuk profil I.")
            c = [_profil_i(h, bf, tw, tf, r)]
        elif j == "C":                       # kanal berbibir, punggung badan di kiri
            h, bf, d, t = b["h"], b["b"], b["bibir"], b["t"]
            if h <= 2 * d or d <= t or bf <= 2 * t:
                raise Galat(f"Dimensi kanal C {h:g}x{bf:g}x{d:g}x{t:g} tidak wajar.")
            x, y = bf / 2, h / 2
            atas = [(x, y - d), (x, y), (-x, y)]
            dalam = [(-x + t, y - t), (x - t, y - t), (x - t, y - d)]
            c = [atas + [(p, -q) for p, q in reversed(atas)] + [(p, -q) for p, q in reversed(dalam)] + dalam]
        elif j == "U":
            h, bf, tw, tf = b["h"], b["b"], b["tw"], b["tf"]
            if h <= 2 * tf or bf <= tw:
                raise Galat(f"Dimensi kanal U {h:g}x{bf:g}x{tw:g}x{tf:g} tidak wajar.")
            x, y = bf / 2, h / 2
            c = [[(x, y), (-x, y), (-x, -y), (x, -y), (x, -y + tf), (-x + tw, -y + tf), (-x + tw, y - tf), (x, y - tf)]]
        elif j == "poligon":
            if len(b["titik"]) < 3:
                raise Galat("Poligon memerlukan minimal tiga titik.")
            c = [[tuple(p) for p in b["titik"]]]
        else:
            raise Galat(f"Jenis bentuk '{j}' tidak dikenal.")
        for k in ("b", "h", "d", "t", "tw", "tf", "bibir"):
            if k in b and not b[k] > 0:
                raise Galat("Ukuran bentuk penampang harus lebih besar dari nol.")
    except (KeyError, TypeError):
        raise Galat(f"Ukuran bentuk '{j}' belum lengkap.") from None
    return _putar(c, b.get("sudut"), b.get("x") or 0, b.get("y") or 0)


def _selang(cincin, y):
    """Selang x yang berada di dalam poligon pada ketinggian y."""
    xs = []
    for r in cincin:
        p, q = r, np.roll(r, -1, axis=0)
        k = (p[:, 1] <= y) != (q[:, 1] <= y)
        if k.any():
            a, b = p[k], q[k]
            xs.extend(a[:, 0] + (y - a[:, 1]) / (b[:, 1] - a[:, 1]) * (b[:, 0] - a[:, 0]))
    xs.sort()
    return list(zip(xs[::2], xs[1::2]))


def _kurang(selang, tutup):
    """selang dikurangi gabungan selang penutup."""
    for c, d in tutup:
        baru = []
        for a, b in selang:
            if d <= a or c >= b:
                baru.append((a, b))
            else:
                if c > a:
                    baru.append((a, c))
                if d < b:
                    baru.append((d, b))
        selang = baru
    return selang


def ke_bentuk(p):
    """Semua jenis penampang dijadikan daftar bentuk."""
    if p["jenis"] == "desain":
        if not p.get("bentuk"):
            raise Galat(f"Penampang {p.get('nama', '')} belum mempunyai bentuk.")
        return p["bentuk"]
    return [{**p, "x": 0, "y": 0, "sudut": 0}]


class Penampang:
    def __init__(self, p, material, putar=False):
        """material: kamus id -> data material. putar=True berarti lentur sumbu lemah."""
        self.p, self.mat, self.putar = p, material, putar
        self.nama = p.get("nama", "penampang")
        self.umum = p["jenis"] == "umum"
        self.fI = float(p.get("faktorI") or 1)
        if self.umum:
            self._umum()
            return
        self.bentuk = [b for b in ke_bentuk(p) if b["jenis"] != "tulangan"]
        self.batang = [b for b in ke_bentuk(p) if b["jenis"] == "tulangan"]
        if not self.bentuk:
            raise Galat(f"Penampang {self.nama} hanya berisi tulangan.")
        for b in self.bentuk + self.batang:
            if b.get("material") not in material:
                raise Galat(f"Ada bentuk pada penampang {self.nama} yang materialnya belum dipilih.")
        self._iris()
        self._sifat()

    def _umum(self):
        p = self.p
        m = self.mat.get(p.get("material"))
        if not m:
            raise Galat(f"Material penampang {self.nama} belum dipilih.")
        if not (p.get("A", 0) > 0 and p.get("I", 0) > 0):
            raise Galat(f"A dan I penampang {self.nama} harus lebih besar dari nol.")
        self.A, self.I, self.Eref = p["A"], p["I"], m["E"]
        self.Iy = p.get("Iy") or p["I"]
        if self.putar:
            self.I = self.Iy
        self.EA, self.EI = m["E"] * self.A * 1e-3, m["E"] * self.I * self.fI * 1e-9
        self.berat = self.A * 1e-6 * m["gamma"]
        self.h = p.get("h") or 0
        self.yc, self.alfa = 0.0, m.get("alfa", 1.2e-5)
        self.adaBeton = False
        self.Z = p.get("Z") or 0
        self.Mp = self.Z * (m.get("fy") or 0) * 1e-6
        self.As = 0

    # ------------------------------------------------------------ lapis serat
    def _iris(self):
        cincin = [poligon(b) for b in self.bentuk]
        bars = []
        for b in self.batang:
            if not b.get("d", 0) > 0:
                raise Galat("Diameter tulangan harus lebih besar dari nol.")
            x, y = b.get("x") or 0, b.get("y") or 0
            bars.append([x, y, math.pi * b["d"] ** 2 / 4, b["material"], b.get("tahap", 1)])
        if self.putar:                       # sumbu x penampang menjadi arah tinggi
            cincin = [[r[:, ::-1].copy() for r in c] for c in cincin]
            bars = [[y, x, *s] for x, y, *s in bars]
        semua_y = np.concatenate([r[:, 1] for c in cincin for r in c])
        y0, y1 = semua_y.min(), semua_y.max()
        self.h, self.ybawah, self.yatas = y1 - y0, y0, y1
        batas = np.unique(np.round(semua_y, 6))
        tebal = self.h / 160
        tepi = [batas[0]]
        for a, b in zip(batas[:-1], batas[1:]):
            n = max(1, math.ceil((b - a) / tebal))
            tepi += list(a + (b - a) * np.arange(1, n + 1) / n)
        lapis = []                           # y, tebal, A, material, tahap
        for a, b in zip(tepi[:-1], tepi[1:]):
            y, tutup, isi = (a + b) / 2, [], {}
            for bt, c in zip(reversed(self.bentuk), reversed(cincin)):
                s = _selang(c, y)
                L = sum(q - p for p, q in _kurang(s, tutup))
                if L > 1e-9 and bt["material"] != "lubang":
                    k = (bt["material"], bt.get("tahap", 1))
                    isi[k] = isi.get(k, 0) + L
                tutup += s
            for (m, t), L in isi.items():
                lapis.append([y, b - a, L * (b - a), m, t])
        self.kotor = [tuple(s) for s in lapis]           # tanpa tulangan
        # bahan di posisi tulangan dikurangi seluas tulangannya
        for x, y, A, _, _ in bars:
            pemilik = None
            for bt, c in zip(reversed(self.bentuk), reversed(cincin)):
                if any(a <= x <= b for a, b in _selang(c, y)):
                    pemilik = (bt["material"], bt.get("tahap", 1))
                    break
            if pemilik is None or pemilik[0] == "lubang":
                raise Galat(f"Ada tulangan pada penampang {self.nama} yang berada di luar beton.")
            sisa = A
            for s in sorted((s for s in lapis if (s[3], s[4]) == pemilik), key=lambda s: abs(s[0] - y)):
                ambil = min(sisa, 0.9 * s[2])
                s[2] -= ambil
                sisa -= ambil
                if sisa <= 1e-9:
                    break
        self.lapis = [tuple(s) for s in lapis if s[2] > 1e-9] + \
                     [(y, 0.0, A, m, t) for _, y, A, m, t in bars]
        self.As = sum(b[2] for b in bars)
        self.y = np.array([s[0] for s in self.lapis])
        self.dy = np.array([s[1] for s in self.lapis])
        self.a = np.array([s[2] for s in self.lapis])
        self.tahap = np.array([s[4] for s in self.lapis])
        self.kel = {}                        # material -> indeks serat
        for i, s in enumerate(self.lapis):
            self.kel.setdefault(s[3], []).append(i)
        self.kel = {k: np.array(v) for k, v in self.kel.items()}
        self.adaBeton = any(self.mat[k]["jenis"] == "beton" for k in self.kel)

    def _sifat(self):
        """Sifat elastis memakai penampang utuh; tulangan diabaikan seperti Ig pada SNI."""
        y = np.array([s[0] for s in self.kotor])
        t = np.array([s[1] for s in self.kotor])
        A = np.array([s[2] for s in self.kotor])
        E = np.array([self.mat[s[3]]["E"] for s in self.kotor], float)
        g = np.array([self.mat[s[3]]["gamma"] for s in self.kotor], float)
        al = np.array([self.mat[s[3]].get("alfa", 1.2e-5) for s in self.kotor], float)
        self.Eref = self.mat[self.kotor[int(np.argmax(A))][3]]["E"]
        self.EA = float((E * A).sum()) * 1e-3                      # kN
        self.yc = float((E * A * y).sum() / (E * A).sum())
        EI = float((E * (A * (y - self.yc) ** 2 + A * t ** 2 / 12)).sum())     # N.mm2
        self.EI = EI * 1e-9 * self.fI                              # kN.m2
        self.A, self.I = float(A.sum()), EI / self.Eref
        self.berat = float((g * A).sum()) * 1e-6                   # kN/m
        self.alfa = float((E * A * al).sum() / (E * A).sum())
        self.Satas = self.I / (self.yatas - self.yc)
        self.Sbawah = self.I / (self.yc - self.ybawah)
        self.Z = self.Mp = 0.0
        if not self.adaBeton:
            fy = np.zeros(len(self.a))
            for k, i in self.kel.items():
                fy[i] = self.mat[k].get("fy") or 0
            self.fyl = fy
            if fy.min() > 0:
                self.Mp = self._plastis(0.0)
                self.Z = self.Mp * 1e6 / fy.max()

    # ------------------------------------------------------------ baja: plastis penuh
    def _plastis(self, N, tanda=1):
        """Momen plastis baja pada gaya tekan N (kN), dari letak garis netral plastis."""
        F = self.fyl * self.a * 1e-3
        Np = F.sum()
        if abs(N) >= Np:
            return 0.0
        i = np.argsort(self.y * tanda)       # dari sisi tarik ke sisi tekan
        y, t, f = self.y[i] * tanda, self.dy[i], F[i]
        target = (Np - N) / 2                # gaya bagian tarik
        kum = np.cumsum(f)
        k = int(np.searchsorted(kum, target))
        k = min(k, len(f) - 1)
        s = (target - (kum[k] - f[k])) / f[k]        # bagian lapis k yang tertarik
        tanda_f = np.where(np.arange(len(f)) < k, 1.0, -1.0)
        yc = self.yc * tanda
        M = -(tanda_f * f * (y - yc))
        yk0 = y[k] - t[k] / 2
        M[k] = -(f[k] * s * (yk0 + s * t[k] / 2 - yc) - f[k] * (1 - s) * (yk0 + (1 + s) * t[k] / 2 - yc))
        return float(M.sum()) * 1e-3

    # ------------------------------------------------------------ hukum bahan
    def _tegangan(self, k, e):
        m = self.mat[k]
        if m["jenis"] == "beton":
            fc, e0, fcu, ecu = beton(m)
            x = -e
            s = np.where(x <= e0, fc * (2 * x / e0 - (x / e0) ** 2),
                         np.where(x <= ecu, fc + (fcu - fc) * (x - e0) / (ecu - e0), fcu))
            return np.where(x <= 0, 0.0, -s)
        E, fy = m["E"], m.get("fy") or 1e9
        b = m.get("b") or 0
        ey = fy / E
        return np.sign(e) * np.where(np.abs(e) <= ey, E * np.abs(e), fy + b * E * (np.abs(e) - ey))

    def _gaya(self, e0, kap, geser):
        """Resultan gaya (N tarik, kN) dan momen (kN.m) pada titik acuan yc."""
        e = e0 - kap * (self.y - self.yc) - geser
        s = np.zeros(len(e))
        for k, i in self.kel.items():
            s[i] = self._tegangan(k, e[i])
        f = s * self.a * 1e-3
        return float(f.sum()), float(-(f * (self.y - self.yc)).sum()) * 1e-3, e

    def _cari_e0(self, N, kap, geser, awal):
        """Regangan di yc supaya gaya aksial = -N (N tekan positif)."""
        g = lambda e: self._gaya(e, kap, geser)[0] + N
        d = 1e-5
        a = b = awal
        ga = gb = g(awal)
        if ga == 0:
            return awal
        while ga * gb > 0:
            if d > 0.2:
                return None
            a2, b2 = awal - d, awal + d
            g1, g2 = g(a2), g(b2)
            if g1 * gb <= 0 and g1 * g(awal) <= 0:
                a, ga, b, gb = a2, g1, awal, g(awal)
                break
            if g2 * g(awal) <= 0:
                a, ga, b, gb = awal, g(awal), b2, g2
                break
            d *= 1.6
        for _ in range(60):
            c = (a + b) / 2
            gc = g(c)
            if ga * gc <= 0:
                b = c
            else:
                a, ga = c, gc
            if b - a < 1e-13:
                break
        return (a + b) / 2

    def _geser(self, P0):
        """Regangan bawaan tahap 2 (jaket) akibat beban P0 yang sudah dipikul tahap 1."""
        g = np.zeros(len(self.a))
        if not P0 or not (self.tahap == 2).any():
            return g
        satu = self.tahap == 1
        if not satu.any():
            raise Galat("Beban awal kolom lama memerlukan bentuk dengan tahap 1.")

        def N1(e):
            s = np.zeros(len(self.a))
            for k, i in self.kel.items():
                s[i] = self._tegangan(k, np.full(len(i), e))
            return -(s * self.a)[satu].sum() * 1e-3
        a, b = 0.0, -0.002
        if N1(b) < P0:
            raise Galat("Beban awal kolom lama melebihi kekuatan tekan kolom lama.")
        for _ in range(60):
            c = (a + b) / 2
            a, b = (c, b) if N1(c) < P0 else (a, c)
        g[~satu] = a
        return g

    def momen_kelengkungan(self, N=0.0, tanda=1, P0=0.0, n=120, kmaks=None):
        """Kurva momen-kelengkungan pada gaya tekan N (kN). kelengkungan dalam 1/m."""
        if self.umum:
            raise Galat("Penampang umum tidak mempunyai serat, jadi kurvanya tidak tersedia.")
        geser = self._geser(P0)
        if self.adaBeton:
            kmaks = kmaks or 0.045 / self.h
        else:
            fy = max(self.mat[k].get("fy") or 0 for k in self.kel)
            kmaks = kmaks or 12 * fy / self.Eref / (self.h / 2)
        K = kmaks * (np.arange(n + 1) / n) ** 1.6
        kap, mom, reg = [], [], []
        e0, puncak = 0.0, 0.0
        for k in K:
            baru = self._cari_e0(N, tanda * k, geser, e0)
            if baru is None:
                break
            e0 = baru
            _, M, e = self._gaya(e0, tanda * k, geser)
            M *= tanda
            kap.append(float(k * 1000))
            mom.append(M)
            reg.append([float(e.min()), float(e.max())])
            puncak = max(puncak, M)
            if self.adaBeton and M < 0.8 * puncak and len(mom) > 10:
                break
        if len(mom) < 3:
            raise Galat("Gaya aksial melebihi kekuatan penampang.")
        leleh = None
        for i in range(1, len(kap)):
            if self._lelehkah(kap[i] / 1000, tanda, N, geser):
                leleh = i
                break
        return {"kap": kap, "M": mom, "reg": reg, "Mu": puncak, "N": N, "leleh": leleh,
                "daktilitas": kap[-1] / kap[leleh] if leleh and self.adaBeton else None}

    def _lelehkah(self, k, tanda, N, geser):
        acu = self._cari_e0(N, tanda * k, geser, 0.0)
        if acu is None:
            return False
        for m, i in self.kel.items():
            d = self.mat[m]
            if d["jenis"] != "beton" and d.get("fy"):
                e = acu - tanda * k * (self.y[i] - self.yc) - geser[i]
                if np.abs(e).max() >= d["fy"] / d["E"]:
                    return True
        return False

    # ------------------------------------------------------------ interaksi P-M
    def interaksi(self, n=60):
        """Diagram P-M nominal dan rencana. Titik: [P, M, phiP, phiM]; tekan positif."""
        if self.umum:
            raise Galat("Penampang umum tidak mempunyai serat, jadi diagramnya tidak tersedia.")
        return {"positif": self._sisi(1, n), "negatif": self._sisi(-1, n), "beton": self.adaBeton}

    def _sisi(self, tanda, n):
        if not self.adaBeton:
            if not self.Mp:
                raise Galat("Nilai fy material belum diisi.")
            Np = float((self.fyl * self.a).sum()) * 1e-3
            hasil = []
            for P in np.linspace(Np, -Np, 2 * n + 1):
                M = self._plastis(P, tanda)
                hasil.append([float(P), M, 0.9 * float(P), 0.9 * M])
            return hasil
        # beton: kompatibilitas regangan dengan blok tegangan ekuivalen SNI 2847
        y = self.y * tanda
        yc = self.yc * tanda
        beton_i = np.concatenate([i for k, i in self.kel.items() if self.mat[k]["jenis"] == "beton"])
        atas = (y[beton_i] + self.dy[beton_i] / 2).max()
        baja = [(k, i) for k, i in self.kel.items() if self.mat[k]["jenis"] != "beton"]
        yt = min((y[i].min() for _, i in baja), default=y.min())
        eyt = min((self.mat[k]["fy"] / self.mat[k]["E"] for k, _ in baja), default=0.002)
        P0 = sum(0.85 * self.mat[k]["fc"] * self.a[i].sum() if self.mat[k]["jenis"] == "beton"
                 else self.mat[k]["fy"] * self.a[i].sum() for k, i in self.kel.items()) * 1e-3
        T0 = -sum(self.mat[k]["fy"] * self.a[i].sum() for k, i in baja) * 1e-3

        def titik(c):
            P = M = 0.0
            for k, i in self.kel.items():
                m = self.mat[k]
                if m["jenis"] == "beton":
                    b1 = min(0.85, max(0.65, 0.85 - 0.05 * (m["fc"] - 28) / 7))
                    dasar = atas - b1 * c
                    t = np.maximum(self.dy[i], 1e-9)
                    bagian = np.clip((y[i] + t / 2 - dasar) / t, 0, 1)
                    f = 0.85 * m["fc"] * self.a[i] * bagian
                    lengan = y[i] + t / 2 * (1 - bagian) - yc
                else:
                    e = EPS_CU * (1 - (atas - y[i]) / c)          # tekan positif
                    f = np.clip(e * m["E"], -m["fy"], m["fy"]) * self.a[i]
                    lengan = y[i] - yc
                P += f.sum()
                M += (f * lengan).sum()
            et = EPS_CU * ((atas - yt) / c - 1)
            phi = min(0.9, max(0.65, 0.65 + 0.25 * (et - eyt) / 0.003))
            return P * 1e-3, M * 1e-6, phi
        # eksentrisitas pusat plastis terhadap yc pada tekan murni
        cs = self.h * np.concatenate([np.geomspace(8, 1.0, n // 3), np.linspace(0.98, 0.02, n)])
        hasil = [[P0, self._M0(tanda), 0.65 * P0, 0.65 * self._M0(tanda), 1e6]]      # kolom terakhir: garis netral c (mm)
        for c in cs:
            P, M, phi = titik(c)
            hasil.append([P, M, phi * P, phi * M, c])
        MT = -sum((self.mat[k]["fy"] * self.a[i] * (y[i] - yc)).sum() for k, i in baja) * 1e-6
        hasil.append([T0, float(MT), 0.9 * T0, 0.9 * float(MT), 0.0])
        batas = 0.65 * 0.8 * P0                                   # sengkang persegi
        for h in hasil:
            h[2] = min(h[2], batas)
        return [[float(v) for v in h] for h in hasil]

    def _M0(self, tanda):
        M = 0.0
        for k, i in self.kel.items():
            m = self.mat[k]
            f = 0.85 * m["fc"] if m["jenis"] == "beton" else m["fy"]
            M += (f * self.a[i] * (self.y[i] - self.yc) * tanda).sum()
        return float(M) * 1e-6

    def kuat_momen(self, N=0.0, tanda=1):
        """Momen batas untuk sendi plastis pada gaya tekan N."""
        if self.umum:
            return self.Mp
        if not self.adaBeton:
            return self._plastis(N, tanda)
        return self.momen_kelengkungan(N, tanda)["Mu"]

    def irisan_tegangan(self, n=8):
        """A, I, letak tepi, dan faktor geser Q/(I b) di tengah n irisan sama tinggi (mm).

        Penampang dengan beberapa material dipakai dalam bentuk transformasi ke material acuannya."""
        if self.umum:
            h = self.h or math.sqrt(12 * self.I / self.A)
            b, y = self.A / h, (np.arange(n) + 0.5) / n * h - h / 2
            return {"A": self.A, "I": self.I, "bawah": -h / 2, "atas": h / 2, "geser": (((h / 2)**2 - y**2) / 2 * b / (self.I * b)).tolist()}
        y, t, A = (np.array([s[k] for s in self.kotor], float) for k in range(3))
        A = A * np.array([self.mat[s[3]]["E"] for s in self.kotor], float) / self.Eref
        At, I = float(A.sum()), self.I
        tepi = np.linspace(self.ybawah, self.yatas, n + 1)
        f = []
        for c in (tepi[:-1] + tepi[1:]) / 2:
            atas = np.clip((y + t / 2 - c) / t, 0, 1)    # bagian tiap lapis yang berada di atas garis c
            Q = float((A * atas * (y + t / 2 * (1 - atas) - self.yc)).sum())
            k = np.abs(y - c) <= t / 2 + 1e-9
            # beberapa material bisa berada di lapis yang sama; lebarnya dijumlah
            b = float((A[k] / t[k]).sum() / max(1, len({round(v, 6) for v in y[k]}))) if k.any() else 0.0
            f.append(Q / (I * b) if b > 0 else 0.0)
        return {"A": At, "I": I, "bawah": self.ybawah - self.yc, "atas": self.yatas - self.yc, "geser": f}

    def ringkas(self):
        r = {"nama": self.nama, "A": self.A, "I": self.I, "EA": self.EA, "EI": self.EI,
             "yc": self.yc, "berat": self.berat, "h": self.h, "Z": self.Z, "Mp": self.Mp,
             "As": self.As, "beton": self.adaBeton, "umum": self.umum}
        if not self.umum:
            r.update(Satas=self.Satas, Sbawah=self.Sbawah, jumlahSerat=len(self.a),
                     rho=self.As / self.A * 100, rgirasi=math.sqrt(self.I / self.A))
        return r


def beton(m):
    """Parameter Concrete01: fc, regangan puncak, tegangan sisa, regangan batas."""
    fc = m["fc"]
    e0 = m.get("e0") or 0.002
    ecu = m.get("ecu") or 0.006
    return fc, e0, m["fcu"] if m.get("fcu") is not None else 0.2 * fc, max(ecu, e0 * 1.05)


def mander(fc, fyh, bc, hc, s, d, nx, ny, ke=0.75, e0=0.002):
    """Beton terkekang sengkang persegi menurut Mander dkk. (1988)."""
    if min(fc, fyh, bc, hc, s, d, nx, ny) <= 0:
        raise Galat("Semua data sengkang harus lebih besar dari nol.")
    As = math.pi * d * d / 4
    rx, ry = nx * As / (s * hc), ny * As / (s * bc)
    fl = ke * fyh * (rx + ry) / 2            # rata-rata dua arah
    fcc = fc * (-1.254 + 2.254 * math.sqrt(1 + 7.94 * fl / fc) - 2 * fl / fc)
    ecc = e0 * (1 + 5 * (fcc / fc - 1))
    ecu = max(0.004 + 1.4 * (rx + ry) * fyh * 0.10 / fcc, ecc * 1.2)
    Ec, Esec = 4700 * math.sqrt(fc), fcc / ecc
    x, r = ecu / ecc, Ec / (Ec - Esec)
    fcu = fcc * x * r / (r - 1 + x ** r)
    return {"fl": fl, "fcc": fcc, "ecc": ecc, "ecu": ecu, "fcu": fcu}
