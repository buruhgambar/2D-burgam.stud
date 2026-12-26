"""Model berjaring rapat: solver jarang, reaksi lewat node ikatan, riwayat waktu dinding, dan CSV matriks."""
import json

import numpy as np
import pytest
from alat import bt, model
from test_linear import dinding

import mesin
import rangka
from cek import periksa
from pekerja import jalankan
from rangka import Rangka
from test_nonlinier import sdof


def test_solver_jarang_sama_dengan_padat(monkeypatch):
    m = dinding(nx=8, ny=14)
    m["titik"] += [{"id": "N5", "x": 8, "y": 9, "tumpuan": ""}, {"id": "N6", "x": 8, "y": 0, "tumpuan": "rol", "sudut": 20, "pegas": {"k": 500, "sudut": 40}}]
    m["batang"] = [{"id": "B1", "i": "N3", "j": "N5", "penampang": "P"}, {"id": "B2", "i": "N6", "j": "N5", "penampang": "P"}]
    m["analisis"] = {"modal": {"aktif": True, "jumlah": 5}}
    a = jalankan(m)
    monkeypatch.setattr(rangka, "BESAR", 10)
    b = jalankan(m)
    for t in ("N3", "N5", "N6"):
        assert b["linear"]["k:DL"]["titik"][t] == pytest.approx(a["linear"]["k:DL"]["titik"][t], rel=1e-7, abs=1e-12)
    for x, y in zip(a["modal"]["ragam"], b["modal"]["ragam"]):
        assert y["T"] == pytest.approx(x["T"], rel=1e-7) and y["mx"] == pytest.approx(x["mx"], abs=1e-6)
    m["bidang"][0]["tumpuTepi"] = [False] * 4
    assert "tidak stabil" in periksa(m)[-1]["pesan"]


def test_reaksi_dinding_dari_opensees():
    m = dinding(nx=4, ny=8)
    m["analisis"] = {"pdelta": {"aktif": True}}
    r = jalankan(m)["pdelta"]["k:DL"]["reaksi"]
    assert sum(v[0] for v in r.values()) == pytest.approx(-200, rel=1e-6)


def test_geser_dasar_riwayat_dinding(monkeypatch):
    monkeypatch.setattr(mesin, "_ringkas_set", lambda h: h)      # tanpa pembulatan data animasi
    ag = (0.3 * np.sin(np.arange(200) / 6)).tolist()
    m = dinding(nx=4, ny=8)
    m["bebanTitik"] = []
    m["analisis"] = {"modal": {"jumlah": 6, "massaBatang": True}, "riwayat": {"aktif": True, "data": ag, "dt": 0.01, "arah": "x", "redaman": 0, "metode": "elastik"}}
    h = jalankan(m)["riwayat"]
    R = Rangka(m)
    j = R.bidang[0]
    for i in (40, 90, 150):                             # geser dasar = gaya geser potongan paling bawah
        b = h["bingkai"][i]
        u = np.array([list(b["titik"][k]) for k in R.idt])
        assert h["V"][i] == pytest.approx(j.potongan(u, R.xy)[0]["V"], rel=1e-6, abs=1e-4)
    assert h["Vmaks"] > 30 and set(h["u"]) == {"N1", "N2", "N3", "N4"}


def _kolom_sendi(k, m, a0, a1, Fy, h=2e-5):
    """Pembanding tanpa OpenSees: kolom elastis (dengan redaman) seri dengan sendi kaku-plastis, langkah sangat kecil."""
    x = v = e = 0.0
    U = []
    for i in range(int(round(2.99 / h)) + 1):
        if i % int(round(0.01 / h)) == 0:
            U.append(x * 1000)
        F, laju = k * e + a1 * k * v, v
        if abs(F) > Fy:
            F = np.sign(F) * Fy
            laju = (F / k - e) / a1
        v += h * (-0.6 * 9.80665 * np.sin(2 * np.pi * i * h) - a0 * v - F / m)
        x += h * v
        e += h * laju
    return np.array(U)


# gangguan sangat kecil dulu bisa membuat Vmaks melonjak ke 358 kN (di Linux tanpa gangguan pun terjadi)
@pytest.mark.parametrize("ganggu", [0, 7.5e-12, 1.7e-9, 2.4e-8, 3.1e-7])
def test_geser_dasar_dengan_sendi_di_kaki(ganggu):
    ag = (0.6 * (1 + ganggu) * np.sin(2 * np.pi * np.arange(300) / 100)).tolist()
    m, _ = sdof(riwayat={"aktif": True, "data": ag, "dt": 0.01, "arah": "x", "redaman": 5, "metode": "sendi"})
    m["batang"][0]["sendi"] = [{"pos": 0, "Mp": 120}]
    h = jalankan(m)["riwayat"]
    assert h["berhenti"] is None and h["t"][-1] == pytest.approx(2.99)
    assert h["Vmaks"] == pytest.approx(120 / 4, rel=0.015)
    e = Rangka(m).ele[0]
    k = 3 * e.EI / e.L**3
    w1, w2 = np.sqrt(k / 20), np.sqrt(e.EA / e.L / 20)
    U = _kolom_sendi(k, 20, 0.1 * w1 * w2 / (w1 + w2), 0.1 / (w1 + w2), 30)
    u = np.interp(np.arange(300) * 0.01, h["t"], h["u"]["N2"][0])
    assert np.abs(u - U).max() < 0.01 * np.abs(U).max()


def test_matriks_besar_dipotong_tetapi_csv_lengkap():
    m = dinding(nx=6, ny=12)
    x = json.loads(json.dumps(jalankan(m)["matriks"]))
    n = 3 * 7 * 13
    assert x["jumlah"] == n and len(x["K"]) == 120 and len(x["F"]["k:DL"]) == 120 and "Bidang D1 elemen 1" in x["elemen"]
    R = Rangka(m)
    R.siapkan()
    K = np.array(R.K)
    baris = "".join(R.baris_csv()).replace("\ufeff", "").strip().split("\r\n")
    A = np.array([[float(v.replace(",", ".")) for v in b.split(";")[1:]] for b in baris[1:]])
    assert A.shape == (n, n) and np.allclose(A, K, rtol=1e-6, atol=1e-2)
    ringkas = "".join(R.baris_csv(ringkas=True)).strip().split("\r\n")
    assert len(ringkas) - 1 == (np.abs(K) > 1e-12 * np.abs(K).max()).sum()


def test_pengaturan_analisis_diperiksa_sebelum_jalan():
    m = model([(0, 0, "jepit"), (0, 4)], [(1, 2)], bebanTitik=[bt(2, fx=1)])
    m["analisis"] = {"pushover": {"aktif": True, "metode": "sendi", "dorong": "", "titik": "", "target": 0}, "riwayat": {"aktif": True, "data": [], "metode": "sendi"}}
    p = " ".join(d["pesan"] for d in periksa(m) if d["tingkat"] == "salah")
    for kata in ("beban dorong", "titik kontrol", "target", "sendi plastis", "percepatan"):
        assert kata in p.lower(), kata
