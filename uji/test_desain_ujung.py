"""Desain dari ujung ke ujung untuk keempat bahan, dengan model yang dianalisis sungguhan."""
import copy
import json

import pytest
from alat import BETON, TUL
from test_template import SEMUA

from desain import desain
from pekerja import jalankan

RINGAN = {"id": "R", "nama": "G550", "jenis": "ringan", "E": 200000, "gamma": 78.5, "fy": 550, "fu": 550}
KAYU = {"id": "K", "nama": "E20", "jenis": "kayu", "mutu": "E20", "E": 20000, "gamma": 7}


def siapkan(nama, pen, mat, pdelta=False):
    m = copy.deepcopy(SEMUA[nama])
    m["material"] += mat
    for p in m["penampang"]:
        i = p["id"]
        p.clear()
        p.update(id=i, nama="X", faktorI=1, **pen)
    m["kombinasi"] = [{"id": "K1", "nama": "1,4D", "faktor": {"DL": 1.4}}, {"id": "K2", "nama": "U", "faktor": {k["id"]: 1.2 if k["id"] == "DL" else 1.0 for k in m["kasus"]}}]
    m["analisis"]["pdelta"]["aktif"] = pdelta
    m["analisis"]["pushover"]["aktif"] = False
    return m


KASUS = [("bertingkat", {"jenis": "persegi", "b": 400, "h": 500, "material": "C"}, [BETON, TUL], "beton"),
         ("menerus", {"jenis": "persegi", "b": 300, "h": 500, "material": "C"}, [BETON, TUL], "beton"),
         ("pratt", {"jenis": "C", "h": 100, "b": 50, "bibir": 20, "t": 2.3, "material": "R"}, [RINGAN], "ringan"),
         ("balok", {"jenis": "C", "h": 200, "b": 75, "bibir": 20, "t": 3.2, "material": "R"}, [RINGAN], "ringan"),
         ("warren", {"jenis": "persegi", "b": 80, "h": 120, "material": "K"}, [KAYU], "kayu"),
         ("portal", {"jenis": "persegi", "b": 150, "h": 300, "material": "K"}, [KAYU], "kayu"),
         ("portal", {"jenis": "U", "h": 200, "b": 75, "tw": 8.5, "tf": 11.5, "material": "M1"}, [], "baja"),
         ("gable", {"jenis": "kotak", "h": 250, "b": 250, "t": 9, "material": "M1"}, [], "baja"),
         ("pratt", {"jenis": "pipa", "d": 114, "t": 4.5, "material": "M1"}, [], "baja")]


@pytest.mark.parametrize("nama,pen,mat,jenis", KASUS)
@pytest.mark.parametrize("pdelta", [False, True])
def test_semua_bahan(nama, pen, mat, jenis, pdelta):
    if not SEMUA:
        pytest.skip("tanpa template")
    m = siapkan(nama, pen, mat, pdelta)
    h = json.loads(json.dumps(jalankan(m)))
    assert not h["galat"], h["galat"]
    d = desain(m, h)
    utama = [x for x in d["batang"].values() if "ikut" not in x]
    assert {x["jenis"] for x in utama} == {jenis}, [x["catatan"] for x in utama if x["jenis"] == "-"][:1]
    for x in utama:
        assert x["cek"] and all(0 <= c["rasio"] <= 99 and c["komb"] for c in x["cek"])
        assert (x["status"] == "aman") == (x["rasio"] <= 1.0005)
    json.dumps(d)


def test_beban_dua_kali_rasio_naik():
    if not SEMUA:
        pytest.skip("tanpa template")
    r = []
    for f in (1, 2):
        m = siapkan("portal", {"jenis": "I", "h": 300, "b": 150, "tw": 6.5, "tf": 9, "r": 13, "material": "M1"}, [], True)
        m["desain"].update(lendutHidup=0, lendutTotal=0)
        for k in m["kombinasi"]:
            k["faktor"] = {a: b * f for a, b in k["faktor"].items()}
        r.append(desain(m, jalankan(m))["terbesar"])
    assert 1.9 * r[0] < r[1] < 2.5 * r[0]
