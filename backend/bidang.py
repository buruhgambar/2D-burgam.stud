"""Elemen bidang: CST (segitiga 3 titik) dan Q4/BDR (segi empat bilinear 4 titik).

Tiap bidang yang digambar pengguna (3 atau 4 sudut) dibagi menjadi jaring elemen. Titik
jaring yang letaknya sama dipakai bersama, jadi bidang berdampingan dan ujung batang yang
bertemu titik jaring otomatis tersambung (perpindahan X dan Y, tanpa rotasi).
"""
import math

import numpy as np

from penampang import Galat

GQ = 1 / math.sqrt(3)
MAKS_TITIK = 1600


class Jaring:
    def __init__(self, b, mat, xy, idt, peta):
        """Tambahkan titik jaring ke xy/idt; peta: koordinat -> nomor titik."""
        self.id, self.b = b["id"], b
        m = mat.get(b.get("material"))
        if not m:
            raise Galat(f"Material bidang {self.id} belum dipilih.")
        self.t = float(b.get("tebal") or 0) / 1000
        if self.t <= 0:
            raise Galat(f"Tebal bidang {self.id} harus lebih besar dari nol.")
        E, v = m["E"] * 1e3 * float(b.get("faktorE") or 1), float(0.2 if m.get("nu") is None else m["nu"])
        if not 0 <= v < 0.5:
            raise Galat(f"Angka Poisson material {m.get('nama')} harus antara 0 dan 0,5.")
        self.E, self.nu, self.regangan = E, v, b.get("kondisi") == "regangan"
        if self.regangan:
            self.D = E / (1 + v) / (1 - 2 * v) * np.array([[1 - v, v, 0], [v, 1 - v, 0], [0, 0, (1 - 2 * v) / 2]])
        else:
            self.D = E / (1 - v * v) * np.array([[1, v, 0], [v, 1, 0], [0, 0, (1 - v) / 2]])
        self.gamma = float(m.get("gamma") or 0)
        self.sudut = np.array(b["xy"], float)
        luas = _luas(self.sudut)
        if abs(luas) < 1e-9:
            raise Galat(f"Luas bidang {self.id} nol.")
        if luas < 0:                         # urutan titik selalu berlawanan jarum jam
            self.sudut = self.sudut[::-1]
        self.balik = luas < 0
        self.n = (max(1, int(b.get("nx") or 1)), max(1, int(b.get("ny") or 1)))
        if (self.n[0] + 1) * (self.n[1] + 1) > MAKS_TITIK:
            raise Galat(f"Jaring bidang {self.id} terlalu halus (maksimal {MAKS_TITIK} titik).")
        self.cst = len(self.sudut) == 3 or b.get("elemen") == "CST"

        def titik(p):
            k = (round(p[0], 5), round(p[1], 5))
            if k not in peta:
                peta[k] = len(xy)
                idt.append(f"{self.id}#{len(xy)}")
                xy.append((float(p[0]), float(p[1])))
            return peta[k]
        self.sel, self.baris, self.tepi = [], [], []
        if len(self.sudut) == 3:
            self._segitiga(titik)
        else:
            self._segiempat(titik)
        for s in self.sel:
            if _luas(np.array([xy[i] for i in s])) <= 0:
                raise Galat(f"Bentuk bidang {self.id} cekung atau berpotongan. Gambar ulang sebagai segi empat cembung.")

    def _segiempat(self, titik):
        nx, ny = self.n
        a, b, c, d = self.sudut
        g = [[titik((1 - u) * (1 - v) * a + u * (1 - v) * b + u * v * c + (1 - u) * v * d)
              for u in np.arange(nx + 1) / nx] for v in np.arange(ny + 1) / ny]
        self.kisi = g
        for j in range(ny):
            baris = []
            for i in range(nx):
                p, q, r, s = g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]
                for sel in ([[p, q, r], [p, r, s]] if self.cst else [[p, q, r, s]]):
                    baris.append(len(self.sel))
                    self.sel.append(sel)
            self.baris.append(baris)
        self.tepi = [g[0], [r[-1] for r in g], g[-1][::-1], [r[0] for r in g][::-1]]
        if self.balik:                       # nomor tepi mengikuti urutan titik asli
            self.tepi = [self.tepi[k] for k in (2, 1, 0, 3)]

    def _segitiga(self, titik):
        n = max(self.n)
        a, b, c = self.sudut
        g = [[titik(a + (b - a) * i / n + (c - a) * j / n) for i in range(n - j + 1)] for j in range(n + 1)]
        self.kisi = None
        for j in range(n):
            for i in range(n - j):
                self.sel.append([g[j][i], g[j][i + 1], g[j + 1][i]])
                if i < n - j - 1:
                    self.sel.append([g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]])
        self.tepi = [g[0], [g[j][n - j] for j in range(n + 1)], [g[j][0] for j in range(n, -1, -1)]]
        if self.balik:
            self.tepi = [self.tepi[k] for k in (1, 0, 2)]

    def B(self, X, r=0.0, s=0.0):
        """Matriks regangan-perpindahan dan determinan Jacobian."""
        if len(X) == 3:
            dN = np.array([[-1, 1, 0], [-1, 0, 1]], float)
        else:
            dN = np.array([[-(1 - s), 1 - s, 1 + s, -(1 + s)], [-(1 - r), -(1 + r), 1 + r, 1 - r]]) / 4
        J = dN @ X
        d = np.linalg.solve(J, dN)
        B = np.zeros((3, 2 * len(X)))
        B[0, 0::2], B[1, 1::2], B[2, 0::2], B[2, 1::2] = d[0], d[1], d[1], d[0]
        return B, np.linalg.det(J)

    def k(self, X):
        if len(X) == 3:
            B, J = self.B(X)
            return B.T @ self.D @ B * J / 2 * self.t
        K = np.zeros((8, 8))
        for r in (-GQ, GQ):
            for s in (-GQ, GQ):
                B, J = self.B(X, r, s)
                K += B.T @ self.D @ B * J * self.t
        return K

    def siapkan(self, xy):
        self.X = [np.array([xy[i] for i in s]) for s in self.sel]
        self.ks = [self.k(X) for X in self.X]
        self.luas = [_luas(X) for X in self.X]
        self.DB = np.array([self.D @ self.B(X)[0] for X in self.X])      # tegangan di pusat elemen
        self.dof = [np.array([3 * i + q for i in s for q in (0, 1)]) for s in self.sel]

    def tegangan(self, u):
        """Tegangan di pusat tiap elemen (MPa): sx, sy, txy, s1, s2, von Mises."""
        sx, sy, t = np.einsum("eij,ej->ie", self.DB, u.ravel()[np.array(self.dof)]) / 1000
        c, r = (sx + sy) / 2, np.hypot((sx - sy) / 2, t)
        sz = self.nu * (sx + sy) if self.regangan else 0.0
        vm = np.sqrt(np.maximum(0, ((sx - sy)**2 + (sy - sz)**2 + (sz - sx)**2) / 2 + 3 * t * t))
        return np.stack([sx, sy, t, c + r, c - r, vm], axis=1).tolist()

    def potongan(self, u, xy):
        """Gaya N (tarik +), V, M dinding pada setiap garis jaring, dari gaya titik elemen."""
        if self.kisi is None:
            return None
        v, hasil = u.ravel(), []
        for j, baris in enumerate(self.baris):
            # garis bawah tiap baris, ditambah garis atas baris terakhir
            for g, tanda in ([(self.kisi[j], -1)] + ([(self.kisi[j + 1], 1)] if j == len(self.baris) - 1 else [])):
                letak = {n: i for i, n in enumerate(g)}
                F = np.zeros((len(g), 2))
                for e in baris:
                    f = self.ks[e] @ v[self.dof[e]]
                    for i, n in enumerate(self.sel[e]):
                        if n in letak:
                            F[letak[n]] += f[2 * i:2 * i + 2]
                F *= tanda
                p, q = np.array(xy[g[0]]), np.array(xy[g[-1]])
                e1 = (q - p) / np.linalg.norm(q - p)
                e2 = np.array([-e1[1], e1[0]])
                x = np.array([(np.array(xy[n]) - (p + q) / 2) @ e1 for n in g])
                hasil.append({"p": p.tolist(), "q": q.tolist(), "N": float((F @ e2).sum()),
                              "V": float((F @ e1).sum()), "M": float((F @ e2 * x).sum())})
        return hasil


def _luas(p):
    x, y = p[:, 0], p[:, 1]
    return float((x * np.roll(y, -1) - np.roll(x, -1) * y).sum() / 2)
