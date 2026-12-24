"""Pengatur desain elemen: menyatukan batang segaris, mengumpulkan gaya kombinasi, dan memilih peraturan."""

import numpy as np

import d_baja
import d_beton
import d_kayu
import d_dinding
import d_gempa
import d_ringan
import d_sambungan
import gabung
from d_umum import TidakDidukung, segarkan
from penampang import Galat
from rangka import Rangka

SNI = {"baja": "SNI 1729:2020", "beton": "SNI 2847:2019", "kayu": "SNI 7973:2013", "ringan": "SNI 7971:2013"}


def batang_fisik(R):
    """Gabungkan batang segaris berpenampang sama yang hanya dipisah titik bantu.

    Hasil: daftar [(indeks batang, searah?)], berurutan sepanjang batang fisik."""
    m = R.m["batang"]
    di = {}
    for n, e in enumerate(R.ele):
        di.setdefault(e.i, []).append(n)
        di.setdefault(e.j, []).append(n)
    bidang = {i for j in R.bidang for s in j.sel for i in s}

    def lanjut(n, titik):
        if len(di[titik]) != 2 or titik in bidang or R.jepit[titik].any() or R.pegas[titik].any() or R.pegasK[titik] > 0:
            return None
        o = next(k for k in di[titik] if k != n)
        a, b = R.ele[n], R.ele[o]
        if m[n]["penampang"] != m[o]["penampang"] or bool(m[n].get("putar")) != bool(m[o].get("putar")):
            return None
        if abs(a.c * b.s - a.s * b.c) > 1e-4:
            return None
        for e in (a, b):
            if (e.i == titik and e.ri) or (e.j == titik and e.rj):
                return None
        return o
    sudah, hasil = set(), []
    for n in range(len(R.ele)):
        if n in sudah:
            continue
        awal, t, lihat = n, R.ele[n].i, {n}
        while (o := lanjut(awal, t)) is not None and o not in lihat:
            lihat.add(o)
            awal, t = o, R.ele[o].j if R.ele[o].i == t else R.ele[o].i
        rantai, k = [], awal
        while k is not None and k not in sudah:
            e = R.ele[k]
            searah = e.i == t
            rantai.append((k, searah))
            sudah.add(k)
            t = e.j if searah else e.i
            k = lanjut(k, t)
        # urutan baku: mendatar dari kiri ke kanan, tegak dari bawah ke atas. Tanpa ini 'atas' dan
        # 'bawah' tertukar untuk balok yang digambar dari kanan ke kiri.
        e, searah = R.ele[rantai[0][0]], rantai[0][1]
        c, s = (e.c, e.s) if searah else (-e.c, -e.s)
        if c < -1e-6 or (abs(c) <= 1e-6 and s < 0):
            rantai = [(k, not a) for k, a in reversed(rantai)]
        hasil.append(rantai)
    return hasil


def gaya_fisik(R, rantai, s):
    """Gabungan x, N, V, M, dan perpindahan sepanjang batang fisik dari satu set hasil."""
    X, N, V, M, U = [], [], [], [], []
    x0 = 0.0
    for n, searah in rantai:
        e = R.ele[n]
        b = s["batang"][e.id]
        x, a, v, k = (np.array(b[q], float) for q in ("s", "N", "V", "M"))
        u = np.column_stack([b["dx"], b["dy"]])
        p = b.get("puncak")
        if p:                                           # momen puncak ikut dibaca
            for xs, ms in (p["Mmaks"], p["Mmin"]):
                i = int(np.searchsorted(x, xs))
                a, v = np.insert(a, i, np.interp(xs, x, a)), np.insert(v, i, np.interp(xs, x, v))
                u = np.insert(u, i, [np.interp(xs, x, u[:, 0]), np.interp(xs, x, u[:, 1])], axis=0)
                x, k = np.insert(x, i, xs), np.insert(k, i, ms)
        if not searah:                                  # dibalik: tanda V dan M mengikuti sumbu lokal baru
            x, a, v, k, u = (e.L - x)[::-1], a[::-1], v[::-1], -k[::-1], u[::-1]
        X.append(x0 + x)
        N.append(a)
        V.append(v)
        M.append(k)
        U.append(u)
        x0 += e.L
    return np.concatenate(X), np.concatenate(N), np.concatenate(V), np.concatenate(M), np.vstack(U), x0


def selubung_gaya(gaya, n=33):
    """Rentang N, V, M semua kombinasi sepanjang batang fisik, untuk digambar di laporan."""
    L = float(gaya[0][1][-1])
    x = np.linspace(0, L, n)
    h = {"x": x.tolist()}
    for i, q in ((2, "N"), (3, "V"), (4, "M")):
        d = np.array([np.interp(x, g[1], g[i]) for g in gaya])
        h[q + "maks"], h[q + "min"] = d.max(axis=0).tolist(), d.min(axis=0).tolist()
    return h


def efek_waktu(m, c):
    """Faktor efek waktu lambda kayu dari jenis beban di dalam kombinasi."""
    j = {k["id"]: k.get("jenis") for k in m["kasus"]}
    ada = {j.get(i) for i, f in c["faktor"].items() if f}
    if gabung.faktor_rs(c):
        return 1.0
    return 1.0 if ada & {"angin", "gempa"} else 0.8 if "hidup" in ada else 0.6


def lendutan(R, m, rantai, hasil, atur, ujung_bebas):
    """Lendutan relatif terhadap garis hubung kedua ujung, untuk beban layan."""
    kas = {k["id"]: k.get("jenis") for k in m["kasus"]}
    e = R.ele[rantai[0][0]]
    n = np.array([-e.s, e.c])
    hidup = [k for k, j in kas.items() if j == "hidup"]
    mati = [k for k, j in kas.items() if j == "mati"]
    cek = []
    for nama, d, batas in (("Lendutan beban hidup", hidup, atur.get("lendutHidup", 360)), ("Lendutan beban total", mati + hidup, atur.get("lendutTotal", 240))):
        d = [k for k in d if "k:" + k in hasil["linear"]]
        if not d or not batas:
            continue
        y = 0.0
        for k in d:
            x, *_, U, L = gaya_fisik(R, rantai, hasil["linear"]["k:" + k])
            y = y + U @ n
        if ujung_bebas:                                 # kantilever: terhadap ujung yang ditahan
            if ujung_bebas == 1:
                x, y = (L - x)[::-1], y[::-1]
            d_, bentang = float(np.abs(y - y[0]).max()) * 1000, 2 * L
        else:
            d_, bentang = float(np.abs(y - (y[0] + (y[-1] - y[0]) * x / L)).max()) * 1000, L
        izin = bentang * 1000 / batas
        cek.append({"nama": nama, "pasal": "batas layan", "perlu": d_, "kuat": izin, "satuan": "mm", "komb": "beban layan",
                    "rasio": min(99.0, d_ / izin), "rinci": [["Batas", 0, f"{'2L' if ujung_bebas else 'L'}/{batas:g}"]]})
    return cek


def jenis_desain(p, mat):
    ids = {b.get("material") for b in p["bentuk"]} - {"lubang"} if p["jenis"] == "desain" else {p.get("material")}
    j = {mat[i]["jenis"] for i in ids if i in mat}
    if "beton" in j:
        return "beton"
    for k in ("ringan", "kayu", "baja"):
        if k in j:
            return k
    raise TidakDidukung("Material penampang ini tidak dikenali modul desain.")


def desain(m, hasil, usulan=None):
    """Desain semua batang. usulan: daftar profil baja untuk dicarikan yang paling ringan."""
    komb = m.get("kombinasi") or []
    if not komb:
        raise Galat("Desain memerlukan kombinasi beban terfaktor. Buat di Define > Kombinasi, lalu jalankan analisis lagi.")
    if any("c:" + c["id"] not in hasil["linear"] for c in komb):
        raise Galat("Kombinasi berubah sejak analisis terakhir. Jalankan analisis lagi.")
    R = Rangka(m)
    atur = m.get("desain") or {}
    if gabung.dipakai(m) and "spektrum" not in hasil:
        raise Galat("Kombinasi memuat respons spektrum, tetapi hasilnya tidak ada. Periksa Pengaturan analisis, lalu jalankan analisis lagi.")
    pd = hasil.get("pdelta")
    spek = (hasil.get("spektrum") or {}).get("set")
    semua = {}                                          # kombinasi -> daftar (nama, set gaya)
    for c in komb:
        k = "c:" + c["id"]
        semua[k] = gabung.varian(R, c["nama"], (pd or {}).get(k) or hasil["linear"][k], spek)
    efek = {nama: efek_waktu(m, c) for c in komb for nama, _ in semua["c:" + c["id"]]}
    out, kelompok, daftar = {}, {}, []
    for rantai in batang_fisik(R):
        b0 = m["batang"][rantai[0][0]]
        ids = [R.ele[n].id for n, _ in rantai]
        p = R.dpen[b0["penampang"]]
        d = b0.get("desain") or {}
        L = sum(R.ele[n].L for n, _ in rantai)
        par = {"L": L, "Kx": float(d.get("Kx") or 1), "Ky": float(d.get("Ky") or 1), **{k: float(d[k]) if d.get(k) else None for k in ("Lx", "Ly", "Lb", "Cb", "U")}, "jenis": d.get("jenis")}
        lengkung = b0.get("lengkung")
        if lengkung:                                    # segmen lengkung: panjang tekuk bawaan = panjang busur
            busur = sum(e.L for e, b in zip(R.ele, m["batang"]) if b.get("lengkung") == lengkung)
            for k in ("Lx", "Ly", "Lb"):
                par[k] = par[k] or busur
        gaya, pakai_pd = [], bool(pd)
        for c in komb:
            k = "c:" + c["id"]
            pakai_pd = pakai_pd and k in pd
            for nama, s in semua[k]:
                x, N, V, M, _, _ = gaya_fisik(R, rantai, s)
                gaya.append((nama, x, N, V, M))
        putar, tegak = bool(b0.get("putar")), abs(R.ele[rantai[0][0]].s) > 0.7
        try:
            j = jenis_desain(p, R.mat)
            h = _satu(j, p, R.mat, par, gaya, pakai_pd, putar, atur, tegak, efek)
            h["gaya"], h["tegak"] = selubung_gaya(gaya), tegak
            if pd and not pakai_pd:
                h["catatan"].append("Sebagian kombinasi tidak mempunyai hasil P-Delta, jadi dipakai hasil linear.")
            daftar.append({"h": h, "p": p, "rantai": rantai, "par": par, "gaya": gaya, "tegak": tegak, "putar": putar, "tambah": [],
                           "pdelta": pakai_pd, "ids": ids, "rangka": any(b.get("lepasI") and b.get("lepasJ") for b in (m["batang"][n] for n, _ in rantai))})
            if lengkung:
                h["catatan"].append(f"Batang lengkung didesain per segmen lurus. Panjang tekuk bawaannya sepanjang busur, {busur:.1f} m. Isi sendiri kalau ada pengekang. Lendutan tidak diperiksa.")
            if not tegak and not lengkung:
                a, z = R.ele[rantai[0][0]], R.ele[rantai[-1][0]]
                t0, t1 = (a.i if rantai[0][1] else a.j), (z.j if rantai[-1][1] else z.i)
                bebas = [sum(t in (e.i, e.j) for e in R.ele) == 1 and not R.jepit[t].any() and not R.pegas[t].any() for t in (t0, t1)]
                tambah = lendutan(R, m, rantai, hasil, atur, 1 if bebas[0] and not bebas[1] else 2 if bebas[1] and not bebas[0] else 0)
                daftar[-1]["tambah"] = tambah
            if usulan and j == "baja" and p["jenis"] == "I":
                kelompok.setdefault(p["id"], []).append((par, gaya, pakai_pd, putar))
        except TidakDidukung as g:
            h = {"jenis": "-", "rasio": None, "status": "tidak", "cek": [], "catatan": [str(g)], "data": []}
        h["sni"], h["fisik"], h["L"], h["par"] = SNI.get(h["jenis"], ""), ids, L, {k: par[k] for k in ("Kx", "Ky", "Lx", "Ly", "Lb", "Cb")}
        for i in ids:
            out[i] = h if i == ids[0] else {"ikut": ids[0]}
    grav = {k["id"]: 1.2 if k.get("jenis") == "mati" else 1.0 for k in m["kasus"] if k.get("jenis") in ("mati", "hidup")}
    d_gempa.terapkan(R, m, daftar, hasil, atur, grav)
    d_sambungan.semua(R, m, daftar, atur)
    for d in daftar:
        segarkan(d["h"], d["tambah"])
    dinding = d_dinding.semua(R, semua, atur)
    r = [h["rasio"] for h in out.values() if h.get("rasio") is not None]
    r += [h["rasio"] for h in dinding.values() if h["rasio"] is not None]
    jawab = {"batang": out, "bidang": dinding, "simpangan": d_gempa.simpangan(R, m, hasil, atur), "sistem": atur.get("sistem") or "biasa", "pdelta": bool(pd), "terbesar": max(r, default=None),
             "gagal": [i for h in out.values() if h.get("status") == "gagal" for i in h["fisik"]],
             "tidak": [i for h in out.values() if h.get("status") == "tidak" for i in h["fisik"]]}
    if usulan:
        jawab["usul"] = _usul(R, kelompok, usulan)
    return jawab


def _satu(j, p, mat, par, gaya, pdelta, putar, atur, tegak, efek):
    if j == "baja":
        return d_baja.desain(p, mat, par, gaya, pdelta, putar)
    if j == "ringan":
        return d_ringan.desain(p, mat, par, gaya, pdelta, putar)
    if j == "kayu":
        return d_kayu.desain(p, mat, par, gaya, pdelta, putar, atur, efek)
    return d_beton.desain(p, mat, par, gaya, pdelta, putar, atur, tegak)


def _usul(R, kelompok, daftar):
    """Profil paling ringan yang aman untuk semua batang berpenampang sama, dengan gaya dalam tetap."""
    hasil = {}
    for pid, isi in kelompok.items():
        lama = R.dpen[pid]
        calon = []
        for q in daftar:
            p = {**q, "id": pid, "material": lama["material"]}
            calon.append((2 * q["b"] * q["tf"] + (q["h"] - 2 * q["tf"]) * q["tw"], p))
        for A, p in sorted(calon, key=lambda z: z[0]):
            try:
                r = max(d_baja.desain(p, R.mat, *x)["rasio"] for x in isi)
            except TidakDidukung:
                continue
            if r <= 1.0:
                hasil[pid] = {"nama": p["nama"], "rasio": r, "sama": p["nama"] == lama.get("nama")}
                break
        else:
            hasil[pid] = {"nama": None}
    return hasil


