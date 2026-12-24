import math

import openseespy.opensees as ops
import pytest
from alat import BAJA, BETON, TUL

from penampang import Galat, Penampang, mander

MAT = {m["id"]: m for m in (BAJA, BETON, TUL)}
# h, b, tw, tf, r, berat batang 12 m (tabel pemasok yang dilampirkan pengguna)
PROFIL = [(150, 75, 5, 7, 8, 168), (198, 99, 4.5, 7, 11, 218), (200, 100, 5.5, 8, 11, 256), (248, 124, 5, 8, 12, 308),
          (250, 125, 6, 9, 12, 355), (298, 149, 5.5, 8, 13, 384), (300, 150, 6.5, 9, 13, 440), (346, 174, 6, 9, 14, 497),
          (350, 175, 7, 11, 14, 595), (396, 199, 7, 11, 16, 679), (400, 200, 8, 13, 16, 792), (450, 200, 9, 14, 18, 912),
          (500, 200, 10, 16, 20, 1075), (588, 300, 12, 20, 28, 1812), (600, 200, 11, 17, 22, 1272), (700, 300, 13, 24, 28, 2220),
          (800, 300, 14, 26, 28, 2520), (900, 300, 16, 28, 28, 2916), (100, 100, 6, 8, 10, 206), (125, 125, 6.5, 9, 10, 286),
          (150, 150, 7, 10, 11, 378), (200, 200, 8, 12, 13, 599), (250, 250, 9, 14, 16, 869), (300, 300, 10, 15, 18, 1128),
          (350, 350, 12, 19, 20, 1644), (400, 400, 13, 21, 22, 2064)]


def I(h, b, tw, tf, r=0, **k):
    return {"jenis": "I", "h": h, "b": b, "tw": tw, "tf": tf, "r": r, "material": "B", **k}


@pytest.mark.parametrize("p", PROFIL)
def test_berat_profil(p):
    q = Penampang(I(*p[:5]), MAT)
    assert q.A * 1e-6 * 7850 * 12 == pytest.approx(p[5], rel=0.008)


def test_sifat_wf_tanpa_fillet():
    h, b, tw, tf = 400, 200, 8, 13
    q = Penampang(I(h, b, tw, tf), MAT)
    w = h - 2 * tf
    assert q.I == pytest.approx((b * h**3 - (b - tw) * w**3) / 12, rel=1e-6)
    assert q.Z == pytest.approx(b * tf * (h - tf) + tw * w * w / 4, rel=1e-4)
    l = Penampang(I(h, b, tw, tf), MAT, putar=True)
    assert l.I == pytest.approx((2 * tf * b**3 + w * tw**3) / 12, rel=1e-6)
    assert l.Z == pytest.approx(tf * b * b / 2 + w * tw * tw / 4, rel=1e-3)


def test_wf400_dengan_fillet_sesuai_jis():
    q = Penampang(I(400, 200, 8, 13, 16), MAT)
    assert q.A == pytest.approx(8412, rel=0.002) and q.I == pytest.approx(23700e4, rel=0.005)


def test_cross_h_tidak_dihitung_dobel():
    b = [I(400, 200, 8, 13), I(400, 200, 8, 13, sudut=90)]
    q = Penampang({"jenis": "desain", "bentuk": b}, MAT)
    assert q.A == pytest.approx(16320, rel=1e-6)
    assert q.I == pytest.approx(24699.76e4, rel=1e-5)
    assert q.Mp == pytest.approx(388.0 * 240 / 250, rel=1e-3)
    m = q.momen_kelengkungan()
    assert m["Mu"] == pytest.approx(q.Mp, rel=0.01)


def test_mp_n_wf():
    q = Penampang(I(400, 200, 8, 13), MAT)
    N = 500.0                                # garis netral masih di badan
    y = N * 1e3 / (2 * 240 * 8)
    assert q.kuat_momen(N) == pytest.approx((q.Z * 240 - 240 * 8 * y * y) / 1e6, rel=1e-3)


def kolom(b=400, d=22, jaket=False):
    c = b / 2 - 60
    t = [{"jenis": "tulangan", "x": x, "y": y, "d": d, "material": "T"} for x in (-c, 0, c) for y in (-c, 0, c) if x or y]
    return {"jenis": "desain", "bentuk": [{"jenis": "persegi", "b": b, "h": b, "material": "C"}, *t]}


def test_interaksi_beton_hitungan_tangan():
    q = Penampang(kolom(), MAT)
    As, Ag = 8 * math.pi * 121, 160000
    r = q.interaksi()["positif"]
    assert r[0][0] == pytest.approx((0.85 * 25 * (Ag - As) + 420 * As) / 1e3, rel=1e-4)
    assert r[-1][0] == pytest.approx(-420 * As / 1e3, rel=1e-6)
    assert abs(r[0][1]) < 0.1
    # satu titik diperiksa manual: c dari hasil dicari dengan hitungan lapis tulangan
    a1 = math.pi * 121

    def tangan(c):
        a = 0.85 * c
        P, M = 0.85 * 25 * 400 * a, 0.85 * 25 * 400 * a * (200 - a / 2)
        for d, n in ((60, 3), (200, 2), (340, 3)):
            f = max(-420, min(420, 600 * (c - d) / c)) - (0.85 * 25 if d < a else 0)
            P, M = P + f * n * a1, M + f * n * a1 * (200 - d)
        return P / 1e3, M / 1e6
    for c in (320, 200, 120):
        P, M = tangan(c)
        dekat = [(u, v) for u, v in zip(r, r[1:]) if (u[0] - P) * (v[0] - P) <= 0][0]
        z = (P - dekat[0][0]) / (dekat[1][0] - dekat[0][0])
        assert dekat[0][1] + z * (dekat[1][1] - dekat[0][1]) == pytest.approx(M, rel=0.01)


def mk_opensees(q, N, kap, geser=None):
    """Momen pada kelengkungan tertentu dari penampang fiber OpenSees."""
    ops.wipe(); ops.model("basic", "-ndm", 2, "-ndf", 3)
    ops.node(1, 0, 0); ops.node(2, 0, 0); ops.fix(1, 1, 1, 1); ops.fix(2, 0, 1, 0)
    ops.uniaxialMaterial("Concrete01", 1, -25.0, -0.002, -5.0, -0.006)
    ops.uniaxialMaterial("Steel01", 2, 420.0, 2e5, 1e-9)
    ops.section("Fiber", 1)
    for y, _, A, m, _ in q.lapis:
        ops.fiber(y - q.yc, 0.0, A, 1 if m == "C" else 2)
    ops.element("zeroLengthSection", 1, 1, 2, 1)
    ops.timeSeries("Constant", 1); ops.pattern("Plain", 1, 1); ops.load(2, -N * 1e3, 0, 0)
    ops.system("BandGeneral"); ops.numberer("Plain"); ops.constraints("Plain")
    ops.test("NormUnbalance", 1.0, 100); ops.algorithm("Newton")
    ops.integrator("LoadControl", 0.0); ops.analysis("Static"); assert ops.analyze(1) == 0
    ops.timeSeries("Linear", 2); ops.pattern("Plain", 2, 2); ops.load(2, 0, 0, 1.0)
    ops.integrator("DisplacementControl", 2, 3, kap / 100); assert ops.analyze(100) == 0
    M = ops.getTime() / 1e6
    ops.wipe()
    return M


@pytest.mark.parametrize("N", [0.0, 800.0])
def test_momen_kelengkungan_sama_dengan_opensees(N):
    import numpy as np
    q = Penampang(kolom(), MAT)
    h = q.momen_kelengkungan(N)
    for k in (0.004, 0.012, 0.03):
        assert np.interp(k, h["kap"], h["M"]) == pytest.approx(mk_opensees(q, N, k / 1000), rel=0.01)


def jaket(P0_tahap=2):
    lama = {**BETON, "id": "CL", "fc": 18, "E": 19900}
    b = [{"jenis": "persegi", "b": 500, "h": 500, "material": "C", "tahap": P0_tahap},
         {"jenis": "persegi", "b": 300, "h": 300, "material": "CL", "tahap": 1}]
    b += [{"jenis": "tulangan", "x": x, "y": y, "d": 16, "material": "T", "tahap": 1} for x in (-100, 100) for y in (-100, 100)]
    b += [{"jenis": "tulangan", "x": x, "y": y, "d": 19, "material": "T", "tahap": P0_tahap} for x in (-200, 0, 200) for y in (-200, 0, 200) if x or y]
    return Penampang({"jenis": "desain", "bentuk": b}, {**MAT, "CL": lama})


def test_jacketing():
    q = jaket()
    assert q.A == pytest.approx(250000)
    assert q.EA == pytest.approx((160000 * 23500 + 90000 * 19900) / 1e3, rel=1e-6)
    biasa, awal = q.momen_kelengkungan(600), q.momen_kelengkungan(600, P0=600)
    assert 0.7 * biasa["Mu"] < awal["Mu"] <= biasa["Mu"] * 1.02
    with pytest.raises(Galat, match="melebihi"):
        q.momen_kelengkungan(600, P0=5000)


def test_tulangan_di_luar_beton_ditolak():
    p = kolom()
    p["bentuk"].append({"jenis": "tulangan", "x": 400, "y": 0, "d": 16, "material": "T"})
    with pytest.raises(Galat, match="di luar beton"):
        Penampang(p, MAT)


def test_mander_tanpa_sengkang_berarti():
    r = mander(30, 400, 300, 300, 100, 10, 2, 2)
    assert 30 < r["fcc"] < 45 and r["ecu"] > 0.004 and r["fcu"] < r["fcc"]
