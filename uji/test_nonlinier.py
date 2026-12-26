import math

import numpy as np
import pytest
from alat import bb, bt, model, umum

from pekerja import jalankan


def I(id, h, b, tf, tw):
    return {"id": id, "nama": id, "jenis": "I", "h": h, "b": b, "tw": tw, "tf": tf, "r": 0, "material": "B"}


def portal(metode, alfa=0, sendi=True, mpN=None, **atur):
    """Portal tugas Analisis Plastis (r = 9, s = 9): lambda_c = 1,9974 lentur murni, 1,7979 dengan N-M."""
    s = [{"pos": 0, "alfa": alfa}, {"pos": 1, "alfa": alfa}] if sendi else []
    if mpN:
        s = None
    b = []
    for i, j, p in ((1, 2, "AB"), (2, 3, "BC"), (3, 4, "BC"), (4, 5, "CD")):
        q = s if s is not None else [{"pos": 0, "Mp": mpN[p]}, {"pos": 1, "Mp": mpN[p]}]
        b.append((i, j, {"penampang": p, "sendi": q}))
    m = model([(0, 1.9, "jepit"), (0, 5.9), (3.5, 5.9), (7, 5.9), (7, 0, "jepit")], b,
              [I("AB", 350, 180, 14, 9), I("BC", 400, 200, 12, 8), I("CD", 400, 180, 12, 9)],
              kasus=[{"id": "G"}, {"id": "P"}],
              bebanTitik=[bt(2, fy=-440, kasus="G"), bt(4, fy=-540, kasus="G"), bt(2, fx=90, kasus="P"), bt(3, fy=-120, kasus="P")],
              analisis={"pushover": {"aktif": True, "tetap": "k:G", "dorong": "k:P", "titik": "N2", "arah": "x",
                                     "target": 150, "langkah": 100, "metode": metode, **atur}})
    m["material"] = [{**m["material"][0], "fy": 250}, *m["material"][1:]]
    return m


def test_portal_sendi_lentur_murni():
    from penampang import Penampang
    m = portal("sendi")
    mp = {p["id"]: Penampang(p, {"B": m["material"][0]}).Mp for p in m["penampang"]}
    h = jalankan(portal("sendi", mpN=mp))["pushover"]
    assert h["berhenti"] is None
    assert h["lamMaks"] == pytest.approx(1.9974, rel=1e-3)
    urut = []                                # sendi pada titik yang sama dihitung satu
    for u in h["urutan"]:
        s = h["sendi"][u["sendi"]]
        t = {("B1", 0): "A", ("B2", 1): "E", ("B3", 0): "E", ("B3", 1): "C", ("B4", 0): "C", ("B4", 1): "D"}[s["batang"], round(s["pos"])]
        if t not in urut:
            urut.append(t)
    assert urut == ["C", "A", "E", "D"]


def test_portal_serat_dengan_interaksi():
    h = jalankan(portal("serat", ndiv=6))["pushover"]
    assert h["berhenti"] is None
    assert h["lamMaks"] == pytest.approx(1.7977, rel=4e-3)


def test_portal_sendi_mp_tereduksi_gravitasi():
    """Mp(N) dari gaya aksial gravitasi: di antara lentur murni dan interaksi penuh."""
    h = jalankan(portal("sendi"))["pushover"]
    assert 1.79 < h["lamMaks"] < 1.90


@pytest.mark.parametrize("rasio", [0.3, 0.7])
def test_pdelta_kolom_kantilever(rasio):
    L, EI, H = 5.0, 20000.0, 10.0
    P = rasio * math.pi**2 * EI / 4 / L**2
    m = model([(0, 0, "jepit"), (0, L)], [(1, 2)], bebanTitik=[bt(2, fx=H, fy=-P)], analisis={"pdelta": {"aktif": True}})
    s = jalankan(m)["pdelta"]["k:DL"]
    k = math.sqrt(P / EI)
    assert max(map(abs, s["batang"]["B1"]["M"])) == pytest.approx(H * math.tan(k * L) / k, rel=5e-3)


def test_pdelta_melewati_tekuk():
    P = 1.3 * math.pi**2 * 20000 / 4 / 25
    m = model([(0, 0, "jepit"), (0, 5)], [(1, 2)], bebanTitik=[bt(2, fx=1, fy=-P)], analisis={"pdelta": {"aktif": True}})
    assert "tekuk" in jalankan(m)["galat"]["pdelta"]


def test_modal_balok_sederhana():
    m = model([(0, 0, "sendi"), (3, 0), (6, 0, "rol")], [(1, 2), (2, 3)], analisis={"modal": {"aktif": True, "jumlah": 4}})
    r = jalankan(m)["modal"]
    mb = 1e4 * 1e-6 * 78.5 / 9.80665
    w1 = (math.pi / 6) ** 2 * math.sqrt(20000 / mb)
    lentur = [x for x in r["ragam"] if x["my"] > 0.5]
    assert lentur[0]["w"] == pytest.approx(w1, rel=2e-3)
    assert r["beda"] < 1e-5


def sdof(**a):
    """Kolom kantilever tanpa massa sendiri dengan massa 20 ton di ujung."""
    m = model([(0, 0, "jepit"), (0, 4, "", {"massa": 20})], [(1, 2)], analisis={"modal": {"aktif": True, "jumlah": 1, "massaBatang": False}, **a})
    return m, 3 * 20000 / 4**3


def test_respons_spektrum_sdof():
    m, k = sdof(spektrum={"aktif": True, "Ss": 0.9, "S1": 0.4, "kelas": "SD", "R": 3, "Ie": 1, "arah": "x", "gabung": "SRSS"})
    h = jalankan(m)
    T = 2 * math.pi * math.sqrt(20 / k)
    assert h["modal"]["ragam"][0]["T"] == pytest.approx(T, rel=1e-6)
    s = h["spektrum"]
    fa, fv = 1.14, 1.9
    assert (s["kurva"]["Fa"], s["kurva"]["Fv"]) == pytest.approx((fa, fv))
    Sa = min(2 / 3 * fa * 0.9, 2 / 3 * fv * 0.4 / T) / 3
    assert s["Vt"] == pytest.approx(20 * Sa * 9.80665, rel=1e-6)
    assert s["set"]["batang"]["B1"]["M"][0] == pytest.approx(s["V"] * 4, rel=1e-6)


def newmark(k, m, xi, ag, dt, My=None, L=4.0):
    """Newmark percepatan rata-rata untuk SDOF, ditulis terpisah dari OpenSees."""
    w = math.sqrt(k / m)
    c = 2 * xi * m * w
    u = v = 0.0
    a = -ag[0]
    U = [0.0]
    ke = k + 2 * c / dt + 4 * m / dt**2
    for g in ag[1:]:
        p = -m * g + m * (4 * u / dt**2 + 4 * v / dt + a) + c * (2 * u / dt + v)
        un = p / ke
        vn = 2 * (un - u) / dt - v
        a = 4 * (un - u) / dt**2 - 4 * v / dt - a
        u, v = un, vn
        U.append(u)
    return np.array(U)


def test_riwayat_waktu_sdof():
    t = np.arange(0, 6, 0.01)
    ag = 0.3 * np.sin(2 * math.pi * 1.7 * t) * np.minimum(1, t)
    m, k = sdof(riwayat={"aktif": True, "data": ag.tolist(), "dt": 0.01, "skala": 1, "arah": "x", "redaman": 5, "metode": "elastik"})
    h = jalankan(m)
    assert not h["galat"], h["galat"]
    U = newmark(k, 20, 0.05, ag * 9.80665, 0.01) * 1000
    assert h["riwayat"]["maks"]["N2"][0] == pytest.approx(np.abs(U).max(), rel=5e-3)
    assert h["riwayat"]["Vmaks"] == pytest.approx(np.abs(U).max() / 1000 * k, rel=5e-3)


@pytest.mark.parametrize("dt,batas", [(0.01, 0.015), (0.001, 5e-3)])
def test_riwayat_waktu_sendi_membatasi_geser(dt, batas):
    t = np.arange(0, 5, 0.01)
    ag = 0.6 * np.sin(2 * math.pi * 1.0 * t)
    m, k = sdof(riwayat={"aktif": True, "data": ag.tolist(), "dt": 0.01, "dtHitung": dt, "arah": "x", "redaman": 5, "metode": "sendi"})
    m["batang"][0]["sendi"] = [{"pos": 0, "Mp": 120}]
    h = jalankan(m)
    assert not h["galat"], h["galat"]
    assert h["riwayat"]["berhenti"] is None and h["riwayat"]["t"][-1] == pytest.approx(4.99)
    M = [max(abs(x) for x in b["batang"]["B1"]["M"]) for b in h["riwayat"]["bingkai"]]
    assert max(M) == pytest.approx(120, rel=batas)
    assert max(s[1] for b in h["riwayat"]["bingkai"] for s in b["sendi"]) >= 1


def test_pushover_kolom_beton_serat():
    from test_penampang import MAT, kolom
    from penampang import Penampang
    m = model([(0, 0, "jepit"), (0, 3)], [(1, 2)], {**kolom(), "id": "P", "nama": "K1"}, kasus=[{"id": "G"}, {"id": "P"}],
              bebanTitik=[bt(2, fy=-800, kasus="G"), bt(2, fx=1, kasus="P")],
              analisis={"pushover": {"aktif": True, "tetap": "k:G", "dorong": "k:P", "titik": "N2", "target": 40, "langkah": 80, "metode": "serat"}})
    h = jalankan(m)
    assert not h["galat"], h["galat"]
    Mu = Penampang(kolom(), MAT).momen_kelengkungan(800)["Mu"]
    assert h["pushover"]["lamMaks"] * 3 == pytest.approx(Mu, rel=0.03)


def test_pola_dorong_otomatis():
    """Tanpa beban mendatar: gaya dorong berjumlah berat struktur, dan λ kurva sama dengan V/W."""
    from cek import periksa
    m = portal("sendi")
    m["analisis"]["pushover"]["dorong"] = "k:KOSONG"
    m["kasus"].append({"id": "KOSONG", "nama": "Hidup", "jenis": "hidup"})
    assert any("belum berisi beban" in d["pesan"] for d in periksa(m) if d["tingkat"] == "salah")
    for t in m["titik"]:
        t["massa"] = 5
    lam = {}
    for pola in ("auto-ragam", "auto-massa"):
        m["analisis"]["pushover"]["dorong"] = pola
        assert not [d for d in periksa(m) if d["tingkat"] == "salah"]
        h = jalankan(m)
        q = h["pushover"]
        k = q["langkah"][-1]
        geser = -sum(r[0] for r in k["reaksi"].values())
        assert not h["galat"] and q["gaya"][-1] == pytest.approx(geser, rel=1e-3) and max(q["gaya"]) > 0
        lam[pola] = q["lam"][-1]
    assert lam["auto-ragam"] == pytest.approx(lam["auto-massa"], rel=0.1)
