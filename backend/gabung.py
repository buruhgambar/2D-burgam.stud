"""Kombinasi yang memuat respons spektrum.

Hasil respons spektrum tidak bertanda, jadi kombinasinya berupa rentang: bagian statik ditambah
dan dikurangi hasil spektrum. Di model, faktornya disimpan dengan kunci RS.
"""
import numpy as np

RS = "RS"


def faktor_rs(c):
    return abs(float(c["faktor"].get(RS) or 0))


def dipakai(m):
    return any(faktor_rs(c) for c in m.get("kombinasi", []))


def arah_baku(e):
    """-1 untuk batang yang digambar terbalik terhadap urutan baku desain (kiri ke kanan, bawah ke atas)."""
    return -1.0 if e.c < -1e-6 or (abs(e.c) <= 1e-6 and e.s < 0) else 1.0


def _di(b, q, s):
    return np.interp(s, b["s"], b[q])


def rentang(statik, spek, f):
    """Set hasil berupa nilai terbesar dan terkecil, untuk ditampilkan."""
    h = {"jenis": "selubung", "batang": {}, "titik": {}, "reaksi": {}, "statik": statik, "fRS": f, "rentangReaksi": {}}
    for i, b in statik["batang"].items():
        r = {"s": b["s"]}
        for q in "NVM":
            a, d = np.array(b[q], float), f * _di(spek["batang"][i], q, b["s"])
            r[q + "maks"], r[q + "min"] = (a + d).tolist(), (a - d).tolist()
        h["batang"][i] = r
    for i, r in statik["reaksi"].items():
        a, d = np.array(r, float), f * np.array(spek["reaksi"].get(i, (0, 0, 0)), float)
        h["rentangReaksi"][i] = [(a + d).tolist(), (a - d).tolist()]
    return h


def pasang(m, hasil):
    """Ubah hasil linear dan P-Delta setiap kombinasi yang memuat respons spektrum menjadi rentang."""
    spek = hasil["spektrum"]["set"]
    for c in m.get("kombinasi", []):
        f, k = faktor_rs(c), "c:" + c["id"]
        if f:
            for sets in (hasil.get("linear"), hasil.get("pdelta")):
                if sets and k in sets and "statik" not in sets[k]:
                    sets[k] = rentang(sets[k], spek, f)


def selubung(R, sets, kunci):
    """Selubung semua kombinasi linear."""
    out = {}
    for e in R.ele:
        b = [sets[k]["batang"][e.id] for k in kunci]
        out[e.id] = {"s": b[0]["s"]}
        for q in "NVM":
            out[e.id][q + "maks"] = np.max([z.get(q + "maks") or z[q] for z in b], axis=0).tolist()
            out[e.id][q + "min"] = np.min([z.get(q + "min") or z[q] for z in b], axis=0).tolist()
    return out


def varian(R, nama, s, spek):
    """Set gaya untuk desain. Kombinasi dengan spektrum menjadi empat, karena tanda N dan M tidak saling terikat."""
    if "statik" not in s:
        return [(nama, s)]
    st, f, arah = s["statik"], s["fRS"], {e.id: arah_baku(e) for e in R.ele}
    hasil = []
    for a in (1, -1):
        for b in (1, -1):
            v = {"batang": {}, "titik": st["titik"], "reaksi": {}, "bidang": {}}
            for i, q in st["batang"].items():
                N, V, M = (np.array(q[k], float) for k in "NVM")
                dN, dV, dM = (f * _di(spek["batang"][i], k, q["s"]) for k in "NVM")
                v["batang"][i] = {**{k: q[k] for k in ("s", "dx", "dy")}, "N": N + a * dN,
                                  "V": V + np.where(V >= 0, 1, -1) * dV, "M": M + b * arah[i] * dM}
            for i, q in (st.get("bidang") or {}).items():
                p = q.get("potong")
                r = (spek.get("bidang") or {}).get(i, {}).get("potong")
                v["bidang"][i] = {"potong": p and r and [{**x, "N": x["N"] + a * f * y["N"], "V": x["V"] + (1 if x["V"] >= 0 else -1) * f * y["V"],
                                                          "M": x["M"] + b * f * y["M"]} for x, y in zip(p, r)]}
            hasil.append((f"{nama} ({'tarik' if a > 0 else 'tekan'} {'M+' if b > 0 else 'M−'})", v))
    return hasil
