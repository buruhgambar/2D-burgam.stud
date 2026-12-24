"""Analisis modal dan respons spektrum SNI 1726:2019 (NumPy)."""
import math

import numpy as np
import scipy.sparse as sp
from scipy.sparse.linalg import eigsh

from penampang import Galat
from rangka import G

# Koefisien situs SNI 1726:2019 Tabel 6 (Fa) dan Tabel 7 (Fv)
SS = (0.25, 0.5, 0.75, 1.0, 1.25, 1.5)
S1 = (0.1, 0.2, 0.3, 0.4, 0.5, 0.6)
FA = {"SA": (0.8,) * 6, "SB": (0.9,) * 6, "SC": (1.3, 1.3, 1.2, 1.2, 1.2, 1.2),
      "SD": (1.6, 1.4, 1.2, 1.1, 1.0, 1.0), "SE": (2.4, 1.7, 1.3, 1.1, 0.9, 0.8)}
FV = {"SA": (0.8,) * 6, "SB": (0.8,) * 6, "SC": (1.5, 1.5, 1.5, 1.5, 1.5, 1.4),
      "SD": (2.4, 2.2, 2.0, 1.9, 1.8, 1.7), "SE": (4.2, 3.3, 2.8, 2.4, 2.2, 2.0)}


def spektrum(d):
    """Parameter dan kurva spektrum desain."""
    ss, s1, kelas = float(d.get("Ss") or 0), float(d.get("S1") or 0), d.get("kelas", "SD")
    if ss <= 0 or s1 <= 0:
        raise Galat("Nilai Ss dan S1 harus lebih besar dari nol.")
    if kelas not in FA:
        raise Galat("Kelas situs harus SA, SB, SC, SD, atau SE.")
    fa = float(d.get("Fa") or np.interp(ss, SS, FA[kelas]))
    fv = float(d.get("Fv") or np.interp(s1, S1, FV[kelas]))
    sds, sd1 = 2 / 3 * fa * ss, 2 / 3 * fv * s1
    tl = float(d.get("TL") or 12)
    p = {"Fa": fa, "Fv": fv, "SDS": sds, "SD1": sd1, "T0": 0.2 * sd1 / sds, "Ts": sd1 / sds, "TL": tl}
    T = sorted({0.0, p["T0"], p["Ts"], *np.linspace(0, 4, 101).tolist()})
    return {**p, "T": T, "Sa": [percepatan(p, t) for t in T]}


def percepatan(p, T):
    if T < p["T0"]:
        return p["SDS"] * (0.4 + 0.6 * T / p["T0"])
    if T <= p["Ts"]:
        return p["SDS"]
    return p["SD1"] / T if T <= p["TL"] else p["SD1"] * p["TL"] / T**2


def massa_titik(H, R, atur):
    """Massa tiap titik model halus H (ton = kN.s2/m), sama untuk arah X dan Y."""
    m = np.zeros(len(H.xy))
    for i, t in enumerate(R.m["titik"]):
        m[i] += float(t.get("massa") or 0)
    if atur.get("massaBatang", True):
        for e in H.ele:
            m[[e.i, e.j]] += e.w * e.L / 2 / G
        for j in H.bidang:
            for s, A in zip(j.sel, j.luas):
                m[s] += j.gamma * j.t * A / len(s) / G
    faktor = {k: float(v) for k, v in (atur.get("sumberMassa") or {}).items() if v}
    if faktor:
        # berat sendiri sudah dihitung dari massa batang, jadi tidak diikutkan dua kali
        simpan = R.kasus
        if atur.get("massaBatang", True):
            R.kasus = [{**k, "beratSendiri": 0} for k in simpan]
        F, B = R.beban(faktor)
        R.kasus = simpan
        m[:len(R.xy)] += np.maximum(-F[:, 1], 0) / G
        for e, b, anak in zip(R.ele, B, H.anak):
            for q in b:
                if q[0] == "q":
                    _, a, c, p1, p2, q1, q2 = q
                    g1, g2 = p1 * e.s + q1 * e.c, p2 * e.s + q2 * e.c
                    for k in anak:
                        s = H.ele[k]
                        u, v = max(a, s.x0), min(c, s.x0 + s.L)
                        if v > u:
                            f = lambda x: g1 + (g2 - g1) * (x - a) / (c - a)
                            W = -(f(u) + f(v)) / 2 * (v - u)
                            z = ((u + v) / 2 - s.x0) / s.L
                            if W > 0:
                                m[s.i] += W * (1 - z) / G
                                m[s.j] += W * z / G
                elif q[0] == "P":
                    W = -(q[2] * e.s + q[3] * e.c)
                    k = anak[min(int(q[1] / e.L * len(anak)), len(anak) - 1)]
                    s = H.ele[k]
                    z = min(max((q[1] - s.x0) / s.L, 0), 1)
                    if W > 0:
                        m[s.i] += W * (1 - z) / G
                        m[s.j] += W * z / G
    if m.sum() <= 0:
        raise Galat("Massa struktur nol. Aktifkan massa batang, isi massa titik, atau pilih sumber massa.")
    return m


def modal(H, massa, jumlah):
    """Ragam getar dengan kondensasi statik derajat kebebasan tanpa massa."""
    H.siapkan()
    n = H.K.shape[0]
    M = np.zeros(n)
    M[0::3] = M[1::3] = massa
    b = H.bebas
    mb = M[b]
    p, q = np.flatnonzero(mb > 0), np.flatnonzero(mb == 0)
    if len(p) == 0:
        raise Galat("Semua massa berada di tumpuan, jadi tidak ada ragam getar.")
    jumlah = min(int(jumlah), len(p))
    if sp.issparse(H.Kr) and jumlah < len(p) - 1:       # model besar: Lanczos geser-balik, tanpa membentuk matriks penuh
        w2, v = eigsh(H.Kr[b][:, b].tocsc(), jumlah, sp.diags(mb).tocsc(), sigma=0.0, which="LM")
        urut = np.argsort(w2)
        w2, penuh = w2[urut], v[:, urut]
    else:
        w2, penuh = _padat(H, b, mb, p, q)
    hasil = []
    rx, ry = np.zeros(n), np.zeros(n)
    rx[0::3], ry[1::3] = 1, 1
    if H.R is not None:
        rx, ry = H.R.T @ rx, H.R.T @ ry
    mtot = float(massa.sum())
    for k in range(jumlah):
        phi = np.zeros(n)
        phi[b] = penuh[:, k]
        gx, gy = float((phi * M * rx).sum()), float((phi * M * ry).sum())
        if H.R is not None:
            phi = H.R @ phi
        w = math.sqrt(max(w2[k], 1e-12))
        hasil.append({"w": w, "phi": phi.reshape(-1, 3), "gx": gx, "gy": gy,
                      "mx": gx * gx / mtot, "my": gy * gy / mtot})
    return hasil, mtot


POLA_DORONG = {"auto-ragam": "mengikuti ragam getar utama", "auto-massa": "sebanding massa"}


def pola_dorong(R, ndiv, sumber, atur):
    """Gaya dorong otomatis di titik model: F = m (seragam) atau m phi (ragam dengan massa ikut terbesar).

    Jumlahnya disamakan dengan berat struktur, jadi faktor beban pushover langsung berarti V/W."""
    H = R.bagi(ndiv)
    m = massa_titik(H, R, sumber)
    if m.sum() < 1e-12:
        raise Galat("Pola dorong otomatis memerlukan massa. Isi berat jenis material atau massa dari beban di Pengaturan analisis, bagian Modal.")
    q = {"x": 0, "y": 1}[atur.get("arah", "x")]
    f = m.copy()
    if atur["dorong"] == "auto-ragam":
        ragam, _ = modal(H, m, 12)
        r = max(ragam, key=lambda r: r["mx" if q == 0 else "my"])
        f = m * r["phi"][:, q]
    n = len(R.xy)
    F = np.zeros((n, 3))
    F[:, q] = f[:n]
    k = n
    for e in R.ele:                          # massa di tengah batang dibagi ke kedua ujungnya
        for i in range(1, ndiv):
            F[e.i, q] += f[k] * (1 - i / ndiv)
            F[e.j, q] += f[k] * i / ndiv
            k += 1
    F[np.asarray(R.jepit)[:, q].astype(bool), q] = 0.0
    if abs(F[:, q].sum()) < 1e-9 * max(np.abs(F).max(), 1e-12):
        raise Galat("Pola dorong otomatis tidak menghasilkan gaya pada arah itu. Pilih arah lain atau kasus beban sendiri.")
    return F * (m.sum() * 9.80665 / F[:, q].sum())


def _padat(H, b, mb, p, q):
    A = H.Kr[b][:, b].toarray() if sp.issparse(H.Kr) else H.Kr[np.ix_(b, b)]
    X = np.linalg.solve(A[np.ix_(q, q)], A[np.ix_(q, p)]) if len(q) else np.zeros((0, len(p)))
    Kc = A[np.ix_(p, p)] - (A[np.ix_(p, q)] @ X if len(q) else 0)
    s = 1 / np.sqrt(mb[p])
    w2, v = np.linalg.eigh(Kc * np.outer(s, s))
    penuh = np.zeros((len(b), len(p)))
    penuh[p] = s[:, None] * v
    if len(q):
        penuh[q] = -X @ penuh[p]
    return w2, penuh


def bentuk_ragam(H, R, phi):
    """Set hasil berisi bentuk ragam, dinormalkan sehingga perpindahan terbesar = 1."""
    a = np.abs(phi[:, :2]).max() or 1
    phi = phi / a
    h = {"titik": {k: phi[i].tolist() for i, k in enumerate(R.idt)}, "batang": {}, "reaksi": {}}
    for e, anak in zip(R.ele, H.anak):
        s, dx, dy = [], [], []
        for k in anak:
            c = H.ele[k]
            x, u, v = _hermite(c, phi)
            s += (c.x0 + x).tolist()
            dx += u.tolist()
            dy += v.tolist()
        h["batang"][e.id] = {"s": s, "dx": dx, "dy": dy}
    return h


def _hermite(e, u, n=4):
    d = e.T() @ np.concatenate([u[e.i], u[e.j]])
    k, _ = e.kondensasi(e.k_penuh(), np.zeros(6))
    f = k @ d
    x = np.linspace(0, e.L, n + 1)
    # M(x) linear, jadi lendutan kubik; rotasi awal dari syarat perpindahan ujung
    tr = (-f[2] * x**2 / 2 + f[1] * x**3 / 6) / e.EI
    tr = d[1] + tr + (d[4] - d[1] - tr[-1]) * x / e.L
    ax = d[0] + (d[3] - d[0]) * x / e.L
    return x, ax * e.c - tr * e.s, ax * e.s + tr * e.c


TIPE = {"baja": (0.0724, 0.8), "beton": (0.0466, 0.9), "lain": (0.0488, 0.75)}      # Ct dan x, Tabel 18


def geser_statik(R, p, atur, T, massa):
    """Gaya geser dasar statik ekuivalen SNI 1726:2019 Pasal 7.8.1 (kN) dan rinciannya."""
    Rr, Ie, S1_ = float(atur.get("R") or 1), float(atur.get("Ie") or 1), float(atur.get("S1") or 0)
    hn = float(R.xy[:, 1].max() - R.xy[:, 1].min())
    Ct, x = TIPE.get(atur.get("tipe") or "lain", TIPE["lain"])
    Cu = float(np.interp(p["SD1"], (0.1, 0.15, 0.2, 0.3, 0.4), (1.7, 1.6, 1.5, 1.4, 1.4)))     # Tabel 17
    Ta = Ct * max(hn, 0.1)**x
    Tp = min(T, Cu * Ta)
    Cs = p["SDS"] / (Rr / Ie)
    maks = p["SD1"] / (Tp * Rr / Ie) if Tp <= p["TL"] else p["SD1"] * p["TL"] / (Tp**2 * Rr / Ie)
    dasar = max(0.044 * p["SDS"] * Ie, 0.01, 0.5 * S1_ / (Rr / Ie) if S1_ >= 0.6 else 0)
    Cs = max(min(Cs, maks), dasar)
    return Cs * massa * G, {"Cs": Cs, "Ta": Ta, "CuTa": Cu * Ta, "T": Tp}


def respons(H, R, ragam, atur, massa=None):
    """Respons spektrum: gabungan SRSS atau CQC untuk perpindahan, gaya dalam, dan reaksi."""
    p = spektrum(atur)
    Rr, Ie = float(atur.get("R") or 1), float(atur.get("Ie") or 1)
    if Rr <= 0 or Ie <= 0:
        raise Galat("Nilai R dan Ie harus lebih besar dari nol.")
    xi = float(atur.get("redaman") or 5) / 100
    arah = atur.get("arah", "x")
    w = np.array([r["w"] for r in ragam])
    n = len(w)
    if atur.get("gabung", "CQC") == "CQC":
        b = w[:, None] / w[None, :]
        rho = 8 * xi**2 * (1 + b) * b**1.5 / ((1 - b**2) ** 2 + 4 * xi**2 * b * (1 + b) ** 2)
    else:
        rho = np.eye(n)

    def gabung(x):
        x = np.asarray(x)                    # ragam x ...
        return np.sqrt(np.maximum(np.einsum("i...,ij,j...->...", x, rho, x), 0))
    U, D, S, Rs, V, Sa, Uh = [], [], [], [], [], [], []
    nol = [[] for _ in H.ele]
    for r in ragam:
        g = r["gx"] if arah == "x" else r["gy"]
        sa = percepatan(p, 2 * math.pi / r["w"]) * Ie / Rr
        Sa.append(sa)
        u = r["phi"] * g * sa * G / r["w"] ** 2
        U.append(u[:len(R.xy)])
        Uh.append(u)
        V.append(g * g * sa * G)
        gd, ds = [], []
        for e in H.ele:
            f, _ = H.gaya_ujung(e, u, [])
            gd.append([-f[0], f[1], -f[2], f[3], -f[4], f[5]])
            ds.append([u[e.i][0], u[e.i][1], u[e.j][0], u[e.j][1]])
        S.append(gd)
        D.append(ds)
        Rs.append(list(H.reaksi(u, np.zeros((len(H.xy), 3)), nol).values()))
    U0 = U                                   # simpangan antar tingkat digabung per ragam, bukan dari hasil gabungan
    U, S, D, Rs = gabung(U), gabung(S), gabung(D), gabung(Rs)
    beda = {e.id: float(gabung([u[e.j][0] - u[e.i][0] for u in U0])) for e in R.ele if abs(e.c) < 0.02}
    potong = {}
    for j in H.bidang:                                  # gaya potongan dan tegangan dinding tiap ragam
        P = [j.potongan(u, H.xy) for u in Uh]
        teg = gabung([j.tegangan(u) for u in Uh])
        potong[j.id] = {"teg": teg.tolist(), "potong": P[0] and [{"p": P[0][n]["p"], "q": P[0][n]["q"], **{q: float(gabung([p[n][q] for p in P])) for q in "NVM"}} for n in range(len(P[0]))]}
    Vt = float(gabung(np.array(V)))
    skala, statik = 1.0, None
    if massa and arah == "x":
        k = max(ragam, key=lambda r: r["mx"])
        Vs, rinci = geser_statik(R, p, atur, 2 * math.pi / k["w"], massa)
        statik = {"V": Vs, **rinci}
        if atur.get("skalakan", True) and Vt > 1e-9 and Vt < Vs:       # 7.9.1.4.1: gaya, bukan perpindahan
            skala = Vs / Vt
    kunci = list(H.reaksi(np.zeros((len(H.xy), 3)), np.zeros((len(H.xy), 3)), nol))
    S, Rs = S * skala, Rs * skala
    for q in potong.values():
        q["teg"] = (np.array(q["teg"]) * skala).tolist()
        for x in q["potong"] or []:
            for n in "NVM":
                x[n] *= skala
    h = {"bidang": potong, "titik": {k: U[i].tolist() for i, k in enumerate(R.idt)}, "batang": {},
         "reaksi": {k: Rs[i].tolist() for i, k in enumerate(kunci)}}
    for e, anak in zip(R.ele, H.anak):
        b = {"s": [], "N": [], "V": [], "M": [], "dx": [], "dy": []}
        for k in anak:
            c = H.ele[k]
            b["s"] += [c.x0, c.x0 + c.L]
            for nm, i in (("N", 0), ("V", 1), ("M", 2)):
                b[nm] += [float(S[k][i]), float(S[k][i + 3])]
            b["dx"] += [float(D[k][0]), float(D[k][2])]
            b["dy"] += [float(D[k][1]), float(D[k][3])]
        i = int(np.argmax(b["M"]))
        b["puncak"] = {"Mmaks": [b["s"][i], b["M"][i]], "Mmin": [0, 0]}
        h["batang"][e.id] = b
    ikut = sum(r["mx" if arah == "x" else "my"] for r in ragam)
    return {"set": h, "kurva": p, "V": Vt * skala, "Vt": Vt, "skala": skala, "statik": statik, "SaRagam": Sa, "beda": beda, "massaIkut": ikut,
            "gabung": atur.get("gabung", "CQC"), "arah": arah, "R": Rr, "Ie": Ie}
