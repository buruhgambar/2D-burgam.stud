"""Beban trapesium, tegangan batang, dan bidang campuran kotak-segitiga."""
import json

import numpy as np
import pytest
from alat import BAJA, BETON, bb, bt, model

from cek import periksa
from pekerja import jalankan
from penampang import Galat, Penampang


def test_beban_trapesium():
    """Trapesium simetris: reaksi = luas / 2 dan momen tengah = q (3 L^2 - 4 a^2) / 24."""
    m = model([(0, 0, "sendi"), (6, 0, "rol")], [(1, 2)], bebanBatang=[bb(1, "trapesium", arah="Y", a=0, c=0.25, d=0.75, b=1, q=-12)])
    s = jalankan(m)["linear"]["k:DL"]
    assert s["reaksi"]["N1"][1] == pytest.approx(12 * (6 + 3) / 2 / 2)
    assert s["batang"]["B1"]["puncak"]["Mmaks"] == pytest.approx([3, 12 * (3 * 36 - 4 * 1.5**2) / 24])
    m["bebanBatang"] = [bb(1, "trapesium", arah="Y", a=0, c=0.5, d=0.5, b=1, q=-12)]        # segitiga simetris: q L^2 / 12
    assert jalankan(m)["linear"]["k:DL"]["batang"]["B1"]["puncak"]["Mmaks"][1] == pytest.approx(12 * 36 / 12)
    m["bebanBatang"] = [bb(1, "trapesium", arah="Y", a=0, c=0.8, d=0.3, b=1, q=-12)]
    with pytest.raises(Galat, match="trapesium"):
        jalankan(m)


MAT = {x["id"]: x for x in (BAJA, BETON)}


def test_faktor_geser_persegi_dan_wf():
    s = Penampang({"jenis": "persegi", "b": 300, "h": 480, "material": "C"}, MAT).irisan_tegangan(9)
    assert s["geser"][4] == pytest.approx(1.5 / 300 / 480, rel=1e-3) and s["atas"] == pytest.approx(240)
    y = 480 / 9 * 3
    assert s["geser"][1] == pytest.approx((240**2 - y**2) / 2 * 300 / (300**2 * 480**3 / 12), rel=1e-3)
    p = Penampang({"jenis": "I", "h": 400, "b": 200, "tw": 8, "tf": 13, "r": 0, "material": "B"}, MAT)
    s = p.irisan_tegangan(9)
    Q = 200 * 13 * 193.5 + 187 * 8 * 93.5
    assert s["geser"][4] == pytest.approx(Q / p.I / 8, rel=2e-3)
    u = Penampang({"jenis": "umum", "A": 10000, "I": 1e8, "h": 0, "material": "B"}, MAT).irisan_tegangan()
    assert u["atas"] > 0 and np.isfinite(u["geser"]).all()


def test_tegangan_ikut_di_hasil():
    m = model([(0, 0, "sendi"), (4, 0, "rol")], [(1, 2, {"putar": True})], bebanTitik=[bt(2, fx=100)])
    h = json.loads(json.dumps(jalankan(m)))
    assert h["sifatBatang"]["P|1"]["A"] == pytest.approx(1e4)


def test_bidang_kotak_dan_segitiga_menyatu():
    t = [(0, 0), (4, 0), (4, 3), (0, 3), (2, 5)]
    m = model(t, [], bebanTitik=[bt(5, fx=100)],
              bidang=[{"id": "D1", "titik": ["N1", "N2", "N3", "N4"], "material": "C", "tebal": 200, "nx": 8, "ny": 6, "elemen": "Q4", "tumpuTepi": [True, False, False, False]},
                      {"id": "D2", "titik": ["N4", "N3", "N5"], "material": "C", "tebal": 200, "nx": 8, "ny": 8, "elemen": "CST"}])
    h = jalankan(m)
    assert h["cek"]["beda"] < 1e-8 and h["cek"]["seimbang"] < 1e-9
    assert sum(r[0] for r in h["linear"]["k:DL"]["reaksi"].values()) == pytest.approx(-100)
    assert not [d for d in periksa(m) if d["tingkat"] == "salah"]
    m["bidang"][1].update(nx=5, ny=5)
    assert any("tidak menyatu" in d["pesan"] for d in periksa(m))


def test_data_laporan():
    from desain import desain
    from test_gempa_sambungan import jalan, portal
    _, d = jalan(portal(sistem="biasa"))
    k = d["batang"]["B2"]
    n, r = np.array(k["pm"]["nominal"]), np.array(k["pm"]["rencana"])
    assert len(n) == len(r) and (r[:, 1] <= n[:, 1] + 1e-6)[n[:, 1] > 0].all()
    g = k["gaya"]
    assert max(np.abs(g["Mmaks"]).max(), np.abs(g["Mmin"]).max()) > 0 and len(g["x"]) == 33 and k["tegak"] and callable(desain)
