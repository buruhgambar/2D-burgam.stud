"""Kombinasi beban yang memuat respons spektrum, terhadap hitungan tangan."""
import json
import math

import numpy as np
import pytest
from alat import bb, bt, model
from test_gempa_sambungan import cek, dinding_gempa, portal

import dinamik
from desain import desain
from pekerja import jalankan
from rangka import Rangka

SPEK = {"aktif": False, "Ss": 0.9, "S1": 0.4, "kelas": "SD", "R": 3, "Ie": 1, "arah": "x", "gabung": "CQC", "redaman": 5}


def tiang(**a):
    m = model([(0, 0, "jepit"), (0, 4, "", {"massa": 20})], [(1, 2)], kasus=[{"id": "DL", "nama": "D", "jenis": "mati"}],
              kombinasi=[{"id": "K1", "nama": "1,4D", "faktor": {"DL": 1.4}}, {"id": "K2", "nama": "1,2D + RS", "faktor": {"DL": 1.2, "RS": 1}}],
              bebanTitik=[bt(2, fx=5, fy=-196)], analisis={"modal": {"jumlah": 1, "massaBatang": False}, "spektrum": {**SPEK, **a}})
    return m


def test_skala_gaya_statik_ekuivalen():
    h = jalankan(tiang(tipe="baja"))
    s = h["spektrum"]
    sds, sd1 = 2 / 3 * 1.14 * 0.9, 2 / 3 * 1.9 * 0.4
    T = 2 * math.pi * math.sqrt(20 / (3 * 20000 / 64))
    Tp = min(T, 1.4 * 0.0724 * 4**0.8)
    Cs = max(min(sds / 3, sd1 / Tp / 3), 0.044 * sds, 0.01)
    assert s["statik"]["V"] == pytest.approx(Cs * 20 * 9.80665)
    assert s["V"] == pytest.approx(max(Cs, sd1 / T / 3) * 20 * 9.80665) and s["skala"] >= 1
    assert jalankan(tiang(tipe="baja", skalakan=False))["spektrum"]["skala"] == 1


def test_rentang_kombinasi():
    h = jalankan(tiang())                                # aktif otomatis walaupun tidak dicentang
    k, V = h["linear"]["c:K2"], h["spektrum"]["V"]
    b = k["batang"]["B1"]
    assert k["jenis"] == "selubung"
    assert b["Vmaks"][0] - b["Vmin"][0] == pytest.approx(2 * V) and b["Mmaks"][0] - b["Mmin"][0] == pytest.approx(8 * V)
    r = k["rentangReaksi"]["N1"]
    assert [r[0][0], r[1][0]] == pytest.approx([-6 + V, -6 - V])
    assert h["selubung"]["B1"]["Mmaks"][0] == pytest.approx(max(b["Mmaks"][0], h["linear"]["c:K1"]["batang"]["B1"]["M"][0]))


def test_desain_memakai_spektrum():
    m = portal(sistem="biasa")
    m["bebanTitik"] = []
    m["kasus"] = m["kasus"][:2]
    m["kombinasi"] = [{"id": "K1", "nama": "G", "faktor": {"DL": 1.2, "LL": 1.6}}, {"id": "K2", "nama": "RS", "faktor": {"DL": 1.2, "LL": 1, "RS": 1}}]
    m["analisis"] = {"modal": {"jumlah": 6, "massaBatang": True, "sumberMassa": {"DL": 1}}, "spektrum": {**SPEK, "R": 5, "tipe": "beton"}}
    h = json.loads(json.dumps(jalankan(m)))
    assert not h["galat"], h["galat"]
    d = desain(m, h)
    c = cek(d["batang"]["B2"])["Geser kolom"]
    s = h["linear"]["c:K2"]["batang"]["B2"]
    assert c["komb"].startswith("RS (") and c["perlu"] == pytest.approx(max(map(abs, s["Vmaks"] + s["Vmin"])), rel=1e-6)
    assert d["simpangan"] and all(x["kasus"] == "Respons spektrum" for x in d["simpangan"])
    # arah gambar balok tidak boleh mengubah hasil
    for b in m["batang"][6:]:
        b["i"], b["j"] = b["j"], b["i"]
    e = desain(m, json.loads(json.dumps(jalankan(m))))
    for i in ("B7", "B8", "B2"):
        assert e["batang"][i]["rasio"] == pytest.approx(d["batang"][i]["rasio"], rel=1e-6)
    m["analisis"]["pdelta"] = {"aktif": True}
    p = json.loads(json.dumps(jalankan(m)))
    assert p["pdelta"]["c:K2"]["jenis"] == "selubung" and desain(m, p)["pdelta"]


def test_dinding_memakai_spektrum():
    m = dinding_gempa(0, "biasa")
    m["bebanTitik"] = m["bebanTitik"][2:]
    m["kasus"] = m["kasus"][:1]
    m["kombinasi"] = [{"id": "K1", "nama": "RS", "faktor": {"DL": 1.2, "RS": 1}}]
    m["analisis"] = {"modal": {"jumlah": 8, "massaBatang": True, "sumberMassa": {"DL": 1}}, "spektrum": {**SPEK, "R": 5}}
    h = json.loads(json.dumps(jalankan(m)))
    assert not h["galat"], h["galat"]
    p = h["spektrum"]["set"]["bidang"]["D1"]["potong"]
    assert p[0]["V"] == pytest.approx(h["spektrum"]["V"], rel=0.03)     # massa di titik tumpuan tidak ikut bergetar
    assert cek(desain(m, h)["bidang"]["D1"])["Geser dinding"]["perlu"] == pytest.approx(p[0]["V"], rel=1e-6)


def test_gaya_spektrum_seimbang_dengan_gabungan_langsung():
    """Satu ragam: hasil spektrum harus sama dengan analisis statik gaya ragamnya."""
    m = tiang(skalakan=False)
    R = Rangka(m)
    H = R.bagi(4)
    mt = dinamik.massa_titik(H, R, {"massaBatang": False})
    ragam, _ = dinamik.modal(H, mt, 1)
    h = dinamik.respons(H, R, ragam, m["analisis"]["spektrum"], 20)
    assert h["set"]["batang"]["B1"]["M"][0] == pytest.approx(h["Vt"] * 4, rel=1e-9) and np.allclose(h["skala"], 1)


def test_bingkai_riwayat_rapat():
    ag = (0.2 * np.sin(np.arange(1000) / 8)).tolist()
    m = tiang()
    m["bebanBatang"] = [bb(1, "merata", arah="X", q1=1)]
    m["analisis"]["riwayat"] = {"aktif": True, "data": ag, "dt": 0.01, "arah": "x", "redaman": 5, "metode": "elastik"}
    b = jalankan(m)["riwayat"]["bingkai"]
    assert len(b) == 1000 and b[1]["t"] == pytest.approx(0.01)
