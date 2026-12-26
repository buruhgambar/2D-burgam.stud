"""Mesin OpenSeesPy: linear, P-Delta, pushover, dan riwayat waktu.

Setiap batang dibagi menjadi beberapa elemen. Cara pemodelan (metode):
  elastik : elasticBeamColumn
  sendi   : elastis dengan sendi plastis terpusat di lokasi yang ditentukan pengguna
  serat   : forceBeamColumn dengan penampang fiber, interaksi N-M otomatis
"""
import math

import numpy as np
import openseespy.opensees as ops

from penampang import Galat, beton
from rangka import G, beban_setara

KAKU = 1e3              # kekakuan awal sendi plastis relatif terhadap 4EI/L
KAKU_WAKTU = 1e2        # untuk riwayat waktu: 1e3 membuat langkah saat sendi berbalik arah tidak stabil


class Model:
    def __init__(self, R, metode="elastik", geometri="Linear", ndiv=1, B=None, Naksial=None, kaku=KAKU):
        """R: Rangka. B: daftar beban batang, supaya titik diskret beban menjadi node."""
        self.kaku = kaku
        self.R, self.metode = R, metode
        self.sendi, self.seksi, self.jangkar, self.peringatan = [], {}, {}, []
        self.budak = {}                      # node yang diikat ke node tumpuan; reaksinya harus ikut dijumlah
        self.tag_mat, self.tag_ele, self.tag_node = 10, 0, len(R.xy)
        ops.wipe()
        ops.model("basic", "-ndm", 2, "-ndf", 3)
        for i, (x, y) in enumerate(R.xy):
            ops.node(i + 1, float(x), float(y))
        self._tumpuan()
        ops.geomTransf(geometri, 1)
        self.anak = []                       # per batang: [(tag, ni, nj, x0, x1)]
        for n, e in enumerate(R.ele):
            self._batang(n, e, ndiv, [b[n] for b in (B or [])], Naksial)
        self._bidang()

    # ---------------------------------------------------- penyusun model
    def _mat(self):
        self.tag_mat += 1
        return self.tag_mat

    def _node(self, x, y):
        self.tag_node += 1
        ops.node(self.tag_node, float(x), float(y))
        return self.tag_node

    def _ikat(self, induk, anak):
        ops.equalDOF(induk, anak, 1, 2)
        self.budak.setdefault(self._akar(induk), []).append(anak)

    def _akar(self, n):
        return next((k for k, v in self.budak.items() if n in v), n) if n > len(self.R.xy) else n

    def _tag(self):
        self.tag_ele += 1
        return self.tag_ele

    def _tumpuan(self):
        R = self.R
        besar = 1e5 * max([e.EA / e.L for e in R.ele] + [j.E * j.t for j in R.bidang])
        for i in range(len(R.xy)):
            j = R.jepit[i].astype(int).tolist()
            if R.bebasPutar[i]:
                j[2] = 1
            miring = R.sudut[i] != 0 and R.jepit[i, 1] and not R.jepit[i, 0]
            if miring:                       # rol miring: pegas sangat kaku searah normal
                j[1] = 0
            if any(j):
                ops.fix(i + 1, *j)
            k = R.pegas[i].tolist()
            pk = float(R.pegasK[i])
            if miring or any(k) or pk:
                a = self._node(*R.xy[i])
                ops.fix(a, 1, 1, 1)
                self.jangkar[i] = a
                if any(k):
                    arah = [(d, v) for d, v in zip((1, 2, 6), k) if v]
                    ms = []
                    for _, v in arah:
                        ms.append(self._mat())
                        ops.uniaxialMaterial("Elastic", ms[-1], v)
                    ops.element("zeroLength", self._tag(), a, i + 1, "-mat", *ms, "-dir", *[d for d, _ in arah])
                if pk:
                    t = self._mat()
                    ops.uniaxialMaterial("Elastic", t, pk)
                    c, s = (float(v) for v in R.pegasN[i])
                    ops.element("zeroLength", self._tag(), a, i + 1, "-mat", t, "-dir", 1, "-orient", c, s, 0.0, -s, c, 0.0)
                if miring:
                    t = self._mat()
                    ops.uniaxialMaterial("Elastic", t, besar)
                    c, s = math.cos(R.sudut[i]), math.sin(R.sudut[i])
                    ops.element("zeroLength", self._tag(), a, i + 1, "-mat", t, "-dir", 1,
                                "-orient", -s, c, 0.0, -c, -s, 0.0)

    def _batang(self, n, e, ndiv, beban, Naksial):
        R, b = self.R, self.R.m["batang"][n]
        sendi = {}
        if self.metode == "sendi":
            for h in b.get("sendi", []):
                p = float(h["pos"])
                if (p <= 1e-6 and e.ri) or (p >= 1 - 1e-6 and e.rj):
                    continue
                sendi[round(p * e.L, 9)] = h
        x = set(np.round(np.linspace(0, e.L, ndiv + 1), 9)) | set(sendi)
        for daftar in beban:
            for q in daftar:
                x |= {round(q[1], 9), round(q[2], 9)} if q[0] == "q" else ({round(q[1], 9)} if q[0] in "PM" else set())
        x = sorted(x)
        x = [x[0]] + [q for p, q in zip(x, x[1:]) if q - p > 1e-6 * e.L]
        x[-1] = e.L
        kiri = e.i + 1
        if e.ri:
            baru = self._node(*R.xy[e.i])
            self._ikat(kiri, baru)
            kiri = baru
        ujung = e.j + 1
        if e.rj:
            ujung = self._node(*R.xy[e.j])
            self._ikat(e.j + 1, ujung)
        if 0.0 in sendi:
            kiri = self._pasang_sendi(n, e, 0.0, sendi[0.0], kiri, None, Naksial)
        akhir = round(e.L, 9)
        if akhir in sendi:
            ujung = self._pasang_sendi(n, e, e.L, sendi[akhir], None, ujung, Naksial)
        anak = []
        for p, q in zip(x, x[1:]):
            if q == e.L:
                kanan = ujung
            else:
                kanan = self._node(*(R.xy[e.i] + (R.xy[e.j] - R.xy[e.i]) * q / e.L))
            t = self._tag()
            if self.metode == "serat" and not e.pen.umum:
                ops.element("forceBeamColumn", t, kiri, kanan, 1, self._serat(e.pen), "-iter", 40, 1e-10)
            else:
                ops.element("elasticBeamColumn", t, kiri, kanan, e.EA, 1.0, e.EI, 1)
            anak.append((t, kiri, kanan, p, q))
            kiri = kanan
            if q != e.L and round(q, 9) in sendi:
                kiri = self._pasang_sendi(n, e, q, sendi[round(q, 9)], kanan, None, Naksial)
        self.anak.append(anak)

    def _bidang(self):
        """Elemen bidang memakai node 2 derajat kebebasan yang diikat ke node rangka."""
        R, pasangan = self.R, {}
        if not R.bidang:
            return
        ops.model("basic", "-ndm", 2, "-ndf", 2)
        for j in R.bidang:
            mat = self._mat()
            ops.nDMaterial("ElasticIsotropic", mat, j.E, j.nu)
            jenis = "PlaneStrain" if j.regangan else "PlaneStress"
            for s in j.sel:
                for i in s:
                    if i not in pasangan:
                        pasangan[i] = self._node(*R.xy[i])
                ops.element("tri31" if len(s) == 3 else "quad", self._tag(), *[pasangan[i] for i in s],
                            j.t, jenis, mat)
        for i, n in pasangan.items():
            self._ikat(i + 1, n)
        ops.model("basic", "-ndm", 2, "-ndf", 3)

    def _pasang_sendi(self, n, e, x, h, kiri, kanan, Naksial):
        """Pegas putar kaku-plastis; mengembalikan node di sisi batang."""
        baru = self._node(*(self.R.xy[e.i] + (self.R.xy[e.j] - self.R.xy[e.i]) * x / e.L))
        dasar = kiri if kiri else kanan
        self._ikat(dasar, baru)
        N = Naksial(n, x) if Naksial else 0.0
        if h.get("Mp"):
            Mp = Mn = float(h["Mp"])
        else:
            try:
                Mp, Mn = e.pen.kuat_momen(N, 1), e.pen.kuat_momen(N, -1)
            except Galat as g:
                raise Galat(f"Sendi plastis batang {e.id}: {g}") from None
        if min(Mp, Mn) <= 0:
            raise Galat(f"Momen plastis sendi di batang {e.id} nol. Isi Mp, fy, atau Z penampangnya, "
                        "atau periksa gaya aksialnya.")
        K = self.kaku * 4 * e.EI / e.L
        b = max(float(h.get("alfa") or 0) * 6 * e.EI / e.L / K, 1e-8)
        t = self._mat()
        if abs(Mp - Mn) < 1e-3 * Mp:
            ops.uniaxialMaterial("Steel01", t, Mp, K, b)
        else:
            r = 10.0                         # titik kedua kurva, jauh di luar rentang rotasi
            ops.uniaxialMaterial("Hysteretic", t, Mp, Mp / K, Mp + b * K * r, r,
                                 -Mn, -Mn / K, -Mn - b * K * r, -r, 1.0, 1.0, 0.0, 0.0, 0.0)
        tag = self._tag()
        a, c = (kiri, baru) if kiri else (baru, kanan)
        ops.element("zeroLength", tag, a, c, "-mat", t, "-dir", 6)
        self.sendi.append({"batang": e.id, "x": x, "pos": x / e.L, "Mp": Mp, "Mn": Mn, "N": N, "K": K,
                           "a": a, "c": c, "tag": tag,
                           "batas": [float(h.get(k) or v) for k, v in (("IO", 0.005), ("LS", 0.015), ("CP", 0.025))]})
        return baru

    def _serat(self, pen):
        if id(pen) in self.seksi:
            return self.seksi[id(pen)]
        tag = len(self.seksi) + 1
        bahan = {}
        for k in pen.kel:
            m = pen.mat[k]
            t = bahan[k] = self._mat()
            if m["jenis"] == "beton":
                fc, e0, fcu, ecu = beton(m)
                ops.uniaxialMaterial("Concrete01", t, -fc * 1e3, -e0, -fcu * 1e3, -ecu)
            else:
                if not m.get("fy"):
                    raise Galat(f"Nilai fy material {m.get('nama')} belum diisi.")
                # kekakuan sisa kecil menjaga matriks penampang tidak singular saat semua serat leleh
                ops.uniaxialMaterial("Steel01", t, m["fy"] * 1e3, m["E"] * 1e3, max(m.get("b") or 0, 1e-7))
        ops.section("Fiber", tag)
        for y, _, A, k, _ in _ringkas_serat(pen):
            ops.fiber((y - pen.yc) * 1e-3, 0.0, A * 1e-6, bahan[k])
        ops.beamIntegration("Lobatto", tag, tag, 5)
        self.seksi[id(pen)] = tag
        return tag

    # ---------------------------------------------------- beban
    def pasang_beban(self, F, B, pola, deret="Linear"):
        ops.timeSeries(deret, pola)
        ops.pattern("Plain", pola, pola)
        for i, f in enumerate(F):
            if np.any(f):
                m = 0.0 if self.R.bebasPutar[i] else float(f[2])
                ops.load(i + 1, float(f[0]), float(f[1]), m)
        for e, anak, daftar in zip(self.R.ele, self.anak, B):
            T = e.T()
            for b in daftar:
                if b[0] == "q":
                    _, a, c, p1, p2, q1, q2 = b
                    for t, _, _, x0, x1 in anak:
                        xm = (x0 + x1) / 2
                        if a - 1e-9 <= xm <= c + 1e-9:
                            f = lambda x, u, v: u + (v - u) * (x - a) / (c - a)
                            if self.metode == "serat" and not e.pen.umum:
                                ops.eleLoad("-ele", t, "-type", "-beamUniform", f(xm, q1, q2), f(xm, p1, p2))
                            else:
                                ops.eleLoad("-ele", t, "-type", "-beamUniform", f(x0, q1, q2), f(x0, p1, p2),
                                            0.0, 1.0, f(x1, q1, q2), f(x1, p1, p2))
                elif b[0] in "PM":
                    node = min(((abs(x0 - b[1]), ni) for _, ni, _, x0, _ in anak), key=lambda z: z[0])
                    akhir = (abs(anak[-1][4] - b[1]), anak[-1][2])
                    node = min(node, akhir, key=lambda z: z[0])[1]
                    if b[0] == "P":
                        g = T[:2, :2].T @ np.array(b[2:4])
                        ops.load(node, float(g[0]), float(g[1]), 0.0)
                    else:
                        ops.load(node, 0.0, 0.0, float(b[2]))
                elif b[0] == "T":
                    if self.metode == "serat":
                        self.catat("Beban suhu diabaikan pada analisis serat.")
                        continue
                    g = beban_setara(e, [b])
                    v = T.T @ g
                    ops.load(anak[0][1], *[float(z) for z in v[:3]])
                    ops.load(anak[-1][2], *[float(z) for z in v[3:]])

    def catat(self, teks):
        if teks not in self.peringatan:
            self.peringatan.append(teks)

    # ---------------------------------------------------- pembacaan hasil
    def perpindahan(self):
        return np.array([ops.nodeDisp(i + 1) for i in range(len(self.R.xy))])

    def suhu(self, B, faktor=1.0):
        """Koreksi gaya elemen akibat suhu: gaya ekuivalen dikurangkan kembali."""
        k = {}
        for e, daftar in zip(self.R.ele, B):
            g = [b for b in daftar if b[0] == "T"]
            if g:
                k[e.id] = faktor * beban_setara(e, g)
        return k

    def set_hasil(self, koreksi=None, rasio=False, bidang=True):
        h = {"titik": {k: ops.nodeDisp(i + 1) for i, k in enumerate(self.R.idt)}, "batang": {}, "reaksi": {}}
        for e, anak in zip(self.R.ele, self.anak):
            s, N, V, M, dx, dy, ra = [], [], [], [], [], [], []
            k = (koreksi or {}).get(e.id)
            for t, ni, nj, x0, x1 in anak:
                f = ops.eleResponse(t, "localForce")
                if k is not None:
                    f = [f[0] - k[0], f[1], f[2] - k[2], f[3] - k[3], f[4], f[5] - k[5]]
                u, v = ops.nodeDisp(ni), ops.nodeDisp(nj)
                s += [x0, x1]
                N += [-f[0], f[3]]
                V += [f[1], -f[4]]
                M += [-f[2], f[5]]
                dx += [u[0], v[0]]
                dy += [u[1], v[1]]
                if rasio:
                    ra += [self._rasio(e, t, 1), self._rasio(e, t, 5)]
            i, j = int(np.argmax(M)), int(np.argmin(M))
            h["batang"][e.id] = {"s": s, "N": N, "V": V, "M": M, "dx": dx, "dy": dy,
                                 "puncak": {"Mmaks": [s[i], M[i]], "Mmin": [s[j], M[j]]}}
            if rasio:
                h["batang"][e.id]["leleh"] = ra
        h["reaksi"] = self.reaksi()
        if bidang and self.R.bidang:
            h["bidang"] = self.R.hasil_bidang(self.perpindahan())
        return h

    def _rasio(self, e, t, titik):
        """Regangan terbesar serat baja dibagi regangan leleh."""
        if e.pen.umum:
            return 0.0
        d = ops.eleResponse(t, "section", titik, "deformation")
        p, r = e.pen, 0.0
        for k, i in p.kel.items():
            m = p.mat[k]
            if m["jenis"] != "beton" and m.get("fy"):
                y = p.y[i]
                for q in (y.min(), y.max()):
                    r = max(r, abs(d[0] - d[1] * (q - p.yc) * 1e-3) * m["E"] / m["fy"])
        return r

    def reaksi(self):
        ops.reactions()
        h = {}
        for i, k in enumerate(self.R.idt[:len(self.R.xy)]):
            if self.R.jepit[i].any() or i in self.jangkar:
                r = np.zeros(3)
                if self.R.jepit[i].any():
                    r += ops.nodeReaction(i + 1)
                    for n in self.budak.get(i + 1, []):  # gaya elemen yang masuk lewat node ikatan
                        r[:2] += ops.nodeReaction(n)[:2]
                if i in self.jangkar:
                    r += ops.nodeReaction(self.jangkar[i])
                h[k] = [float(v) for v in r]
        return h

    def keadaan_sendi(self):
        """Rotasi plastis dan tingkat setiap sendi: 0 elastis, 1 leleh, 2 >IO, 3 >LS, 4 >CP."""
        hasil = []
        for s in self.sendi:
            th = ops.nodeDisp(s["c"], 3) - ops.nodeDisp(s["a"], 3)
            batas = (s["Mp"] if th >= 0 else s["Mn"]) / s["K"]
            pl = max(0.0, abs(th) - batas)
            t = 0 if pl < 1e-3 * batas else 1 + sum(pl > b for b in s["batas"])
            M = float(np.clip(s["K"] * th, -s["Mn"], s["Mp"]))
            hasil.append([math.copysign(pl, th), t, M])
        return hasil

    def info_sendi(self):
        return [{k: s[k] for k in ("batang", "x", "pos", "Mp", "Mn", "N", "batas")} for s in self.sendi]


def _ringkas_serat(pen, maks=70):
    """Gabungkan lapis tipis berdekatan supaya OpenSees tidak menghitung ratusan serat."""
    if len(pen.lapis) <= maks:
        return pen.lapis
    kisi = pen.h / (maks * 0.8)
    kel, hasil = {}, []
    for s in pen.lapis:
        if s[1] == 0:
            hasil.append(s)
        else:
            kel.setdefault((s[3], round((s[0] - pen.ybawah) / kisi - 0.5)), []).append(s)
    for (m, _), g in kel.items():
        A = sum(s[2] for s in g)
        hasil.append((sum(s[0] * s[2] for s in g) / A, kisi, A, m, 1))
    return hasil


# ------------------------------------------------------------------ penyelesaian
def siapkan(toleransi=1e-7, iterasi=40):
    ops.wipeAnalysis()
    ops.constraints("Transformation")
    ops.numberer("RCM")
    ops.system("BandGeneral")
    ops.test("NormDispIncr", toleransi, iterasi)
    ops.algorithm("Newton")


ALGORITMA = (("Newton",), ("KrylovNewton",), ("NewtonLineSearch",), ("ModifiedNewton", "-initial"))


def langkah_statik(integrator, terkecil=1 / 64):
    """Satu langkah penuh; dibagi dua terus sampai konvergen. integrator(fraksi)."""
    sisa, f = 1.0, 1.0
    while sisa > 1e-9:
        f = min(f, sisa)
        ok = -1
        for a in ALGORITMA:
            ops.algorithm(*a)
            integrator(f)
            ops.analysis("Static")
            ok = ops.analyze(1)
            if ok == 0:
                break
        if ok == 0:
            sisa -= f
            f *= 2
        else:
            f /= 2
            if f < terkecil:
                return False
    return True


def tekan_galat():
    """Pesan konvergensi OpenSees tidak perlu tampil; program melaporkan sendiri."""
    try:
        ops.logFile("NUL" if __import__("os").name == "nt" else "/dev/null", "-noEcho")
    except Exception:                        # versi lama tidak mempunyai logFile
        pass


def linear(R, F, B):
    """Perpindahan titik satu kasus linear, untuk dibandingkan dengan solver NumPy."""
    # tanpa derajat kebebasan OpenSees berhenti mendadak, jadi batang dibagi dua
    m = Model(R, B=[B], ndiv=1 if len(R.bebas) else 2)
    m.pasang_beban(F, B, 1)
    siapkan(1e-6, 10)
    ops.algorithm("Linear")
    ops.integrator("LoadControl", 1.0)
    ops.analysis("Static")
    if ops.analyze(1) != 0:
        raise Galat("OpenSeesPy gagal menyelesaikan analisis linear.")
    u = m.perpindahan()
    ops.wipe()
    return u


def pdelta(R, F, B, ndiv=8):
    m = Model(R, geometri="PDelta", ndiv=ndiv, B=[B])
    m.pasang_beban(F, B, 1)
    siapkan()
    for _ in range(5):
        if not langkah_statik(lambda f: ops.integrator("LoadControl", 0.2 * f)):
            raise Galat("P-Delta tidak konvergen. Beban kemungkinan sudah melewati beban tekuk.")
    K = _definit()
    h = m.set_hasil(m.suhu(B))
    ops.wipe()
    if not K:
        raise Galat("Beban sudah melewati beban tekuk, jadi hasil P-Delta tidak berlaku.")
    return h


def _definit():
    """Matriks kekakuan harus tetap definit positif; bila tidak, struktur sudah tertekuk."""
    n = ops.systemSize()
    if n == 0 or n > 700:
        return True
    ops.wipeAnalysis()
    ops.constraints("Transformation")
    ops.numberer("Plain")
    ops.system("FullGeneral")
    ops.test("NormDispIncr", 1e-6, 20)
    ops.algorithm("Newton")
    ops.integrator("LoadControl", 0.0)
    ops.analysis("Static")
    ops.analyze(1)
    n = ops.systemSize()
    A = np.array(ops.printA("-ret")).reshape(n, n)
    d = np.sqrt(np.abs(np.diag(A)))
    return bool(np.linalg.eigvalsh((A + A.T) / 2 / np.outer(d, d))[0] > 0)


def _aksial(R, F, B):
    """Gaya tekan elastis akibat beban tetap, untuk Mp(N) sendi plastis."""
    from rangka import gaya_dalam
    u = R.selesaikan(F, B)
    f = [R.gaya_ujung(e, u, b)[0] for e, b in zip(R.ele, B)]
    return lambda n, x: float(-gaya_dalam(R.ele[n], f[n], B[n], np.array([x]))[0][0])


def pushover(R, tetap, dorong, atur, lapor, pola=None):
    """Beban tetap dulu, lalu pola dorong dengan kontrol perpindahan."""
    metode = atur.get("metode", "sendi")
    geo = "PDelta" if atur.get("pdelta") else "Linear"
    F0, B0 = R.beban(tetap)
    F1, B1 = R.beban(dorong)
    if pola is not None:
        F1 = pola
    if not np.any(F1) and not any(B1):
        raise Galat("Kasus beban dorong pushover tidak berisi beban. Pilih kasus lain atau pola otomatis.")
    if atur.get("titik") not in R.no:
        raise Galat("Titik kontrol pushover belum dipilih.")
    node = R.no[atur["titik"]] + 1
    dof = {"x": 1, "y": 2}[atur.get("arah", "x")]
    target = float(atur.get("target") or 0) / 1000
    if not target:
        raise Galat("Target perpindahan pushover tidak boleh nol.")
    n = int(min(max(atur.get("langkah") or 100, 10), 1000))
    if metode == "sendi" and not any(b.get("sendi") for b in R.m.get("batang", [])):
        raise Galat("Pushover metode sendi memerlukan sendi plastis. Pasang di batang, atau pilih metode serat.")
    m = Model(R, metode, geo, int(atur.get("ndiv") or 4), [B0, B1], _aksial(R, F0, B0))
    siapkan()
    if np.any(F0) or any(B0):
        m.pasang_beban(F0, B0, 1)
        for _ in range(10):
            if not langkah_statik(lambda f: ops.integrator("LoadControl", 0.1 * f)):
                raise Galat("Beban tetap pushover tidak konvergen. Struktur mungkin sudah runtuh sebelum didorong.")
        ops.loadConst("-time", 0.0)
    m.pasang_beban(F1, B1, 2)
    kor0, kor1 = m.suhu(B0), m.suhu(B1)
    H = float(F1[:, 0].sum()) + sum(_resultan(e, b)[0] for e, b in zip(R.ele, B1))
    V = float(F1[:, 1].sum()) + sum(_resultan(e, b)[1] for e, b in zip(R.ele, B1))
    awal = ops.nodeDisp(node, dof)
    if R.jepit[node - 1, dof - 1]:
        raise Galat("Titik kontrol pushover ditahan tumpuan pada arah itu. Pilih titik lain.")
    tiap = max(1, math.ceil(n / 100))
    lam, u, set_, ks = [0.0], [0.0], [], []

    def rekam(i):
        l = ops.getTime()
        k = {}
        for b in set(kor0) | set(kor1):
            k[b] = kor0.get(b, 0) + l * kor1.get(b, 0)
        h = m.set_hasil(k, metode == "serat")
        h["i"] = i
        h["sendi"] = m.keadaan_sendi()
        set_.append(h)
    rekam(0)
    ks.append([s[1] for s in m.keadaan_sendi()])
    berhenti = None
    for i in range(1, n + 1):
        if not langkah_statik(lambda f: ops.integrator("DisplacementControl", node, dof, target / n * f)):
            berhenti = (f"Analisis berhenti di langkah {i} dari {n} karena tidak konvergen. "
                        "Hasil sampai langkah sebelumnya tetap dapat dibaca.")
            break
        lam.append(ops.getTime())
        u.append((ops.nodeDisp(node, dof) - awal) * 1000)
        ks.append([s[1] for s in m.keadaan_sendi()])
        if i % tiap == 0 or i == n or ks[-1] != ks[-2]:
            rekam(i)
        if i % max(1, n // 20) == 0:
            lapor(i / n)
    if set_[-1]["i"] != len(lam) - 1:
        rekam(len(lam) - 1)
    urutan = []
    for j, s in enumerate(m.sendi):
        k = next((i for i, t in enumerate(ks) if t[j] > 0), None)
        if k is not None:
            urutan.append({"sendi": j, "langkah": k, "lam": lam[k], "u": u[k]})
    urutan.sort(key=lambda z: z["langkah"])
    awal_leleh = sorted({info["batang"] for info, t in zip(m.info_sendi(), ks[0]) if t > 0})
    if awal_leleh:
        t = (f"Sendi plastis di {', '.join(awal_leleh)} sudah leleh akibat beban tetap saja, sebelum struktur didorong. "
             "Kecilkan beban tetapnya, misalnya kasus beban mati tanpa faktor, atau perbesar penampangnya.")
        if berhenti:
            berhenti += " " + t
        else:
            m.peringatan.append(t)
    ops.wipe()
    datar = abs(H) > 1e-9 and (dof == 1 or abs(V) < 1e-9)     # gaya dorong searah titik kontrol
    arah = H if datar else V
    return {"lam": lam, "u": u, "gaya": [l * abs(arah) for l in lam], "lamMaks": max(lam, key=abs),
            "gayaDasar": "horizontal" if datar else "vertikal", "langkah": set_, "sendi": m.info_sendi(),
            "urutan": urutan, "berhenti": berhenti, "metode": metode, "titik": atur["titik"], "pola": None if pola is None else atur["dorong"],
            "arah": atur.get("arah", "x"), "peringatan": m.peringatan}


def _resultan(e, daftar):
    f = beban_setara(e, [b for b in daftar if b[0] in "qP"])
    g = e.T().T @ f
    return float(g[0] + g[3]), float(g[1] + g[4])


PERHALUS = (1, 2, 5, 10, 20, 50)


def riwayat(R, tetap, massa, atur, omega, lapor):
    """Riwayat waktu; bila ada langkah yang tidak konvergen, seluruhnya diulang dengan langkah lebih halus.

    Satu langkah sengaja tidak dibagi di tengah jalan: node jaring yang tidak bermassa lalu berosilasi
    semu dan gaya geser dasarnya bisa melonjak belasan kali lipat.
    """
    hasil, henti = None, []
    for bagi in PERHALUS:
        h = _riwayat(R, tetap, massa, atur, omega, lapor, bagi)
        if h is None:                        # jumlah langkah melewati batas
            break
        hasil = h
        if not h["berhenti"]:
            break
        henti.append(h["berhenti"])
        if len(henti) > 2 and len(set(henti[-3:])) == 1:       # selalu berhenti di saat yang sama: strukturnya memang runtuh
            break
    return hasil


def _riwayat(R, tetap, massa, atur, omega, lapor, bagi):
    """Newmark percepatan rata-rata dengan redaman Rayleigh dan langkah seragam Δt/bagi."""
    metode = atur.get("metode", "elastik")
    geo = "PDelta" if atur.get("pdelta") else "Linear"
    ag = np.array(atur.get("data") or [], float)
    dtg = float(atur.get("dt") or 0)
    if len(ag) < 2 or dtg <= 0:
        raise Galat("Data percepatan gempa belum diisi.")
    if len(ag) > 60000:
        raise Galat("Data gempa terlalu panjang (maksimal 60.000 titik).")
    if metode == "sendi" and not any(b.get("sendi") for b in R.m.get("batang", [])):
        raise Galat("Riwayat waktu metode sendi memerlukan sendi plastis di batang.")
    skala = float(atur.get("skala") or 1)
    dof = {"x": 1, "y": 2}[atur.get("arah", "x")]
    F0, B0 = R.beban(tetap)
    ndiv = int(atur.get("ndiv") or 4)
    m = Model(R, metode, geo, ndiv, [B0], _aksial(R, F0, B0), KAKU_WAKTU)
    massa(m)
    siapkan()
    if np.any(F0) or any(B0):
        m.pasang_beban(F0, B0, 1)
        for _ in range(10):
            if not langkah_statik(lambda f: ops.integrator("LoadControl", 0.1 * f)):
                raise Galat("Beban tetap riwayat waktu tidak konvergen.")
    ops.loadConst("-time", 0.0)
    kor = m.suhu(B0)
    xi = float(5 if atur.get("redaman") is None else atur["redaman"]) / 100
    w1, w2 = omega[0], omega[min(len(omega) - 1, 2)]
    if w2 - w1 < 1e-6 * w1:
        a0, a1 = xi * w1, xi / w1
    else:
        a0, a1 = 2 * xi * w1 * w2 / (w1 + w2), 2 * xi / (w1 + w2)
    ops.rayleigh(a0, 0.0, a1, 0.0)
    ops.timeSeries("Path", 90, "-dt", dtg, "-values", *[float(v) for v in ag], "-factor", skala * G)
    ops.pattern("UniformExcitation", 90, dof, "-accel", 90)
    dt = min(float(atur.get("dtHitung") or dtg), dtg)
    bebas = float(atur.get("ekor") or 0)
    n = int(round(((len(ag) - 1) * dtg + bebas) / dt))
    if bagi > 1:
        dt, n = dt / bagi, n * bagi
        if n > 60000:
            ops.wipe()
            return None
    if n > 60000:
        raise Galat("Jumlah langkah waktu terlalu banyak. Perbesar Δt hitung.")
    siapkan(1e-8, 30)
    if metode == "elastik" and (geo == "Linear" or not R.ele):
        ops.test("NormDispIncr", 1e30, 1)               # linear penuh: matriks cukup difaktorkan sekali
        ops.algorithm("Linear", False, False, True)
    ops.integrator("Newmark", 0.5, 0.25)
    ops.analysis("Transient")
    # bingkai dibuat rapat supaya animasi mulus, dibatasi oleh ukuran datanya
    isi = sum(10 * len(a) + 6 for a in m.anak) + 3 * len(R.xy)
    tiap = max(1, math.ceil(n / min(1200, max(200, 1_500_000 // isi))))
    simpan = max(1, math.ceil(n / 4000))
    t, U, Vb = [0.0], [m.perpindahan()], [_dasar(m, dof)]
    bingkai = [_ringkas_set({**m.set_hasil(kor, metode == "serat", False), "t": 0.0, "sendi": m.keadaan_sendi()})]
    ext = [[(f[1], f[2], f[5], -f[4], -f[0]) for f in (ops.eleResponse(a[0], "localForce") for a in an)] for an in m.anak]
    hi = [np.array(x) for x in ext]
    lo = [np.array(x) for x in ext]
    Umaks, tmaks, Vmaks = np.abs(U[0]), np.zeros_like(U[0]), abs(Vb[0])
    berhenti = None
    for i in range(1, n + 1):
        ok = ops.analyze(1, dt)
        if ok != 0:
            ops.algorithm("Newton", "-initialThenCurrent")
            ok = ops.analyze(1, dt)
            ops.algorithm("Newton")
        if ok != 0:
            berhenti = f"Riwayat waktu berhenti pada t = {i * dt:.2f} s karena tidak konvergen.".replace(".", ",", 1)
            break
        u = m.perpindahan()
        lebih = np.abs(u) > Umaks
        Umaks, tmaks = np.where(lebih, np.abs(u), Umaks), np.where(lebih, i * dt, tmaks)
        v = _dasar(m, dof)
        Vmaks = max(Vmaks, abs(v))
        for q, an in enumerate(m.anak):
            x = np.array([(f[1], f[2], f[5], -f[4], -f[0]) for f in (ops.eleResponse(a[0], "localForce") for a in an)])
            np.maximum(hi[q], x, out=hi[q])
            np.minimum(lo[q], x, out=lo[q])
        if i % simpan == 0:
            t.append(i * dt)
            U.append(u)
            Vb.append(v)
        if i % tiap == 0 or i == n:
            bingkai.append(_ringkas_set({**m.set_hasil(kor, metode == "serat", False), "t": i * dt, "sendi": m.keadaan_sendi()}))
        if i % max(1, n // 25) == 0:
            lapor(i / n)
    U = np.array(U)
    sel = {}
    for e, an, h, l in zip(R.ele, m.anak, hi, lo):
        k = kor.get(e.id, np.zeros(6))
        s = [x for a in an for x in (a[3], a[4])]
        sel[e.id] = {"s": s,
                     "Vmaks": [v for a in h for v in (a[0], a[3])], "Vmin": [v for a in l for v in (a[0], a[3])],
                     "Mmaks": [v for p, q in zip(h, l) for v in (-q[1] + k[2], p[2] - k[5])],
                     "Mmin": [v for p, q in zip(h, l) for v in (-p[1] + k[2], q[2] - k[5])],
                     "Nmaks": [a[4] + k[0] for a in h for _ in (0, 1)], "Nmin": [a[4] + k[0] for a in l for _ in (0, 1)]}
    ops.wipe()
    return {"t": t, "u": {k: [np.round(U[:, i, 0] * 1000, 5).tolist(), np.round(U[:, i, 1] * 1000, 5).tolist()] for i, k in enumerate(R.idt) if "#" not in k},
            "V": Vb, "maks": {k: [float(Umaks[i, 0] * 1000), float(Umaks[i, 1] * 1000), float(tmaks[i, dof - 1])]
                              for i, k in enumerate(R.idt) if "#" not in k}, "Vmaks": Vmaks,
            "bingkai": bingkai, "selubung": sel, "sendi": m.info_sendi(), "berhenti": berhenti, "metode": metode,
            "arah": atur.get("arah", "x"), "dt": dt, "gempa": [dtg, (ag * skala)[::max(1, len(ag) // 4000)].tolist(),
                                                              max(1, len(ag) // 4000)], "peringatan": m.peringatan}


def _ringkas_set(h):
    """Bulatkan bingkai animasi: 0,1 mikrometer dan 1 N sudah jauh lebih halus daripada yang terlihat."""
    for b in h["batang"].values():
        for k, d in (("N", 3), ("V", 3), ("M", 3), ("dx", 7), ("dy", 7), ("s", 6)):
            b[k] = np.round(b[k], d).tolist()
    h["titik"] = {k: np.round(v[:2] if "#" in k else v, 7).tolist() for k, v in h["titik"].items()}      # titik jaring tidak berputar
    return h


def _dasar(m, dof):
    """Gaya geser dasar: jumlah reaksi pada arah gempa."""
    return -sum(r[dof - 1] for r in m.reaksi().values())


def eigen(R, massa, n, ndiv):
    """Frekuensi dari OpenSees, pembanding untuk solver NumPy."""
    m = Model(R, ndiv=ndiv)
    massa(m)
    ops.constraints("Transformation")
    ops.numberer("RCM")
    ops.system("BandGeneral")
    try:
        w = ops.eigen(n)
    except Exception:
        w = None
    ops.wipe()
    return [math.sqrt(x) for x in w] if w and min(w) > 0 else None
