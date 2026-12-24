"""Model rangka 2D dan solver kekakuan langsung (NumPy), terpisah dari OpenSeesPy.

Satuan kerja: kN, m, rad. Sumbu lokal: x dari ujung i ke j, y diputar 90 derajat
berlawanan jarum jam. Gaya dalam: N tarik positif, M positif bila sisi y lokal negatif
tertarik, momen beban positif berlawanan jarum jam.
"""
import math

import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import splu

from bidang import Jaring
from penampang import Galat, Penampang

G = 9.80665
BESAR = 900              # di atas jumlah persamaan ini dipakai matriks jarang
GP = ((-math.sqrt(0.6), 5 / 9), (0.0, 8 / 9), (math.sqrt(0.6), 5 / 9))


class Elemen:
    __slots__ = ("id", "i", "j", "L", "c", "s", "EA", "EI", "w", "h", "alfa", "ri", "rj", "pen", "induk", "x0")

    def T(self):
        c, s = self.c, self.s
        T = np.zeros((6, 6))
        T[0, 0] = T[1, 1] = T[3, 3] = T[4, 4] = c
        T[0, 1] = T[3, 4] = s
        T[1, 0] = T[4, 3] = -s
        T[2, 2] = T[5, 5] = 1
        return T

    def k_penuh(self):
        L, a, e = self.L, self.EA / self.L, self.EI
        b, d, f = 12 * e / L**3, 6 * e / L**2, 4 * e / L
        return np.array([[a, 0, 0, -a, 0, 0], [0, b, d, 0, -b, d], [0, d, f, 0, -d, f / 2],
                         [-a, 0, 0, a, 0, 0], [0, -b, -d, 0, b, -d], [0, d, f / 2, 0, -d, f]])

    def lepas(self):
        return [k for k, r in ((2, self.ri), (5, self.rj)) if r]

    def kondensasi(self, k, F):
        """Hilangkan momen ujung yang dilepas."""
        for q in self.lepas():
            if k[q, q] > 0:
                kol = k[:, q] / k[q, q]
                F = F - np.outer(kol, F[q]) if F.ndim == 2 else F - kol * F[q]
                k = k - np.outer(kol, k[q, :])
        return k, F


def beban_setara(e, daftar):
    """Beban titik ekuivalen lokal untuk elemen jepit-jepit."""
    F, L = np.zeros(6), e.L

    def tambah(x, px, py, m=0.0):
        z = x / L
        F[0] += px * (1 - z)
        F[3] += px * z
        F[1] += py * (1 - 3 * z**2 + 2 * z**3) + m * 6 * (z**2 - z) / L
        F[2] += py * L * (z - 2 * z**2 + z**3) + m * (1 - 4 * z + 3 * z**2)
        F[4] += py * (3 * z**2 - 2 * z**3) + m * 6 * (z - z**2) / L
        F[5] += py * L * (z**3 - z**2) + m * (3 * z**2 - 2 * z)
    for b in daftar:
        if b[0] == "q":
            _, a, c, p1, p2, q1, q2 = b
            h = (c - a) / 2
            for g, w in GP:
                t = (g + 1) / 2
                tambah(a + 2 * h * t, w * h * (p1 + (p2 - p1) * t), w * h * (q1 + (q2 - q1) * t))
        elif b[0] == "P":
            tambah(b[1], b[2], b[3])
        elif b[0] == "M":
            tambah(b[1], 0, 0, b[2])
        elif b[0] == "T":
            n, m = e.EA * b[1], e.EI * b[2]
            F += np.array([-n, 0, -m, n, 0, m])
    return F


def gaya_dalam(e, f, daftar, x):
    """N, V, M di titik x (larik) dari gaya ujung lokal f dan beban batang."""
    N = np.full(len(x), -f[0])
    V = np.full(len(x), f[1])
    M = -f[2] + f[1] * x
    for b in daftar:
        if b[0] == "q":
            _, a, c, p1, p2, q1, q2 = b
            t = np.clip(x, a, c) - a
            kp, kq = (p2 - p1) / (c - a), (q2 - q1) / (c - a)
            N = N - (p1 * t + kp * t**2 / 2)
            v = q1 * t + kq * t**2 / 2
            V = V + v
            M = M + (x - a) * v - (q1 * t**2 / 2 + kq * t**3 / 3)
        elif b[0] == "P":
            k = x > b[1]
            N, V, M = N - k * b[2], V + k * b[3], M + k * b[3] * (x - b[1])
        elif b[0] == "M":
            M = M - (x > b[1]) * b[2]
    return N, V, M


def urai_beban(b):
    """Beban trapesium (naik, rata, turun) menjadi beban linear berurutan; beban lain apa adanya.

    a dan b: awal dan akhir beban; c dan d: akhir bagian naik dan awal bagian turun, semuanya x L."""
    if b["tipe"] != "trapesium":
        return [b]
    a, c, d, e, q = (float(b[k]) for k in ("a", "c", "d", "b", "q"))
    if not 0 <= a <= c <= d <= e <= 1 + 1e-9 or e - a < 1e-9:
        raise Galat("Bagian naik dan turun beban trapesium melebihi panjang bebannya.")
    sama = {k: v for k, v in b.items() if k not in ("c", "d", "q")}
    return [{**sama, "tipe": "merata", "a": u, "b": v, "q1": p, "q2": r}
            for u, v, p, r in ((a, c, 0.0, q), (c, d, q, q), (d, e, q, 0.0)) if v - u > 1e-9]


class Rangka:
    """Model siap hitung dari data JSON aplikasi."""

    def __init__(self, m):
        self.m = m
        self.mat = {x["id"]: x for x in m.get("material", [])}
        self.dpen = {x["id"]: x for x in m.get("penampang", [])}
        self.kasus = m.get("kasus", [])
        self._pen = {}
        self._periksa()
        self.idt = [t["id"] for t in m["titik"]]
        self.no = {k: i for i, k in enumerate(self.idt)}
        self.xy = np.array([[t["x"], t["y"]] for t in m["titik"]], float)
        self.ele = [self._elemen(b) for b in m.get("batang", [])]
        self._jaring()
        self.noe = {e.id: i for i, e in enumerate(self.ele)}
        self.pegas = np.zeros((len(self.xy), 3))
        self.pegasK, self.pegasN = np.zeros(len(self.xy)), np.zeros((len(self.xy), 2))
        self.jepit = np.zeros((len(self.xy), 3), bool)
        self.sudut = np.zeros(len(self.xy))
        for n in self.tepiSendi:
            self.jepit[n, :2] = True
        for i, t in enumerate(m["titik"]):
            j = t.get("tumpuan") or ""
            self.jepit[i] |= np.array({"jepit": (1, 1, 1), "sendi": (1, 1, 0), "rol": (0, 1, 0),
                                       "jepitGeser": (0, 1, 1)}.get(j, (0, 0, 0)), bool)
            if j in ("rol", "jepitGeser"):
                self.sudut[i] = math.radians(t.get("sudut") or 0)
            p = t.get("pegas") or {}
            self.pegas[i] = [float(p.get(k) or 0) for k in ("kx", "ky", "kr")]
            if p.get("k"):                   # pegas searah garis miring; 0 derajat = tegak
                a = math.radians(p.get("sudut") or 0)
                self.pegasK[i], self.pegasN[i] = float(p["k"]), (math.sin(a), -math.cos(a))
        # titik yang semua batangnya sendi tidak punya kekakuan putar: dikunci
        putar = self.pegas[:, 2] > 0
        for e in self.ele:
            putar[e.i] |= not e.ri
            putar[e.j] |= not e.rj
        self.bebasPutar = ~putar & ~self.jepit[:, 2]

    # -------------------------------------------------------- pemeriksaan data
    def _periksa(self):
        m = self.m
        if not m.get("batang") and not m.get("bidang"):
            raise Galat("Belum ada batang atau bidang. Gambar minimal satu elemen.")
        if not any(any(b.get("tumpuTepi") or []) for b in m.get("bidang", [])) and not any(t.get("tumpuan") or any((t.get("pegas") or {}).get(k) for k in ("kx", "ky", "kr", "k")) for t in m["titik"]):
            raise Galat("Belum ada tumpuan.")
        ada = {t["id"]: t for t in m["titik"]}
        for b in m.get("batang", []):
            nm = f"Batang {b['id']}"
            if b["i"] not in ada or b["j"] not in ada:
                raise Galat(f"{nm} terhubung ke titik yang tidak ada.")
            if b.get("penampang") not in self.dpen:
                raise Galat(f"{nm} belum mempunyai penampang.")
        for x in self.mat.values():
            if not x.get("E", 0) > 0:
                raise Galat(f"Modulus elastisitas {x.get('nama')} harus lebih besar dari nol.")
        for x in self.mat.values():
            if x["jenis"] == "beton" and not x.get("fc", 0) > 0:
                raise Galat(f"Nilai fc' {x.get('nama')} harus lebih besar dari nol.")

    def penampang(self, pid, putar):
        k = (pid, bool(putar))
        if k not in self._pen:
            self._pen[k] = Penampang(self.dpen[pid], self.mat, k[1])
        return self._pen[k]

    def _elemen(self, b):
        e = Elemen()
        e.id, e.i, e.j = b["id"], self.no[b["i"]], self.no[b["j"]]
        d = self.xy[e.j] - self.xy[e.i]
        e.L = float(math.hypot(*d))
        if e.L < 1e-6:
            raise Galat(f"Panjang batang {b['id']} nol.")
        e.c, e.s = float(d[0] / e.L), float(d[1] / e.L)
        p = self.penampang(b["penampang"], b.get("putar"))
        e.pen, e.EA, e.EI, e.w = p, p.EA, p.EI, p.berat
        e.h, e.alfa = max(p.h, 1) / 1000, p.alfa
        e.ri, e.rj = bool(b.get("lepasI")), bool(b.get("lepasJ"))
        e.induk, e.x0 = e.id, 0.0
        return e

    def _jaring(self):
        """Bagi bidang menjadi elemen CST/Q4 dan tambahkan titik jaringnya."""
        self.bidang, self.tepiSendi = [], set()
        if not self.m.get("bidang"):
            return
        xy = [tuple(p) for p in self.xy]
        peta = {}
        for i, p in enumerate(xy):
            peta.setdefault((round(p[0], 5), round(p[1], 5)), i)
        for b in self.m["bidang"]:
            try:
                sudut = [xy[self.no[t]] for t in b["titik"]]
            except KeyError:
                raise Galat(f"Bidang {b['id']} terhubung ke titik yang tidak ada.") from None
            j = Jaring({**b, "xy": sudut}, self.mat, xy, self.idt, peta)
            self.bidang.append(j)
            for k, ya in enumerate(b.get("tumpuTepi") or []):
                if ya:
                    self.tepiSendi |= set(j.tepi[k])
        if len(xy) > 2500:
            raise Galat("Jumlah titik jaring terlalu banyak (maksimal 2.500). Kurangi pembagian bidang.")
        self.xy = np.array(xy)
        for j in self.bidang:
            j.siapkan(xy)

    # -------------------------------------------------------- beban
    def beban(self, faktor):
        """Beban gabungan {kasus: faktor} -> (gaya titik, beban batang lokal)."""
        F = np.zeros((len(self.xy), 3))
        B = [[] for _ in self.ele]
        for b in self.m.get("bebanTitik", []):
            f = faktor.get(b["kasus"], 0)
            if f and b["titik"] in self.no:
                F[self.no[b["titik"]]] += f * np.array([b.get("fx") or 0, b.get("fy") or 0, b.get("mz") or 0], float)
        for b in self.m.get("bebanBatang", []):
            f = faktor.get(b["kasus"], 0)
            if f and b["batang"] in self.noe:
                n = self.noe[b["batang"]]
                B[n] += [self._lokal(self.ele[n], q, f) for q in urai_beban(b)]
        jr = {j.id: j for j in self.bidang}
        for b in self.m.get("bebanBidang", []):
            f = faktor.get(b["kasus"], 0)
            if f and b["bidang"] in jr:
                t = jr[b["bidang"]].tepi[int(b.get("tepi") or 0)]
                q = f * np.array([b.get("qx") or 0, b.get("qy") or 0, 0], float)
                for p, r in zip(t, t[1:]):
                    s = math.dist(self.xy[p], self.xy[r]) / 2
                    F[p] += q * s
                    F[r] += q * s
        for k in self.kasus:
            f = faktor.get(k["id"], 0) * float(k.get("beratSendiri") or 0)
            if f:
                for j in self.bidang:
                    for s, A in zip(j.sel, j.luas):
                        F[s, 1] -= f * j.gamma * j.t * A / len(s)
                for e, d in zip(self.ele, B):
                    px, py = -f * e.w * e.s, -f * e.w * e.c
                    d.append(("q", 0.0, e.L, px, px, py, py))
        return F, B

    def _lokal(self, e, b, f):
        def urai(q):
            a = b.get("arah") or "Y"
            if a == "X":
                return q * e.c, -q * e.s
            if a == "Y":
                return q * e.s, q * e.c
            if a == "YP":                    # per meter panjang mendatar
                return q * abs(e.c) * e.s, q * abs(e.c) * e.c
            if a == "S":                     # arah bersudut; 0 derajat = ke bawah, berlawanan jarum jam
                t = math.radians(b.get("sudut") or 0)
                X, Y = q * math.sin(t), -q * math.cos(t)
                return X * e.c + Y * e.s, -X * e.s + Y * e.c
            return (q, 0.0) if a == "x" else (0.0, q)
        t, L = b["tipe"], e.L
        if t == "merata":
            a, c = float(b.get("a") or 0) * L, float(1 if b.get("b") is None else b["b"]) * L
            if c - a < 1e-9:
                raise Galat(f"Panjang beban merata pada batang {e.id} nol.")
            q1 = float(b.get("q1") or 0)
            q2 = q1 if b.get("q2") is None else float(b["q2"])
            (p1, v1), (p2, v2) = urai(f * q1), urai(f * q2)
            return ("q", a, c, p1, p2, v1, v2)
        if t == "titik":
            return ("P", float(b["a"]) * L, *urai(f * float(b["p"])))
        if t == "momen":
            return ("M", float(b["a"]) * L, f * float(b["p"]))
        if t == "suhu":
            at, bw = float(b.get("atas") or 0), float(b.get("bawah") or 0)
            return ("T", f * e.alfa * (at + bw) / 2, -f * e.alfa * (at - bw) / e.h)
        raise Galat(f"Jenis beban '{t}' tidak dikenal.")

    # -------------------------------------------------------- perakitan
    def rakit(self):
        n = 3 * len(self.xy)
        if n > BESAR:
            return self._rakit_jarang(n)
        K = np.zeros((n, n))
        for e in self.ele:
            k, _ = e.kondensasi(e.k_penuh(), np.zeros(6))
            T = e.T()
            d = [3 * e.i, 3 * e.i + 1, 3 * e.i + 2, 3 * e.j, 3 * e.j + 1, 3 * e.j + 2]
            K[np.ix_(d, d)] += T.T @ k @ T
        for j in self.bidang:
            for k, d in zip(j.ks, j.dof):
                K[np.ix_(d, d)] += k
        for i in np.flatnonzero(self.pegasK):
            K[3 * i:3 * i + 2, 3 * i:3 * i + 2] += self.pegasK[i] * np.outer(self.pegasN[i], self.pegasN[i])
        K[np.diag_indices(n)] += self.pegas.ravel()
        return K

    def _rakit_jarang(self, n):
        baris, kolom, isi = [], [], []

        def tambah(d, k):
            m = len(d)
            baris.append(np.repeat(d, m))
            kolom.append(np.tile(d, m))
            isi.append(np.asarray(k).ravel())
        for e in self.ele:
            k, _ = e.kondensasi(e.k_penuh(), np.zeros(6))
            T = e.T()
            tambah([3 * e.i, 3 * e.i + 1, 3 * e.i + 2, 3 * e.j, 3 * e.j + 1, 3 * e.j + 2], T.T @ k @ T)
        for j in self.bidang:
            for k, d in zip(j.ks, j.dof):
                tambah(d, k)
        for i in np.flatnonzero(self.pegasK):
            tambah([3 * i, 3 * i + 1], self.pegasK[i] * np.outer(self.pegasN[i], self.pegasN[i]))
        K = sp.coo_matrix((np.concatenate(isi), (np.concatenate(baris), np.concatenate(kolom))), shape=(n, n))
        return (K + sp.diags(self.pegas.ravel())).tocsr()

    def _miring(self, n):
        """Matriks putar untuk rol miring; None bila tidak ada."""
        if not self.sudut.any():
            return None
        R = sp.lil_matrix(sp.eye(n)) if n > BESAR else np.eye(n)
        for i, a in enumerate(self.sudut):
            if a:
                c, s = math.cos(a), math.sin(a)
                R[3 * i:3 * i + 2, 3 * i:3 * i + 2] = [[c, -s], [s, c]]
        return R.tocsr() if n > BESAR else R

    def siapkan(self):
        """Faktorkan kekakuan sekali untuk semua kasus; periksa kestabilan."""
        self.K = self.rakit()
        n = self.K.shape[0]
        self.R = self._miring(n)
        self.Kr = self.R.T @ self.K @ self.R if self.R is not None else self.K
        kunci = self.jepit.copy()
        kunci[:, 2] |= self.bebasPutar
        self.bebas = np.flatnonzero(~kunci.ravel())
        if sp.issparse(self.Kr):
            return self._siapkan_jarang()
        A = self.Kr[np.ix_(self.bebas, self.bebas)]
        if len(A):
            d = np.sqrt(np.maximum(np.diag(A), 0))
            nol = np.flatnonzero(d == 0)
            if len(nol):
                raise Galat(self._tidak_stabil(int(self.bebas[nol[0]])))
            S = A / np.outer(d, d)
            if len(A) <= 900:
                w, v = np.linalg.eigh(S)
                if w[0] < 1e-11 * max(1, w[-1]):
                    raise Galat(self._tidak_stabil(int(self.bebas[int(np.argmax(np.abs(v[:, 0])))])))
            inv = np.linalg.inv(S) / np.outer(d, d)
            self._selesai = lambda P: inv @ P
        return self

    def _siapkan_jarang(self):
        A = self.Kr[self.bebas][:, self.bebas].tocsc()
        d = np.sqrt(np.maximum(A.diagonal(), 0))
        nol = np.flatnonzero(d == 0)
        if len(nol):
            raise Galat(self._tidak_stabil(int(self.bebas[nol[0]])))
        D = sp.diags(1 / d)
        try:
            lu = splu((D @ A @ D).tocsc(), permc_spec="MMD_AT_PLUS_A", diag_pivot_thresh=0.0, options={"SymmetricMode": True})
        except RuntimeError:
            raise Galat("Struktur tidak stabil. Periksa tumpuan, sendi dalam, dan bagian yang tidak tersambung.") from None
        x = np.random.default_rng(1).standard_normal(len(d))
        for _ in range(12):                             # iterasi invers: perkiraan nilai eigen terkecil
            y = lu.solve(x / np.linalg.norm(x))
            besar, x = np.linalg.norm(y), y
        if not np.isfinite(besar) or 1 / besar < 1e-11:
            raise Galat(self._tidak_stabil(int(self.bebas[int(np.argmax(np.abs(x)))])))
        self._selesai = lambda P: lu.solve(P / d) / d
        return self

    def _tidak_stabil(self, dof):
        arah = ("bergeser arah X", "bergeser arah Y", "berputar")[dof % 3]
        return (f"Struktur tidak stabil: titik {self.idt[dof // 3]} dapat {arah} bebas. "
                "Periksa tumpuan dan sendi dalam.")

    def vektor(self, F, B):
        P = F.ravel().astype(float).copy()
        for e, b in zip(self.ele, B):
            if b:
                _, f = e.kondensasi(e.k_penuh(), beban_setara(e, b))
                g = e.T().T @ f
                P[3 * e.i:3 * e.i + 3] += g[:3]
                P[3 * e.j:3 * e.j + 3] += g[3:]
        return P

    def selesaikan(self, F, B):
        """Perpindahan titik (n x 3) akibat beban."""
        P = self.vektor(F, B)
        for i in np.flatnonzero(self.bebasPutar):
            if abs(F[i, 2]) > 1e-9:
                raise Galat(f"Momen di titik {self.idt[i]} tidak dapat dipikul karena semua batangnya sendi.")
        Pr = self.R.T @ P if self.R is not None else P
        u = np.zeros(len(P))
        if len(self.bebas):
            u[self.bebas] = self._selesai(Pr[self.bebas])
        if self.R is not None:
            u = self.R @ u
        return u.reshape(-1, 3)

    def reaksi(self, u, F, B):
        """Reaksi tumpuan dan pegas."""
        R = (self.K @ u.ravel() - self.vektor(F, B)).reshape(-1, 3)
        Fp = self.pegas * u                  # gaya yang ditahan pegas
        Fp[:, :2] += (self.pegasK * (self.pegasN * u[:, :2]).sum(axis=1))[:, None] * self.pegasN
        R -= Fp
        ada = self.jepit.any(axis=1)
        hasil = {}
        for i in range(len(self.xy)):
            if ada[i] or self.pegas[i].any() or self.pegasK[i]:
                hasil[self.idt[i]] = [float(v) for v in (R[i] if ada[i] else 0 * R[i]) - Fp[i]]
        return hasil

    def gaya_ujung(self, e, u, b):
        d = e.T() @ np.concatenate([u[e.i], u[e.j]])
        k, F = e.kondensasi(e.k_penuh(), beban_setara(e, b))
        return k @ d - F, d

    # -------------------------------------------------------- hasil sepanjang batang
    def stasiun(self, semuaB, n=24):
        """Titik baca bersama untuk semua kasus; loncatan gaya dibaca di kedua sisinya."""
        hasil = []
        for i, e in enumerate(self.ele):
            x = set(np.round(np.linspace(0, e.L, n + 1), 9))
            for B in semuaB:
                for b in B[i]:
                    if b[0] == "q":
                        x |= {b[1], b[2]}
                    elif b[0] in "PM":
                        x |= {max(0, b[1] - 1e-7 * e.L), min(e.L, b[1] + 1e-7 * e.L)}
            hasil.append(np.array(sorted(x)))
        return hasil

    def set_hasil(self, u, F, B, st):
        """Hasil lengkap satu kasus dalam bentuk yang dibaca halaman."""
        h = {"titik": {k: [float(v) for v in u[i]] for i, k in enumerate(self.idt)},
             "batang": {}, "reaksi": self.reaksi(u, F, B)}
        for e, b, x in zip(self.ele, B, st):
            f, d = self.gaya_ujung(e, u, b)
            N, V, M = gaya_dalam(e, f, b, x)
            eT = sum(q[1] for q in b if q[0] == "T")
            kT = sum(q[2] for q in b if q[0] == "T")
            ax, tr, th = np.zeros(len(x)), np.zeros(len(x)), 0.0
            for i in range(1, len(x)):       # integrasi kelengkungan, eksak untuk M kubik
                dx = x[i] - x[i - 1]
                g = np.array([x[i - 1] + (p + 1) / 2 * dx for p, _ in GP])
                w = np.array([q / 2 * dx for _, q in GP])
                n_, _, m_ = gaya_dalam(e, f, b, g)
                kp = m_ / e.EI + kT
                ax[i] = ax[i - 1] + (w * (n_ / e.EA + eT)).sum()
                tr[i] = tr[i - 1] + th * dx + (w * kp * (x[i] - g)).sum()
                th += (w * kp).sum()
            tr = d[1] + tr + (d[4] - d[1] - tr[-1]) * x / e.L
            ax = d[0] + ax
            puncak = self._puncak(e, f, b, x, V, M)
            h["batang"][e.id] = {"s": x.tolist(), "N": N.tolist(), "V": V.tolist(), "M": M.tolist(),
                                 "dx": (ax * e.c - tr * e.s).tolist(), "dy": (ax * e.s + tr * e.c).tolist(),
                                 "puncak": puncak}
        h["bidang"] = self.hasil_bidang(u)
        return h

    def hasil_bidang(self, u):
        return {j.id: {"teg": j.tegangan(u), "potong": j.potongan(u, self.xy)} for j in self.bidang}

    def sifat_tegangan(self):
        """Data untuk menghitung tegangan batang di halaman, satu untuk tiap penampang dan arah lenturnya."""
        return {f"{p}|{int(k)}": s.irisan_tegangan() for (p, k), s in self._pen.items()}

    def data_jaring(self):
        return {j.id: {"sel": [[self.idt[i] for i in s] for s in j.sel], "xy": [X.tolist() for X in j.X]} for j in self.bidang}

    @staticmethod
    def _puncak(e, f, b, x, V, M):
        """Momen maksimum dan minimum beserta letaknya, termasuk titik geser nol."""
        xs, ms = list(x), list(M)
        for i in range(len(x) - 1):
            if V[i] * V[i + 1] < 0 and x[i + 1] - x[i] > 1e-5 * e.L:
                p, q = x[i], x[i + 1]
                vp = V[i]
                for _ in range(40):
                    c = (p + q) / 2
                    vc = gaya_dalam(e, f, b, np.array([c]))[1][0]
                    if vp * vc <= 0:
                        q = c
                    else:
                        p, vp = c, vc
                xs.append((p + q) / 2)
                ms.append(float(gaya_dalam(e, f, b, np.array([xs[-1]]))[2][0]))
        i, j = int(np.argmax(ms)), int(np.argmin(ms))
        return {"Mmaks": [float(xs[i]), float(ms[i])], "Mmin": [float(xs[j]), float(ms[j])]}

    # -------------------------------------------------------- pembagian halus
    def bagi(self, n):
        """Salinan model dengan setiap batang dibagi n, untuk analisis dinamik."""
        r = object.__new__(Rangka)
        r.m, r.kasus, r.idt = self.m, self.kasus, list(self.idt)
        xy, r.ele, r.anak = [tuple(p) for p in self.xy], [], []
        for e in self.ele:
            simpul = [e.i]
            for k in range(1, n):
                xy.append(tuple(self.xy[e.i] + (self.xy[e.j] - self.xy[e.i]) * k / n))
                r.idt.append(f"{e.id}:{k}")
                simpul.append(len(xy) - 1)
            simpul.append(e.j)
            anak = []
            for k in range(n):
                a = Elemen()
                for s in ("c", "s", "EA", "EI", "w", "h", "alfa", "pen"):
                    setattr(a, s, getattr(e, s))
                a.id, a.i, a.j, a.L = f"{e.id}:{k}", simpul[k], simpul[k + 1], e.L / n
                a.ri, a.rj = e.ri and k == 0, e.rj and k == n - 1
                a.induk, a.x0 = e.id, k * e.L / n
                anak.append(len(r.ele))
                r.ele.append(a)
            r.anak.append(anak)
        r.xy, r.bidang = np.array(xy), self.bidang
        k = len(xy) - len(self.xy)
        r.pegas = np.vstack([self.pegas, np.zeros((k, 3))])
        r.pegasK, r.pegasN = np.concatenate([self.pegasK, np.zeros(k)]), np.vstack([self.pegasN, np.zeros((k, 2))])
        r.jepit = np.vstack([self.jepit, np.zeros((k, 3), bool)])
        r.sudut = np.concatenate([self.sudut, np.zeros(k)])
        r.bebasPutar = np.concatenate([self.bebasPutar, np.zeros(k, bool)])
        return r

    def matriks(self, beban, maks=40):
        """Isi Matrix Viewer. Untuk model besar hanya titik-titik pertama; selebihnya lewat CSV."""
        n = min(3 * len(self.xy), 3 * maks)
        K = self.K[:n, :n]
        el = {}
        for e in self.ele[:200]:
            k, _ = e.kondensasi(e.k_penuh(), np.zeros(6))
            T = e.T()
            el[f"Batang {e.id}"] = {"lokal": k.tolist(), "T": T.tolist(), "global": (T.T @ k @ T).tolist(),
                                    "dof": [3 * e.i + q + 1 for q in range(3)] + [3 * e.j + q + 1 for q in range(3)]}
        for j in self.bidang:
            for q in range(min(12, len(j.ks))):
                el[f"Bidang {j.id} elemen {q + 1}"] = {"global": j.ks[q].tolist(), "dof": (j.dof[q] + 1).tolist()}
        return {"K": (K.toarray() if sp.issparse(K) else K).tolist(), "bebas": [int(i) + 1 for i in self.bebas if i < n], "titik": self.idt,
                "jumlah": 3 * len(self.xy), "jumlahBebas": len(self.bebas), "miring": self.R is not None, "elemen": el,
                "F": {k: v[:n].tolist() for k, v in beban.items()}}

    def baris_csv(self, bebas=False, ringkas=False):
        """Matriks kekakuan global sebagai baris-baris CSV: lengkap, atau hanya isi yang tidak nol."""
        K = sp.csr_matrix(self.K)
        pilih = self.bebas if bebas else np.arange(K.shape[0])
        K = K[pilih][:, pilih].tocsr()
        K.sort_indices()
        nama = [f"{self.idt[i // 3]} {('ux', 'uy', 'θ')[i % 3]}" for i in pilih]
        angka = lambda v: f"{v:.8g}".replace(".", ",")
        batas = 1e-12 * float(np.abs(K.data).max(initial=1))
        yield "\ufeff" + ("baris;kolom;nama baris;nama kolom;nilai" if ringkas else ";" + ";".join(nama)) + "\r\n"
        for r in range(K.shape[0]):
            a, b = K.indptr[r], K.indptr[r + 1]
            isi = [(c, v) for c, v in zip(K.indices[a:b], K.data[a:b]) if abs(v) > batas]
            if ringkas:
                yield "".join(f"{pilih[r] + 1};{pilih[c] + 1};{nama[r]};{nama[c]};{angka(v)}\r\n" for c, v in isi)
            else:
                d = ["0"] * K.shape[1]
                for c, v in isi:
                    d[c] = angka(v)
                yield nama[r] + ";" + ";".join(d) + "\r\n"
