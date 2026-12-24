"""Desain elemen dibandingkan dengan contoh buku, rumus tertutup, dan hitungan tangan."""
import json
import math

import numpy as np
import pytest
from alat import BAJA, BETON, TUL, bb, bt, model

import d_baja
import d_beton
import d_kayu
from cek import periksa
from d_ringan import KanalC
from desain import desain
from pekerja import jalankan
from strip import bagi, faktor_tekuk

A992 = {"M": {"id": "M", "nama": "A992", "jenis": "baja", "E": 200000, "gamma": 78.5, "fy": 344.7, "fu": 448}}
INCI, KIP, KFT = 25.4, 4.44822, 1.355818


def W(d, b, tf, tw, k):
    return d_baja.Profil({"jenis": "I", "h": d * INCI, "b": b * INCI, "tw": tw * INCI, "tf": tf * INCI, "r": (k - tf) * INCI, "material": "M"}, A992)


# ------------------------------------------------------------------ baja: contoh desain AISC
def test_w18x50_lentur_dan_geser():
    """Contoh AISC F.1-1 sampai F.1-3 dan nilai Manual: phi Mp 379 kip-ft, Lp 5,83 ft, Lr 16,9 ft, phi Vn 192 kip."""
    s = W(18.0, 7.5, 0.57, 0.355, 0.972)
    M, _, r = s.lentur_kuat(1.0, 1.0)
    r = {q[0]: q[1] for q in r}
    assert 0.9e-6 * M / KFT == pytest.approx(379, rel=0.01)
    assert r["Lp"] / 0.3048 == pytest.approx(5.83, rel=0.015) and r["Lr"] / 0.3048 == pytest.approx(16.9, rel=0.02)
    assert 0.9e-6 * s.lentur_kuat(11.7 * 304.8, 1.01)[0] / KFT == pytest.approx(305, rel=0.015)
    assert 0.9e-6 * s.lentur_kuat(35 / 2 * 304.8, 1.30)[0] / KFT == pytest.approx(288, rel=0.02)
    phi, V, *_ = s.geser(False, 1e4)
    assert phi == 1.0 and V / 1e3 / KIP == pytest.approx(192, rel=0.01)


def test_w14x132_tekan():
    """Contoh AISC E.1A: KL = 30 ft terhadap sumbu lemah, phi Pn = 893 kip."""
    s = W(14.7, 14.7, 1.03, 0.645, 1.63)
    P, r = s.tekan(30 * 304.8, 30 * 304.8, 30 * 304.8)
    assert 0.9e-3 * P / KIP == pytest.approx(893, rel=0.015)


def test_pipa_dan_kotak_sesuai_rumus():
    p = d_baja.Profil({"jenis": "pipa", "d": 200, "t": 8, "material": "M"}, A992)
    Z = (200**3 - 184**3) / 6
    assert p.lentur_kuat(5000, 1)[0] == pytest.approx(344.7 * Z, rel=2e-3)
    k = d_baja.Profil({"jenis": "kotak", "b": 200, "h": 200, "t": 6, "material": "M"}, A992)
    lam = (200 - 18) / 6                                # sayap nonkompak: F7-2
    Mp, My = 344.7 * k.Zx, 344.7 * k.Sx
    assert k.lentur_kuat(3000, 1)[0] == pytest.approx(Mp - (Mp - My) * (3.57 * lam * math.sqrt(344.7 / 2e5) - 4), rel=1e-6)


def test_interaksi_h1():
    p = {"jenis": "I", "h": 300, "b": 300, "tw": 10, "tf": 15, "r": 18, "material": "M"}
    x = np.array([0, 2, 4.0])
    par = {"L": 4.0, "Kx": 1, "Ky": 1, "Lx": None, "Ly": None, "Lb": None, "Cb": 1, "U": None}
    h = d_baja.desain(p, A992, par, [("K", x, np.full(3, -900.0), np.zeros(3), np.array([100.0, 100, 100]))], True)
    c = {q["nama"]: q for q in h["cek"]}
    a, b = c["Tekan"]["rasio"], c["Lentur"]["rasio"]
    assert a > 0.2 and c["Kombinasi aksial dan lentur"]["rasio"] == pytest.approx(a + 8 / 9 * b)


def test_cross_h_didukung_dan_simetris():
    q = {"jenis": "I", "h": 400, "b": 200, "tw": 8, "tf": 13, "r": 16, "material": "M"}
    p = {"jenis": "desain", "bentuk": [q, {**q, "sudut": 90}]}
    s = d_baja.Profil(p, A992)
    assert s.lentur_kuat(4000, 1)[0] == pytest.approx(s.lentur_lemah(4000)[0], rel=1e-3)
    assert s.tekan(4000, 4000, 4000)[0] < 344.7 * s.A


# ------------------------------------------------------------------ baja ringan
def test_strip_hingga_pelat():
    """Koefisien tekuk pelat: 4,0 (dua sisi bertumpu) dan 0,425 (satu sisi bebas, panjang)."""
    acu = lambda b, t: math.pi**2 * 2e5 / 12 / 0.91 * (t / b)**2
    pelat = bagi([(0, 0), (100, 0)], 8)
    tumpu = [2, 4 * 8 + 2]                              # lendutan kedua tepi ditahan
    k = min(faktor_tekuk(pelat, 1.0, np.ones(9), a, tahan=tumpu) for a in np.linspace(80, 120, 9)) / acu(100, 1)
    assert k == pytest.approx(4.0, rel=5e-3)
    lentur = np.linspace(1, -1, 9)
    k = min(faktor_tekuk(pelat, 1.0, lentur, a, tahan=tumpu) for a in np.linspace(50, 90, 17)) / acu(100, 1)
    assert k == pytest.approx(23.9, rel=0.01)
    siku = bagi([(100, 0), (0, 0), (0, 100)], 8)        # siku sama kaki: tiap kaki sendi-bebas, k = 0,425 + (b/a)^2
    k = faktor_tekuk(siku, 1.0, np.ones(len(siku)), 1000) / acu(100, 1)
    assert k == pytest.approx(0.425 + 0.01, rel=0.03)


C200 = {"jenis": "C", "h": 200, "b": 75, "bibir": 20, "t": 2.0, "material": "R"}
RINGAN = {"id": "R", "nama": "G450", "jenis": "ringan", "E": 200000, "gamma": 78.5, "fy": 450, "fu": 480}


def test_sifat_kanal_c():
    s = KanalC(C200, RINGAN)
    H, B, D, t = 198, 73, 19, 2
    A = (H + 2 * B + 2 * D) * t
    assert s.A == pytest.approx(A)
    assert s.xc == pytest.approx(2 * t * (B * B / 2 + D * B) / A)
    assert s.Ix == pytest.approx(t * (H**3 / 12 + 2 * B * (H / 2)**2 + 2 * (D**3 / 12 + D * (H / 2 - D / 2)**2)))
    u = KanalC({**C200, "bibir": 2.0001 + 1e-6}, RINGAN)        # bibir nyaris nol: rumus kanal polos
    e0 = 3 * B * B / (6 * B + H)
    assert abs(u.xo) - u.xc == pytest.approx(e0, rel=0.05)
    Cw = t * B**3 * H**2 / 12 * (3 * B + 2 * H) / (6 * B + H)
    assert u.Cw == pytest.approx(Cw, rel=0.08)


@pytest.mark.parametrize("lentur", [False, True])
@pytest.mark.parametrize("h,b,d,t", [(200, 75, 20, 2.0), (150, 65, 20, 2.3), (100, 50, 15, 1.2)])
def test_distorsi_rumus_tertutup_vs_strip(lentur, h, b, d, t):
    s = KanalC({**C200, "h": h, "b": b, "bibir": d, "t": t}, RINGAN)
    f, Lcr = s.distorsi(lentur)
    p = bagi(s.titik, 5)
    teg = p[:, 1] / (s.h / 2) if lentur else np.ones(len(p))
    g = min(faktor_tekuk(p, t, teg, a) for a in np.linspace(0.6 * Lcr, 1.6 * Lcr, 11))
    assert f == pytest.approx(g, rel=0.20)


def test_mutu_g550_tipis_diturunkan():
    g = {**RINGAN, "fy": 550, "fu": 550}
    assert KanalC({**C200, "h": 75, "b": 35, "bibir": 8, "t": 0.75}, g).fy == pytest.approx(495)
    assert KanalC({**C200, "h": 75, "b": 35, "bibir": 8, "t": 0.55}, g).fy == pytest.approx(410)
    assert KanalC({**C200, "h": 75, "b": 35, "bibir": 8, "t": 1.0}, g).fy == 550


# ------------------------------------------------------------------ beton
ATUR = {"selimut": 40, "d": 19, "ds": 10, "kaki": 2, "fy": 420, "fyt": 420}


def test_balok_tulangan_tunggal():
    q = d_beton.Balok(300, 500, 25, 420, ATUR)
    As, d = 3 * math.pi * 19**2 / 4, 500 - 40 - 10 - 9.5
    a = As * 420 / (0.85 * 25 * 300)
    M, et, phi = q.kuat(3)
    assert phi == 0.9 and M == pytest.approx(0.9 * As * 420 * (d - a / 2)) and q.perlapis == 5
    assert q.pilih(M / 1e6 * 0.999) == 3 and q.pilih(M / 1e6 * 1.01) == 4


def _x(*M, N=0.0, V=0.0):
    x = np.linspace(0, 6, 25)
    return x, np.full(25, N), np.interp(x, [0, 6], [V, -V]), np.interp(x, np.linspace(0, 6, len(M)), M)


def test_sengkang_balok():
    p, m = {"jenis": "persegi", "b": 300, "h": 500, "material": "C"}, BETON
    h = d_beton.balok(p, m, ATUR, 6.0, [("K", *_x(0, 150, 0, V=180.0))])
    d = 440.5
    Vc = 0.17 * 5 * 300 * d
    Vs = 180e3 / 0.75 - Vc
    s = min(2 * math.pi * 25 * 420 * d / Vs, d / 2)
    assert dict(h["tulangan"]["sengkang"])["tumpuan"] == f"2D10-{math.floor(s / 25) * 25}"
    assert h["status"] == "aman"


def test_kolom_dipilih_dan_batas_pm():
    par = {"L": 3.5, "Kx": 1, "Ky": 1, "Lx": None, "Ly": None, "jenis": "kolom"}
    mat = {m["id"]: m for m in (BETON, TUL)}
    p = {"jenis": "persegi", "b": 400, "h": 400, "material": "C"}
    for P, M in ((1500, 60), (1200, 220), (150, 150)):
        h = d_beton.desain(p, mat, par, [("K", *_x(-M, M, N=-P, V=40.0))], True, False, {"selimut": 40}, True)
        assert h["rasio"] <= 1.0 and 1.0 <= h["tulangan"]["rho"] <= 4.0
        # hitungan tangan: periksa kembali titik (P, M) dengan kesetimbangan regangan
        s = d_beton.Penampang({"jenis": "desain", "bentuk": h["tulangan"]["bentuk"]}, mat)
        r = [q for q in s.interaksi(60)["positif"]]
        dekat = [(a, b) for a, b in zip(r, r[1:]) if (a[2] - P) * (b[2] - P) <= 0 and a[2] != b[2]]
        assert max(max(a[3], b[3]) for a, b in dekat) >= M * 0.999
    h = d_beton.desain(p, mat, par, [("K", *_x(-300, 900, N=-3000, V=40.0))], True, False, {"selimut": 40}, True)
    assert h["status"] == "gagal"


def test_pembesaran_momen_kolom_langsing():
    par = {"L": 8.0, "Kx": 1, "Ky": 1, "Lx": None, "Ly": None, "jenis": "kolom"}
    mat = {m["id"]: m for m in (BETON, TUL)}
    p = {"jenis": "persegi", "b": 400, "h": 400, "material": "C"}
    h = d_beton.desain(p, mat, par, [("K", *_x(50, 50, N=-600, V=5.0))], False, False, {}, True)
    Pc = math.pi**2 * 0.25 * 23500 * 400**4 / 12 / 8000**2 / 1e3
    c = next(q for q in h["cek"] if q["nama"].startswith("Aksial"))
    assert dict((r[0], r[1]) for r in c["rinci"])["Pembesaran δ"] == pytest.approx(1 / (1 - 600 / 0.75 / Pc), rel=2e-3)


# ------------------------------------------------------------------ kayu
KAYU = {"id": "K", "nama": "Kayu E15", "jenis": "kayu", "mutu": "E15", "E": 15000, "gamma": 7}


def test_kayu_balok_hitungan_tangan():
    p = {"jenis": "persegi", "b": 80, "h": 200, "material": "K"}
    par = {"L": 4.0, "Kx": 1, "Ky": 1, "Lx": None, "Ly": None, "Lb": None, "Cb": None, "U": None}
    x = np.linspace(0, 4, 33)
    h = d_kayu.desain(p, {"K": KAYU}, par, [("K", x, 0 * x, 10 - 5 * x, 10 * x - 2.5 * x * x)], True, False, {}, {"K": 0.8})
    c = {q["nama"]: q for q in h["cek"]}
    Fbs = 13.8 * 2.54 * 0.85 * 0.8
    q = 4000 / 200
    RB = math.sqrt(1.84 * 4000 * 200 / 6400)
    FbE = 1.2 * 7500 * 1.76 * 0.85 / RB**2
    a = (1 + FbE / Fbs) / 1.9
    CL = a - math.sqrt(a * a - FbE / Fbs / 0.95)
    assert q > 14.3 and c["Lentur"]["kuat"] == pytest.approx(Fbs * CL)
    assert c["Lentur"]["perlu"] == pytest.approx(10e6 / (80 * 200**2 / 6))
    assert c["Geser"]["perlu"] == pytest.approx(1.5 * 10e3 / 16000) and c["Geser"]["kuat"] == pytest.approx(1.62 * 2.88 * 0.75 * 0.8)


def test_kayu_kolom_cp():
    p = {"jenis": "persegi", "b": 100, "h": 100, "material": "K"}
    par = {"L": 3.0, "Kx": 1, "Ky": 1, "Lx": None, "Ly": None, "Lb": None, "Cb": None, "U": None}
    x = np.linspace(0, 3, 5)
    h = d_kayu.desain(p, {"K": KAYU}, par, [("K", x, 0 * x - 50, 0 * x, 0 * x)], True, False, {}, {"K": 1.0})
    F, E = 12.2 * 2.40 * 0.9, 0.822 * 7500 * 1.76 * 0.85 / 900
    a = (1 + E / F) / 1.6
    c = {q["nama"]: q for q in h["cek"]}
    assert c["Tekan"]["kuat"] == pytest.approx(F * (a - math.sqrt(a * a - E / F / 0.8)))


# ------------------------------------------------------------------ pengatur dan pemeriksa model
def balok_menerus(**k):
    m = model([(0, 0, "sendi"), (3, 0), (6, 0, "rol"), (12, 0, "rol")], [(1, 2), (3, 2), (3, 4)],
              {"id": "P", "nama": "WF", "jenis": "I", "h": 300, "b": 150, "tw": 6.5, "tf": 9, "r": 13, "material": "B"},
              kasus=[{"id": "DL", "nama": "D", "jenis": "mati"}, {"id": "LL", "nama": "L", "jenis": "hidup"}],
              kombinasi=[{"id": "K1", "nama": "U", "faktor": {"DL": 1.2, "LL": 1.6}}],
              bebanBatang=[bb(i, "merata", k, arah="Y", q1=-q) for i in (1, 2, 3) for k, q in (("DL", 5), ("LL", 4))], **k)
    return m


def test_batang_terpisah_titik_bantu_disatukan():
    m = balok_menerus()
    h = json.loads(json.dumps(jalankan(m)))
    d = desain(m, h, [{"nama": "WF 200", "jenis": "I", "h": 200, "b": 100, "tw": 5.5, "tf": 8, "r": 11}, {"nama": "WF 400", "jenis": "I", "h": 400, "b": 200, "tw": 8, "tf": 13, "r": 16}])
    a = d["batang"]["B1"]
    assert a["fisik"] == ["B1", "B2"] and d["batang"]["B2"] == {"ikut": "B1"} and a["L"] == pytest.approx(6)
    c = {q["nama"]: q for q in a["cek"]}
    s = h["linear"]["c:K1"]["batang"]
    assert c["Geser"]["perlu"] == pytest.approx(max(abs(v) for b in ("B1", "B2") for v in s[b]["V"]))
    # lendutan beban hidup dua bentang sama: 1/185 (tepatnya 0,00541) q L^4 / EI
    EI = 200000 * a_I(m) * 1e-9
    assert c["Lendutan beban hidup"]["perlu"] == pytest.approx(0.005416 * 4 * 6**4 / EI * 1000, rel=0.01)
    assert d["usul"]["P"]["nama"] in ("WF 200", "WF 400") and d["usul"]["P"]["rasio"] <= 1


def a_I(m):
    from penampang import Penampang
    return Penampang(m["penampang"][0], {x["id"]: x for x in m["material"]}).I


def test_desain_tanpa_kombinasi():
    m = balok_menerus()
    m["kombinasi"] = []
    with pytest.raises(Exception, match="kombinasi"):
        desain(m, jalankan(m))


def test_pegas_miring_dan_beban_bersudut():
    m = model([(0, 0, "sendi"), (4, 0, "", {"pegas": {"k": 5000, "sudut": 30}})], [(1, 2)],
              bebanBatang=[bb(1, "titik", arah="S", sudut=-25, a=0.5, p=20)])
    h = jalankan(m)
    assert h["cek"]["beda"] < 1e-8 and h["cek"]["seimbang"] < 1e-9
    r = h["linear"]["k:DL"]["reaksi"]
    assert r["N2"][0] / r["N2"][1] == pytest.approx(-math.tan(math.radians(30)))
    assert r["N1"][1] + r["N2"][1] == pytest.approx(20 * math.cos(math.radians(25)))
    assert r["N1"][0] + r["N2"][0] == pytest.approx(20 * math.sin(math.radians(25)))


def test_cek_model():
    def tk(m):
        return [(d["tingkat"], d["pesan"]) for d in periksa(m)]
    m = balok_menerus()
    assert not [d for d in tk(m) if d[0] == "salah"]
    m["titik"][0]["tumpuan"] = "rol"
    assert any("tidak stabil" in p for _, p in tk(m))
    m = balok_menerus()
    m["batang"].append({"id": "B9", "i": "N2", "j": "N1", "penampang": "P"})
    assert any("tempat yang sama" in p for _, p in tk(m))
    m = balok_menerus()
    m["titik"] += [{"id": "N8", "x": 2, "y": -1}, {"id": "N9", "x": 2, "y": 1}]
    m["batang"].append({"id": "B9", "i": "N8", "j": "N9", "penampang": "P"})
    d = tk(m)
    assert any("bersilangan" in p for _, p in d) and any("tidak terhubung" in p for _, p in d)
    assert tk(model([], []))[0][0] == "salah"
