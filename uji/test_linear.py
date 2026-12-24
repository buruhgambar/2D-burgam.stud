import math

import pytest
from alat import BAJA, BETON, bb, bt, model, umum

from pekerja import jalankan
from penampang import Galat


def maks(b, k="M"):
    return max(b[k], key=abs)


def test_balok_contoh_sketch():
    pen = umum(9.997398e3, 9.9974e7)
    m = model([(0, 0, "sendi"), (8, 0), (16, 0, "rol")], [(1, 2), (2, 3)], pen, bebanTitik=[bt(2, fy=-10)])
    h = jalankan(m)
    s = h["linear"]["k:DL"]
    assert s["titik"]["N2"][1] * 1000 == pytest.approx(-42.677, abs=0.01)
    assert s["batang"]["B1"]["puncak"]["Mmaks"][1] == pytest.approx(40)
    assert s["reaksi"]["N1"][1] == pytest.approx(5)
    assert h["cek"]["beda"] < 1e-8 and h["cek"]["seimbang"] < 1e-10


def test_beban_merata_puncak_dan_lendutan():
    m = model([(0, 0, "sendi"), (6, 0, "rol")], [(1, 2)], bebanBatang=[bb(1, "merata", arah="Y", q1=-20)])
    b = jalankan(m)["linear"]["k:DL"]["batang"]["B1"]
    assert b["puncak"]["Mmaks"] == pytest.approx([3, 90])
    assert min(b["dy"]) == pytest.approx(-5 * 20 * 6**4 / 384 / 20000, rel=1e-9)


def test_segitiga_jepit_jepit():
    m = model([(0, 0, "jepit"), (5, 0, "jepit")], [(1, 2)], bebanBatang=[bb(1, "merata", arah="Y", q1=0, q2=-12)])
    r = jalankan(m)["linear"]["k:DL"]["reaksi"]
    assert r["N1"][2] == pytest.approx(12 * 25 / 30) and r["N2"][2] == pytest.approx(-12 * 25 / 20)
    assert r["N1"][1] == pytest.approx(3 * 12 * 5 / 20) and r["N2"][1] == pytest.approx(7 * 12 * 5 / 20)


def test_momen_di_tengah_batang():
    m = model([(0, 0, "sendi"), (4, 0, "rol")], [(1, 2)], bebanBatang=[bb(1, "momen", a=0.25, p=8)])
    b = jalankan(m)["linear"]["k:DL"]["batang"]["B1"]
    assert max(b["M"]) == pytest.approx(2, abs=1e-5) and min(b["M"]) == pytest.approx(-6, abs=1e-5)


def test_suhu():
    m = model([(0, 0, "jepit"), (4, 0, "jepit")], [(1, 2)], bebanBatang=[bb(1, "suhu", atas=30, bawah=10)])
    b = jalankan(m)["linear"]["k:DL"]["batang"]["B1"]
    assert b["N"][0] == pytest.approx(-2e6 * 1.2e-5 * 20)
    assert b["M"][5] == pytest.approx(20000 * 1.2e-5 * 20 / 0.3)      # sisi atas panas: bawah tertarik
    m["titik"][1]["tumpuan"] = ""
    s = jalankan(m)["linear"]["k:DL"]
    assert s["titik"]["N2"][0] == pytest.approx(1.2e-5 * 20 * 4)
    assert s["titik"]["N2"][1] == pytest.approx(-1.2e-5 * 20 / 0.3 * 16 / 2)


def test_gabungan_rumit_numpy_vs_opensees():
    """Portal dengan sendi dalam, rol miring, pegas, dan semua jenis beban."""
    m = model([(0, 0, "jepit"), (0, 4), (6, 5), (6, 0, "rol", {"sudut": 30}), (10, 5, "", {"pegas": {"kx": 50, "ky": 900, "kr": 300}})],
              [(1, 2), (2, 3, {"lepasJ": True}), (3, 4), (3, 5)],
              kasus=[{"id": "DL", "beratSendiri": 1}, {"id": "W"}],
              bebanTitik=[bt(2, fx=15, fy=-3, mz=7)],
              bebanBatang=[bb(1, "merata", "W", arah="X", q1=2, q2=6, a=0.2, b=0.9), bb(2, "merata", arah="YP", q1=-9),
                           bb(2, "titik", arah="Y", a=0.3, p=-20), bb(3, "momen", "W", a=0.6, p=11),
                           bb(4, "titik", "W", arah="y", a=0.5, p=-14), bb(4, "merata", "W", arah="x", q1=3, q2=1),
                           bb(2, "suhu", "W", atas=25, bawah=5)],
              kombinasi=[{"id": "K1", "faktor": {"DL": 1.2, "W": 1.6}}, {"id": "K2", "faktor": {"DL": 0.9, "W": -1}}])
    h = jalankan(m)
    assert h["cek"]["beda"] < 2e-5 and h["cek"]["seimbang"] < 1e-9
    b = h["linear"]["c:K1"]["batang"]
    assert abs(b["B2"]["M"][-1]) < 1e-6
    r = h["linear"]["k:DL"]["reaksi"]["N4"]          # reaksi rol tegak lurus bidang miring
    assert r[0] / r[1] == pytest.approx(-math.tan(math.radians(30)), rel=1e-6)


def test_rangka_batang():
    L = {"lepasI": True, "lepasJ": True}
    m = model([(0, 0, "sendi"), (4, 0, "rol"), (2, 2)], [(1, 2, L), (1, 3, L), (3, 2, L)], bebanTitik=[bt(3, fy=-10)])
    b = jalankan(m)["linear"]["k:DL"]["batang"]
    assert b["B1"]["N"][0] == pytest.approx(5) and b["B2"]["N"][0] == pytest.approx(-5 * math.sqrt(2))


@pytest.mark.parametrize("titik", [[(0, 0, "sendi"), (4, 0)], [(0, 0, "rol"), (4, 0, "rol")]])
def test_tidak_stabil(titik):
    with pytest.raises(Galat, match="tidak stabil"):
        jalankan(model(titik, [(1, 2)], bebanTitik=[bt(2, fy=-1)]))


def dinding(elemen="Q4", nx=8, ny=24, balik=False, **k):
    t = [(0, 0), (3, 0), (3, 9), (0, 9)]
    u = ["N1", "N2", "N3", "N4"]
    if balik:
        u, k["tumpuTepi"] = u[::-1], [False, False, True, False]
    return model(t, [], bidang=[{"id": "D1", "titik": u, "material": "C", "tebal": 250, "nx": nx, "ny": ny,
                                 "elemen": elemen, **{"tumpuTepi": [True, False, False, False], **k}}],
                 bebanTitik=[bt(3, fx=100), bt(4, fx=100)])


@pytest.mark.parametrize("elemen,balik,tol", [("Q4", False, 0.03), ("Q4", True, 0.03), ("CST", False, 0.08)])
def test_shear_wall_kantilever(elemen, balik, tol):
    h = jalankan(dinding(elemen, balik=balik))
    s = h["linear"]["k:DL"]
    E, G = 23.5e6, 23.5e6 / 2.4
    u = 200 * 9**3 / 3 / E / (0.25 * 27 / 12) + 1.2 * 200 * 9 / G / 0.75
    assert s["titik"]["N3"][0] == pytest.approx(u, rel=tol)
    assert h["cek"]["beda"] < 1e-8
    dasar = s["bidang"]["D1"]["potong"][0]
    assert abs(dasar["V"]) == pytest.approx(200, rel=1e-6) and abs(dasar["M"]) == pytest.approx(1800, rel=1e-6)


@pytest.mark.parametrize("elemen,kondisi", [("Q4", "tegangan"), ("CST", "tegangan"), ("Q4", "regangan")])
def test_uji_tarik_seragam(elemen, kondisi):
    m = model([(0, 0, "sendi"), (2, 0, "rol"), (2.4, 1), (0, 1, "")], [], kasus=[{"id": "DL"}],
              bidang=[{"id": "D1", "titik": ["N1", "N2", "N3", "N4"], "material": "B", "tebal": 10, "nx": 5, "ny": 3,
                       "elemen": elemen, "kondisi": kondisi}],
              bebanBidang=[{"bidang": "D1", "tepi": 0, "kasus": "DL", "qy": -50}, {"bidang": "D1", "tepi": 2, "kasus": "DL", "qy": 50}])
    m["titik"][2]["x"] = 2                               # persegi: tegangan seragam 50/10 = 5 MPa
    for t in jalankan(m)["linear"]["k:DL"]["bidang"]["D1"]["teg"]:
        assert t[:3] == pytest.approx([0, 5, 0], abs=1e-8)


def test_dinding_dan_balok_tersambung():
    m = dinding(nx=4, ny=9)
    m["titik"] += [{"id": "N5", "x": 8, "y": 9, "tumpuan": ""}, {"id": "N6", "x": 8, "y": 0, "tumpuan": "jepit"}]
    m["batang"] = [{"id": "B1", "i": "N3", "j": "N5", "penampang": "P"}, {"id": "B2", "i": "N6", "j": "N5", "penampang": "P"}]
    m["analisis"] = {"modal": {"aktif": True, "jumlah": 6}, "pdelta": {"aktif": True}}
    h = jalankan(m)
    assert not h["galat"], h["galat"]
    assert h["cek"]["beda"] < 1e-6 and h["cek"]["seimbang"] < 1e-8 and h["modal"]["beda"] < 1e-5
