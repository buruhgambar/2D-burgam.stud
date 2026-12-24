"""Versi online: tiap pengguna punya analisis sendiri, antrean, batas waktu, dan pembersihan."""
import json
import os
import time

import pytest
from alat import bb, model

import sesi


def balok(q=-10):
    return model([(0, 0, "sendi"), (6, 0, "rol")], [(1, 2)], bebanBatang=[bb(1, "merata", arah="Y", q1=q, q2=q)])


def lama():
    """Riwayat waktu nonlinear yang perlu puluhan detik."""
    m = model([(0, 0, "jepit"), (0, 4), (6, 4), (6, 0, "jepit")], [(1, 2, {"sendi": [{"pos": 0, "Mp": 50}]}), (2, 3), (4, 3)])
    m["analisis"] = {"riwayat": {"aktif": True, "metode": "sendi", "arah": "x", "dt": 0.01, "dtHitung": 0.0002, "data": [0.1, -0.1] * 550, "redaman": 5}}
    return m


def minta(s, alamat, isi=None):
    k, t = sesi.layani(s, alamat, isi)
    return k, json.loads(t)


def tunggu(s, i, batas=40):
    t0 = time.time()
    while time.time() - t0 < batas:
        h = minta(s, "status/" + i)[1]
        if h["selesai"]:
            return h
        time.sleep(0.05)
    raise AssertionError("terlalu lama")


@pytest.fixture
def pusat(tmp_path):
    p = sesi.Pusat(str(tmp_path), maks=2, jeda=3600)
    yield p
    for s in p.daftar:
        s.bersihkan()


def test_dua_pengguna_tidak_saling_mengganggu(pusat):
    a, b = pusat.baru(), pusat.baru()
    ia = minta(a, "jalankan", balok(-10))[1]["id"]
    ib = minta(b, "jalankan", balok(-20))[1]["id"]
    assert "pesan" not in tunggu(a, ia) and "pesan" not in tunggu(b, ib)
    M = [minta(s, "hasil/" + i)[1]["linear"]["k:DL"]["batang"]["B1"]["puncak"]["Mmaks"][1] for s, i in ((a, ia), (b, ib))]
    assert M == pytest.approx([45, 90])
    # hasil, status, dan matriks pengguna lain tidak bisa dibuka walaupun nomornya diketahui
    for alamat in ("status/", "hasil/", "batal/", "matriks/"):
        assert minta(b, alamat + ia)[0] == 404
    assert minta(b, "desain/" + ia, {"model": balok()})[0] == 404
    minta(b, "jalankan", balok())
    assert minta(a, "hasil/" + ia)[0] == 200


def test_antrean_dan_batal(pusat):
    s = [pusat.baru() for _ in range(3)]
    i = [minta(x, "jalankan", lama())[1]["id"] for x in s]
    time.sleep(1)
    h = [minta(x, "status/" + k)[1] for x, k in zip(s, i)]
    assert [x["tahap"] == sesi.TUNGGU for x in h] == [False, False, True] and pusat.antrean.jalan == 2
    minta(s[0], "batal/" + i[0], {})
    t0 = time.time()
    while minta(s[2], "status/" + i[2])[1]["tahap"] == sesi.TUNGGU:
        assert time.time() - t0 < 5
        time.sleep(0.05)
    assert not minta(s[1], "status/" + i[1])[1]["selesai"]
    minta(s[1], "batal/" + i[1], {}), minta(s[2], "batal/" + i[2], {})
    for x, k in zip(s, i):
        assert "pesan" in tunggu(x, k)
    assert pusat.antrean.jalan == 0 and not pusat.antrean.tunggu


def test_batas_waktu_ukuran_dan_sapu(pusat):
    pusat.batas_waktu, pusat.batas_titik = 1.5, 100
    s = pusat.baru()
    assert "melebihi" in tunggu(s, minta(s, "jalankan", lama())[1]["id"])["pesan"]
    m = balok()
    m["bidang"] = [{"nx": 20, "ny": 20}]
    k, h = minta(s, "jalankan", m)
    assert k == 400 and "versi online" in h["pesan"]
    # halaman ditutup saat analisis berjalan: prosesnya dihentikan; lama tidak dibuka: hasilnya dihapus
    s.batas_waktu = None
    minta(s, "jalankan", lama())
    s.terakhir -= pusat.diam_analisis + 1
    pusat.sapu()
    assert not s.tugas and pusat.antrean.jalan == 0
    i = minta(s, "jalankan", balok())[1]["id"]
    tunggu(s, i)
    s.terakhir -= pusat.diam_hasil + 1
    pusat.sapu()
    assert s not in pusat.daftar and not os.listdir(pusat.kerja) and minta(s, "hasil/" + i)[0] == 404


def test_permintaan_umum_dan_galat(pusat):
    s = pusat.baru()
    assert minta(s, "hidup")[1]["usang"] is False and minta(s, "cek", balok())[0] == 200
    assert minta(s, "spektrum", {"Ss": 0, "S1": 0})[0] == 400 and minta(s, "../rahasia")[0] == 404 and minta(s, "penampang", {})[0] == 400
