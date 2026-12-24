"""Uji server lewat HTTP sungguhan: jalankan, status, hasil, batal, dan pesan kesalahan."""
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

import numpy as np
import pytest
from alat import bt, model
from test_template import SEMUA

PORT = 8139
AKAR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def minta(alamat, isi=None, **kepala):
    d = None if isi is None else json.dumps(isi).encode()
    r = urllib.request.Request(f"http://127.0.0.1:{PORT}/api/{alamat}", d, {"Content-Type": "application/json", **kepala})
    try:
        with urllib.request.urlopen(r, timeout=10) as f:
            return f.status, json.load(f)
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


@pytest.fixture(scope="module", autouse=True)
def server(tmp_path_factory):
    p = subprocess.Popen([sys.executable, os.path.join(AKAR, "backend", "server.py"), "--tanpa-browser"],
                         env={**os.environ, "BURGAM_PORT": str(PORT), "BURGAM_PROYEK": str(tmp_path_factory.mktemp("proyek"))}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(100):
        try:
            minta("hidup")
            break
        except OSError:
            time.sleep(0.1)
    yield
    p.terminate()
    p.wait()


def jalan(m, batas=40):
    i = minta("jalankan", m)[1]["id"]
    t = time.time()
    while not (s := minta("status/" + i)[1])["selesai"]:
        assert time.time() - t < batas
        time.sleep(0.05)
    return minta("hasil/" + i)[1]


def test_alur_biasa_dan_pesan_tidak_stabil():
    m = model([(0, 0, "sendi"), (6, 0, "rol")], [(1, 2)], bebanTitik=[])
    assert "linear" in jalan(m)
    m["titik"][1]["tumpuan"] = ""
    assert "tidak stabil" in jalan(m)["pesan"]
    m["batang"] = []
    assert "Belum ada batang" in jalan(m)["pesan"]


def test_batal():
    a = (0.3 * np.sin(np.arange(20000) / 20)).tolist()
    m = SEMUA["bertingkat"] if SEMUA else pytest.skip("tanpa template")
    m = json.loads(json.dumps(m))
    m["analisis"]["riwayat"].update(aktif=True, data=a, dt=0.01, metode="serat")
    i = minta("jalankan", m)[1]["id"]
    time.sleep(1.5)
    s = minta("status/" + i)[1]
    assert not s["selesai"]
    minta("batal/" + i, {})
    time.sleep(0.5)
    assert minta("status/" + i)[1]["selesai"] and minta("hasil/" + i)[0] == 409


def test_penampang_dan_situs_asing():
    from test_penampang import kolom
    from alat import BETON, TUL
    k, h = minta("penampang", {"penampang": kolom(), "material": [BETON, TUL], "kurva": {"N": 500}})
    assert k == 200 and h["positif"]["Mu"] > 100 and h["interaksi"]["beton"]
    k, h = minta("penampang", {"penampang": {"jenis": "pipa", "d": 100, "t": 60, "material": "C"}, "material": [BETON]})
    assert k == 400 and "pipa" in h["pesan"]
    assert minta("hidup", Origin="https://contoh.com")[0] == 403


def test_kombinasi_tidak_lazim():
    if not SEMUA:
        pytest.skip("tanpa template")
    ag = (0.2 * np.sin(np.arange(300) / 8)).tolist()
    # dinding saja, didorong dan digoyang
    m = json.loads(json.dumps(SEMUA["dinding"]))
    m["analisis"]["pushover"].update(aktif=True, metode="serat", dorong="k:E", titik=m["titik"][2]["id"], target=5, langkah=10)
    m["analisis"]["riwayat"].update(aktif=True, data=ag, dt=0.01)
    h = jalan(m)
    assert not h["galat"], h["galat"]
    lin = h["linear"]["k:E"]["titik"][m["titik"][2]["id"]][0]
    assert h["pushover"]["lam"][-1] * lin * 1000 == pytest.approx(5, rel=1e-6)
    # sendi tanpa sendi plastis: pesan jelas, analisis lain tetap ada
    m["analisis"]["pushover"]["metode"] = "sendi"
    h = jalan(m)
    assert "memerlukan sendi plastis" in h["galat"]["pushover"] and "riwayat" in h
    # portal serat P-Delta dengan beban tetap dan gempa
    m = json.loads(json.dumps(SEMUA["bertingkat"]))
    m["analisis"]["pushover"].update(aktif=True, metode="serat", pdelta=True, tetap="k:DL", dorong="k:E", titik="N13", target=300, langkah=60)
    m["analisis"]["riwayat"].update(aktif=True, metode="serat", tetap="k:DL", data=ag, dt=0.01)
    h = jalan(m)
    assert not h["galat"] and h["pushover"]["berhenti"] is None and h["riwayat"]["berhenti"] is None
    assert max(max(b["leleh"]) for b in h["pushover"]["langkah"][-1]["batang"].values()) > 1


def test_proyek_dan_desain_lewat_server():
    import test_desain as td
    m = td.balok_menerus()
    nama = "Uji otomatis"
    assert minta("proyek/simpan", {"nama": nama, "model": m})[1]["ada"] is False
    assert minta("proyek/simpan", {"nama": nama, "model": m})[1]["ada"] is True
    m["nama"] = "kedua"
    assert minta("proyek/simpan", {"nama": nama, "model": m, "timpa": True})[0] == 200
    d = minta("proyek")[1]
    assert [p["nama"] for p in d["proyek"]] == [nama] and minta("proyek/buka", {"nama": nama})[1]["nama"] == "kedua"
    assert os.path.exists(os.path.join(d["folder"], nama + ".burgam.json.lama"))
    for n in ("../keluar", "a/b", "", "con", "x" * 200):
        assert minta("proyek/simpan", {"nama": n, "model": m})[0] == 400
    assert minta("proyek/buang", {"nama": nama})[0] == 200 and minta("proyek")[1]["proyek"] == []
    i = minta("jalankan", m)[1]["id"]
    while not minta("status/" + i)[1]["selesai"]:
        time.sleep(0.05)
    k, h = minta("desain/" + i, {"model": m})
    assert k == 200 and h["batang"]["B1"]["status"] in ("aman", "gagal")
    assert minta("cek", m)[1]["daftar"] is not None


def test_matriks_csv_lewat_server():
    from test_linear import dinding
    i = minta("jalankan", dinding(nx=5, ny=10))[1]["id"]
    while not minta("status/" + i)[1]["selesai"]:
        time.sleep(0.05)
    for q, kolom in (("", 3 * 66 + 1), ("?bebas=true", 2 * 60 + 1), ("?ringkas=true", 5)):
        with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/api/matriks/{i}{q}", timeout=10) as f:
            b = f.read().decode("utf-8-sig").strip().split("\r\n")
        assert all(len(x.split(";")) == kolom for x in b)
        assert q.startswith("?r") or len(b) == kolom
