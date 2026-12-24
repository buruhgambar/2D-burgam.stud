"""Setiap template aplikasi dijalankan dengan analisis linear, P-Delta, modal, dan spektrum.

Berkas template.json dibuat oleh 'npm test' (variabel TULIS_TEMPLATE); tanpa berkas itu uji dilewati.
"""
import json
import os

import pytest

from pekerja import jalankan

BERKAS = os.path.join(os.path.dirname(__file__), "template.json")
SEMUA = json.load(open(BERKAS, encoding="utf-8")) if os.path.exists(BERKAS) else {}


@pytest.mark.parametrize("nama", SEMUA)
def test_template(nama):
    m = SEMUA[nama]
    for k in ("pdelta", "modal", "spektrum"):
        m["analisis"][k]["aktif"] = True
    h = jalankan(m)
    assert not h["galat"], h["galat"]
    assert h["cek"]["beda"] < 1e-5 and h["cek"]["seimbang"] < 1e-8
    assert h["modal"]["beda"] is None or h["modal"]["beda"] < 1e-4
    if nama == "plastis":
        assert h["pushover"]["berhenti"] is None and 1.5 < h["pushover"]["lamMaks"] < 2.5


def test_harus_ada_template():
    if not SEMUA:
        pytest.skip("Jalankan npm test dengan TULIS_TEMPLATE lebih dulu.")
    assert len(SEMUA) >= 10
