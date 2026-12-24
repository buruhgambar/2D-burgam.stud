"""Detail gempa, dinding geser, simpangan, dan sambungan baja terhadap hitungan tangan dan contoh AISC DG1."""
import json
import math

import pytest
from alat import bb, bt, model

import d_sambungan as sb
from d_baja import Profil
from desain import desain
from pekerja import jalankan
from test_linear import dinding

A992 = {"M": {"id": "M", "nama": "A992", "jenis": "baja", "E": 200000, "gamma": 78.5, "fy": 344.7, "fu": 448}}
INCI, KIP = 25.4, 4.44822


def cek(h):
    return {c["nama"]: c for c in h["cek"]}


def rinci(c):
    return {r[0]: r[1] for r in c["rinci"]}


def portal(balik=False, sistem="SRPMK", b=350, h=600, k=600, mat="C", **pen):
    """Portal dua tingkat dua bentang dengan beban mati, hidup, dan gempa."""
    t = [(x, y, "jepit" if y == 0 else "") for y in (0, 4, 8) for x in (0, 6, 12)]
    btg = [(i, i + 3, {"penampang": "K"}) for i in range(1, 7)]
    balok = [(4, 5), (5, 6), (7, 8), (8, 9)]
    btg += [((j, i) if balik else (i, j)) + ({"penampang": "P"},) for i, j in balok]
    m = model(t, btg, [{"id": "P", "nama": "Balok", "jenis": "persegi", "b": b, "h": h, "material": mat, "faktorI": 0.35, **pen.get("P", {})},
                       {"id": "K", "nama": "Kolom", "jenis": "persegi", "b": k, "h": k, "material": mat, "faktorI": 0.7, **pen.get("K", {})}],
              kasus=[{"id": "DL", "jenis": "mati"}, {"id": "LL", "jenis": "hidup"}, {"id": "E", "jenis": "gempa"}],
              kombinasi=[{"id": "K1", "nama": "G", "faktor": {"DL": 1.2, "LL": 1.6}}, {"id": "K2", "nama": "E+", "faktor": {"DL": 1.2, "LL": 1, "E": 1}},
                         {"id": "K3", "nama": "E-", "faktor": {"DL": 1.2, "LL": 1, "E": -1}}, {"id": "K4", "nama": "0,9E", "faktor": {"DL": 0.9, "E": 1}}],
              bebanTitik=[bt(4, fx=90, kasus="E"), bt(7, fx=160, kasus="E")],
              bebanBatang=[bb(i, "merata", c, arah="Y", q1=-q) for i in (7, 8, 9, 10) for c, q in (("DL", 25), ("LL", 10))],
              desain={"sistem": sistem, "selimut": 40, "dUtama": 19, "dSengkang": 10, "kaki": 2, "Cd": 5.5, "Ie": 1, "batasSimpangan": 0.02, "rho": 1.3})
    return m


def jalan(m):
    h = json.loads(json.dumps(jalankan(m)))
    assert not h["galat"], h["galat"]
    return h, desain(m, h)


# ------------------------------------------------------------------ SRPMK beton
def test_balok_srpmk():
    h, d = jalan(portal())
    b = d["batang"]["B7"]
    c, n = cek(b), {(s, z): v for s, z, v in b["tulangan"]["lentur"]}
    As = lambda v: v * math.pi * 19**2 / 4
    dd = 600 - 40 - 10 - 9.5
    M = lambda v, f=1.0: As(v) * f * 420 * (dd - As(v) * f * 420 / (0.85 * 25 * 350) / 2)
    assert max(n.values()) <= 6                         # satu lapis, supaya d seragam di hitungan tangan
    for z in ("kiri", "kanan"):
        assert 0.9 * M(n["bawah", z]) >= 0.45 * M(n["atas", z]) * 0.999
    ln = 6000 - 600
    Vs = max(M(n["atas", "kiri"], 1.25) + M(n["bawah", "kanan"], 1.25), M(n["bawah", "kiri"], 1.25) + M(n["atas", "kanan"], 1.25)) / ln / 1e3
    Vg = (1.2 * 25 + 10) * 6 / 2
    g = rinci(c["Geser tumpuan (kapasitas)"])
    assert g["Ve lentur"] == pytest.approx(Vs, rel=1e-6) and g["V gravitasi"] == pytest.approx(Vg, rel=1e-6)
    assert c["Geser tumpuan (kapasitas)"]["perlu"] == pytest.approx(Vs + Vg, rel=1e-6)
    s = float(b["tulangan"]["sengkang"][0][1].split("-")[1])
    assert s <= min(dd / 4, 6 * 19, 150)


def test_arah_gambar_balok_tidak_mengubah_tulangan():
    a, b = jalan(portal())[1], jalan(portal(balik=True))[1]
    for i in ("B7", "B8", "B9", "B10", "B2"):
        assert a["batang"][i]["tulangan"].get("lentur") == b["batang"][i]["tulangan"].get("lentur")
        assert a["batang"][i]["rasio"] == pytest.approx(b["batang"][i]["rasio"], rel=1e-6)
    n = {(s, z): v for s, z, v in jalan(portal(balik=True, sistem="biasa"))[1]["batang"]["B7"]["tulangan"]["lentur"]}
    assert n["atas", "kanan"] >= n["bawah", "kanan"]     # momen negatif di tumpuan tengah


def test_kolom_srpmk():
    h, d = jalan(portal())
    k = d["batang"]["B2"]
    c = cek(k)
    r = rinci(c["Luas sengkang kekang arah x"])
    Ach = 520**2
    assert r["Ash/(s bc) perlu"] == pytest.approx(100 * max(0.3 * (360000 / Ach - 1), 0.09) * 25 / 420)
    assert c["Luas sengkang kekang arah x"]["rasio"] <= 1
    s = r["s"]
    hx = c["Jarak batang terkekang hx"]["perlu"]
    db = float(k["tulangan"]["utama"].split("D")[1].split()[0])
    assert s <= min(150, 6 * db, 100 + (350 - hx) / 3) + 1e-9
    q = c["Kolom kuat balok lemah di N5"]
    n7, n8 = ({(a, b): v for a, b, v in d["batang"][i]["tulangan"]["lentur"]} for i in ("B7", "B8"))
    As = lambda v: v * math.pi * 19**2 / 4
    M = lambda v: As(v) * 420 * (540.5 - As(v) * 420 / (0.85 * 25 * 350) / 2) / 1e6
    Mnb = max(M(n7["bawah", "kanan"]) + M(n8["atas", "kiri"]), M(n7["atas", "kanan"]) + M(n8["bawah", "kiri"]))
    assert q["perlu"] == pytest.approx(1.2 * Mnb, rel=1e-6)
    assert "Geser joint di N5" in c and rinci(c["Geser joint di N5"])["Faktor joint"] == 1.2


def test_srpmm_lebih_longgar():
    a, b = (jalan(portal(sistem=s))[1]["batang"]["B7"] for s in ("SRPMM", "SRPMK"))
    assert cek(a)["Geser tumpuan (kapasitas)"]["perlu"] < cek(b)["Geser tumpuan (kapasitas)"]["perlu"]
    assert "Bentang bersih / tinggi" not in cek(a)


def test_simpangan_antar_tingkat():
    h, d = jalan(portal())
    u = {k: v[0] for k, v in h["linear"]["k:E"]["titik"].items()}
    s = {(x["y0"], x["y1"]): x for x in d["simpangan"]}
    atas = max(abs(u[f"N{i + 6}"] - u[f"N{i + 3}"]) for i in (1, 2, 3))
    assert s[4.0, 8.0]["desain"] == pytest.approx(5.5 * atas * 1000) and s[4.0, 8.0]["izin"] == pytest.approx(0.02 * 4000 / 1.3)


def test_rangka_baja_srpmk():
    p = {"jenis": "I", "h": 400, "b": 200, "tw": 8, "tf": 13, "r": 16, "faktorI": 1}
    k = {"jenis": "I", "h": 400, "b": 400, "tw": 13, "tf": 21, "r": 22, "faktorI": 1}
    m = portal(mat="B", P=p, K=k)
    _, d = jalan(m)
    c = cek(d["batang"]["B7"])
    a = math.sqrt(2e5 / 1.5 / 240)
    assert c["Kelangsingan sayap gempa"]["kuat"] == pytest.approx(0.32 * a) and c["Kelangsingan sayap gempa"]["perlu"] == pytest.approx(100 / 13)
    s = Profil({**p, "material": "B"}, {x["id"]: x for x in m["material"]})
    assert c["Jarak pengekang lateral gempa"]["kuat"] == pytest.approx(0.095 * s.ry * 2e5 / 360 / 1000)
    q = cek(d["batang"]["B2"])["Kolom kuat balok lemah di N5"]
    Mp = 1.1 * 1.5 * 240 * s.Zx / 1e6
    assert q["perlu"] == pytest.approx(2 * (Mp + 2 * Mp / 5.6 * 0.2), rel=1e-6)


# ------------------------------------------------------------------ dinding
def dinding_gempa(F, sistem="SRPMK", N=1500):
    m = dinding(nx=6, ny=12)
    m["bebanTitik"] = [bt(3, fx=F / 2, kasus="E"), bt(4, fx=F / 2, kasus="E"), bt(3, fy=-N / 2), bt(4, fy=-N / 2)]
    m.update(kasus=[{"id": "DL", "jenis": "mati"}, {"id": "E", "jenis": "gempa"}],
             kombinasi=[{"id": "K1", "nama": "E+", "faktor": {"DL": 1.2, "E": 1}}, {"id": "K2", "nama": "E-", "faktor": {"DL": 0.9, "E": -1}}],
             desain={"sistem": sistem, "dDinding": 13, "selimutDinding": 20})
    return m


def test_dinding_khusus():
    _, d = jalan(dinding_gempa(400))
    w = d["bidang"]["D1"]
    c = cek(w)
    g = c["Geser dinding"]
    r = rinci(g)
    Acv = 3000 * 250
    assert r["hw/lw"] == pytest.approx(3) and g["perlu"] == pytest.approx(400, rel=1e-6)
    assert g["kuat"] == pytest.approx(0.6 * min(0.83 * 5 * Acv, 0.17 * 5 * Acv + r["ρt"] / 100 * 420 * Acv) / 1e3)
    assert r["ρt"] >= 0.25 - 1e-9 and w["status"] == "aman"
    sg = 1.2 * 1500e3 / Acv + 400e3 * 9000 / (250 * 3000**2 / 6)
    assert next(x[1] for x in w["data"] if x[0].startswith("Tegangan tekan")) == pytest.approx(sg, rel=1e-3)
    assert ("Kekangan elemen batas khusus" in c) == (sg > 5)


def test_dinding_beban_besar_dan_biasa():
    a, b = (jalan(dinding_gempa(900, s))[1]["bidang"]["D1"] for s in ("SRPMK", "biasa"))
    assert "Kekangan elemen batas khusus" in cek(a) and "Kekangan elemen batas khusus" not in cek(b)
    q = a["tulangan"]["batas"]                           # jarak antar kaki tidak boleh lebih dari 2/3 tebal
    assert (float(q.split("sepanjang ")[1].split()[0]) - 66) / (int(q.split()[0]) - 1) <= 250 * 2 / 3 + 1
    k, r = cek(b)["Geser dinding"], rinci(cek(b)["Geser dinding"])
    assert k["kuat"] == pytest.approx(0.75 * (0.17 * 5 * 250 * 2400 + r["ρt"] / 100 * 420 * 250 * 2400) / 1e3)


# ------------------------------------------------------------------ sambungan
def wf(h, b, tw, tf, r):
    return Profil({"jenis": "I", "h": h, "b": b, "tw": tw, "tf": tf, "r": r, "material": "M"}, A992)


def test_pelat_sirip():
    s = wf(400, 200, 8, 13, 16)
    h, u = sb.rancang_sirip([("K", 0.0, 150.0, 0.0)], s, {"n": 4, "tp": 10, "a": 60}, {})
    c = cek(h)
    # gaya baut paling luar: 4 baut jarak 60, eksentrisitas a/2 = 30
    I = 2 * (30**2 + 90**2)
    r = math.hypot(150 * 30 * 90 / I, 150 / 4)
    assert c["Geser baut"]["perlu"] == pytest.approx(r) and c["Geser baut"]["kuat"] == pytest.approx(0.75 * 372 * math.pi * 100 / 1e3)
    hp = 3 * 60 + 2 * 30
    assert u["hp"] == hp and c["Leleh geser pelat"]["kuat"] == pytest.approx(0.6 * 240 * hp * 10 / 1e3)
    assert c["Putus geser pelat"]["kuat"] == pytest.approx(0.75 * 0.6 * 370 * (hp - 4 * 24) * 10 / 1e3)
    h, u = sb.rancang_sirip([("K", 0.0, 260.0, 0.0)], s, {}, {})
    assert h["status"] == "aman" and u["hp"] <= s.hw


def test_sambungan_momen_dan_zona_panel():
    b, k = wf(400, 200, 8, 13, 16), wf(300, 300, 10, 15, 18)
    h, u = sb.rancang_momen([("K", 0.0, 120.0, -220.0)], b, {}, {}, k, {})
    c = cek(h)
    assert h["status"] == "aman"
    Puf = 220e3 / 400
    assert c["Leleh tarik pelat sayap"]["perlu"] == pytest.approx(Puf) and c["Leleh tarik pelat sayap"]["kuat"] == pytest.approx(0.9 * 240 * 200 * u["tp"] / 1e3)
    z = c["Geser zona panel kolom"]
    assert z["perlu"] == pytest.approx(220e3 / 387) and z["kuat"] == pytest.approx(0.9 * 0.6 * 344.7 * 300 * (10 + u["kolom"]["ganda"]) / 1e3)
    seimbang, _ = sb.rancang_momen([("K", 0.0, 120.0, -220.0)], b, {}, {}, k, {"K": -220.0})
    assert cek(seimbang)["Geser zona panel kolom"]["perlu"] == pytest.approx(0)


@pytest.mark.parametrize("N", [180.0, -180.0])
def test_buhul_baut_dan_las(N):
    s = wf(150, 150, 7, 10, 11)
    for par in ({}, {"alat": "las"}):
        h, u = sb.rancang_buhul([("K", N, 0.0, 0.0)], s, par, {})
        assert h["status"] == "aman", h["cek"][0]
    f = 0.75 * min(0.6 * 482 * 0.707 * u["kaki"], 0.6 * 448 * 7)
    assert cek(h)["Las sudut"]["kuat"] == pytest.approx(f * 2 * u["Llas"] / 1e3)
    p = Profil({"jenis": "pipa", "d": 114, "t": 4.5, "material": "M"}, A992)
    h, u = sb.rancang_buhul([("K", N, 0.0, 0.0)], p, {}, {})
    assert u["las"] and u["garis"] == 4 and h["status"] == "aman"


def test_pelat_landas_design_guide_1():
    """AISC DG1 contoh momen kecil: W12x96, P = 376 kip, M = 940 kip-in, pelat 19x19 in, fc 4 ksi, Fy 36 ksi -> t = 1,37 in."""
    s = wf(12.7 * INCI, 12.2 * INCI, 0.55 * INCI, 0.9 * INCI, 0.6 * INCI)
    atur = {"fcPondasi": 27.58, "fyPelat": 248.2, "fuPelat": 400}
    h, _ = sb.rancang_landas([("K", -376 * KIP, 0.0, 940 * KIP * 0.0254)], s, {"N": 19 * INCI, "B": 19 * INCI, "tp": 38, "n": 2}, atur)
    c = cek(h)
    assert c["Tumpu beton"]["perlu"] == pytest.approx(1.41 * 6.895, rel=0.01)
    assert c["Tebal pelat landas"]["perlu"] / INCI == pytest.approx(1.37, rel=0.01)
    assert "Tarik angkur" not in c


def test_pelat_landas_momen_besar_dan_tarik():
    s = wf(300, 300, 10, 15, 18)
    P, M = 400.0, 180.0
    h, u = sb.rancang_landas([("K", -P, 50.0, M)], s, {}, {})
    assert h["status"] == "aman"
    q = 0.65 * 0.85 * 25 * u["B"]
    f, e = u["N"] / 2 - u["lb"], M / P * 1000
    if e > u["N"] / 2 - P * 1e3 / 2 / q:
        Y = f + u["N"] / 2 - math.sqrt((f + u["N"] / 2)**2 - 2 * P * 1e3 * (e + f) / q)
        assert cek(h)["Tarik angkur"]["perlu"] == pytest.approx((q * Y - P * 1e3) / 1e3, rel=1e-6)
    h, u = sb.rancang_landas([("K", 120.0, 10.0, 0.0)], s, {}, {})
    assert cek(h)["Tarik angkur"]["perlu"] == pytest.approx(60)


def test_sambungan_lewat_model():
    p = {"jenis": "I", "h": 400, "b": 200, "tw": 8, "tf": 13, "r": 16, "faktorI": 1}
    k = {"jenis": "I", "h": 400, "b": 400, "tw": 13, "tf": 21, "r": 22, "faktorI": 1}
    m = portal(sistem="biasa", mat="B", P=p, K=k)
    m["batang"][6]["sambungan"] = {"i": {"jenis": "momen"}, "j": {"jenis": "sirip"}}
    m["batang"][0]["sambungan"] = {"i": {"jenis": "landas"}, "j": {"jenis": "buhul"}}
    _, d = jalan(m)
    a, b = d["batang"]["B7"]["sambungan"], d["batang"]["B1"]["sambungan"]
    assert set(a) == {"B7:i", "B7:j"} and a["B7:i"]["ukuran"]["kolom"]["d"] == 400 and a["B7:i"]["titik"] == "N4"
    assert "memikul momen" in a["B7:j"]["catatan"][0] and b["B1:i"]["ukuran"]["N"] >= 450
    json.dumps(d)
