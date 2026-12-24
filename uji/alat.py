"""Pembuat model kecil untuk pengujian."""
BAJA = {"id": "B", "nama": "BJ37", "jenis": "baja", "E": 200000, "gamma": 78.5, "fy": 240, "alfa": 1.2e-5, "nu": 0.3}
BETON = {"id": "C", "nama": "fc25", "jenis": "beton", "E": 23500, "gamma": 24, "fc": 25, "alfa": 1e-5, "nu": 0.2}
TUL = {"id": "T", "nama": "BJTS420", "jenis": "tulangan", "E": 200000, "gamma": 78.5, "fy": 420}


def umum(A, I, h=300, **k):
    return {"id": "P", "nama": "P", "jenis": "umum", "material": "B", "A": A, "I": I, "h": h, **k}


def model(titik, batang, pen=None, **k):
    """titik: [(x, y, tumpuan)], batang: [(i, j, tambahan)]."""
    m = {"material": [BAJA, BETON, TUL], "penampang": [pen] if isinstance(pen, dict) else pen or [umum(1e4, 1e8)],
         "titik": [{"id": f"N{i + 1}", "x": t[0], "y": t[1], "tumpuan": t[2] if len(t) > 2 else "",
                    **(t[3] if len(t) > 3 else {})} for i, t in enumerate(titik)],
         "batang": [{"id": f"B{i + 1}", "i": f"N{b[0]}", "j": f"N{b[1]}", "penampang": "P", **(b[2] if len(b) > 2 else {})}
                    for i, b in enumerate(batang)],
         "kasus": [{"id": "DL", "nama": "Mati"}], "kombinasi": [], "bebanTitik": [], "bebanBatang": [], "analisis": {}}
    m.update(k)
    return m


def bt(titik, fx=0, fy=0, mz=0, kasus="DL"):
    return {"titik": f"N{titik}", "kasus": kasus, "fx": fx, "fy": fy, "mz": mz}


def bb(batang, tipe, kasus="DL", **k):
    return {"batang": f"B{batang}", "kasus": kasus, "tipe": tipe, **k}
