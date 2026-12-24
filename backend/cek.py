"""Pemeriksaan model sebelum analisis: kesalahan yang menghentikan hitungan dan hal yang patut dicurigai."""
import math

from penampang import Galat, Penampang
from rangka import Rangka


def periksa(m):
    d = []

    def catat(tingkat, pesan, titik=(), batang=(), bidang=(), **lain):
        d.append({**lain, "tingkat": tingkat, "pesan": pesan, "titik": list(titik), "batang": list(batang), "bidang": list(bidang)})
    salah, awas = (lambda *a, **k: catat("salah", *a, **k)), (lambda *a, **k: catat("awas", *a, **k))
    T = {t["id"]: t for t in m["titik"]}
    B, D = m.get("batang", []), m.get("bidang", [])
    if not B and not D:
        salah("Belum ada batang atau bidang.")
        return d
    kasus = {k["id"]: k for k in m["kasus"]}
    nama = lambda k: kasus[k].get("nama", k) if k in kasus else k

    # penampang dan material
    mat = {x["id"]: x for x in m["material"]}
    pen = {p["id"]: p for p in m["penampang"]}
    for pid in {b.get("penampang") for b in B}:
        pakai = [b["id"] for b in B if b.get("penampang") == pid]
        if pid not in pen:
            salah("Penampang belum dipilih.", batang=pakai)
            continue
        try:
            Penampang(pen[pid], mat)
        except Galat as g:
            salah(f"Penampang {pen[pid].get('nama')}: {g}", batang=pakai)

    # geometri batang
    ujung = {}
    for b in B:
        k = frozenset((b["i"], b["j"]))
        ujung.setdefault(k, []).append(b["id"])
    for k, v in ujung.items():
        if len(v) > 1:
            salah(f"{len(v)} batang menempati tempat yang sama. Hapus salah satunya.", batang=v)
    L = {b["id"]: math.dist((T[b["i"]]["x"], T[b["i"]]["y"]), (T[b["j"]]["x"], T[b["j"]]["y"])) for b in B if b["i"] in T and b["j"] in T}
    if L:
        rata = sorted(L.values())[len(L) // 2]
        pendek = [i for i, v in L.items() if v < 0.02 * rata]
        if pendek:
            awas("Batang ini jauh lebih pendek daripada yang lain. Mungkin ada titik yang seharusnya digabung.", batang=pendek)
    ts = list(T.values())
    for i, a in enumerate(ts):
        for b in ts[i + 1:]:
            if abs(a["x"] - b["x"]) < 0.02 and math.dist((a["x"], a["y"]), (b["x"], b["y"])) < 0.02:
                awas(f"Titik {a['id']} dan {b['id']} sangat berdekatan tetapi tidak tersambung.", titik=[a["id"], b["id"]])
    if len(B) <= 400:
        for i, a in enumerate(B):
            for b in B[i + 1:]:
                if a["id"] in L and b["id"] in L:
                    _silang(a, b, T, salah, awas)
    for t in ts:                                        # titik di tengah batang yang tidak tersambung
        for b in B:
            if b["id"] in L and t["id"] not in (b["i"], b["j"]):
                p, q = T[b["i"]], T[b["j"]]
                r = ((t["x"] - p["x"]) * (q["x"] - p["x"]) + (t["y"] - p["y"]) * (q["y"] - p["y"])) / L[b["id"]]**2
                if 1e-3 < r < 1 - 1e-3 and math.hypot(p["x"] + r * (q["x"] - p["x"]) - t["x"], p["y"] + r * (q["y"] - p["y"]) - t["y"]) < 1e-3:
                    awas(f"Titik {t['id']} berada di atas batang {b['id']} tetapi tidak tersambung.", titik=[t["id"]], batang=[b["id"]])

    _jaring(T, D, salah)

    # bagian struktur yang terpisah
    induk = {t: t for t in T}

    def akar(x):
        while induk[x] != x:
            induk[x] = induk[induk[x]]
            x = induk[x]
        return x
    for q in [(b["i"], b["j"]) for b in B] + [z for b in D for z in zip(b["titik"], b["titik"][1:])]:
        if q[0] in induk and q[1] in induk:
            induk[akar(q[0])] = akar(q[1])
    tumpu = {t["id"] for t in ts if t.get("tumpuan") or any((t.get("pegas") or {}).get(k) for k in ("kx", "ky", "kr", "k"))}
    for b in D:
        for i, ya in enumerate(b.get("tumpuTepi") or []):
            if ya:
                tumpu |= {b["titik"][i], b["titik"][(i + 1) % len(b["titik"])]}
    bagian = {}
    for t in T:
        bagian.setdefault(akar(t), set()).add(t)
    if not tumpu:
        salah("Belum ada tumpuan.")
    else:
        for g in bagian.values():
            if not g & tumpu:
                salah("Bagian struktur ini tidak terhubung ke tumpuan mana pun.", titik=sorted(g))

    # beban
    beban = [(q["kasus"], bool(q.get("fx") or q.get("fy") or q.get("mz"))) for q in m.get("bebanTitik", [])] + \
            [(q["kasus"], bool(q.get("q") or q.get("q1") or q.get("q2") or q.get("p") or q.get("atas") or q.get("bawah"))) for q in m.get("bebanBatang", [])] + \
            [(q["kasus"], bool(q.get("qx") or q.get("qy"))) for q in m.get("bebanBidang", [])]
    isi = {k for k, ya in beban if ya} | {k["id"] for k in m["kasus"] if k.get("beratSendiri")}
    if any(not ya for _, ya in beban):
        awas("Ada beban yang besarnya nol.")
    if not isi:
        awas("Belum ada beban, jadi semua hasil akan nol.")
    for c in m.get("kombinasi", []):
        if not any(f and (k in isi or k == "RS") for k, f in c["faktor"].items()):
            awas(f"Kombinasi {c['nama']} tidak memuat beban apa pun.")
    for k in kasus:
        if k in isi and m.get("kombinasi") and not any(c["faktor"].get(k) for c in m["kombinasi"]):
            awas(f"Kasus {nama(k)} berisi beban tetapi tidak dipakai di kombinasi mana pun.")
    if isi and not any(k.get("beratSendiri") for k in m["kasus"]):
        awas("Berat sendiri tidak dihitung. Isi faktornya di Kasus beban kalau diperlukan.")
    ganda = {}
    for q in m.get("bebanBatang", []):
        ganda.setdefault((q["batang"], repr({k: v for k, v in q.items() if k != "id"})), []).append(q)
    dobel = sorted({k[0] for k, v in ganda.items() if len(v) > 1})
    if dobel:
        awas("Ada beban batang yang persis sama lebih dari satu kali.", batang=dobel)
    if any(b.get("sendi") for b in B) and not any((m["analisis"].get(k) or {}).get("aktif") for k in ("pushover", "riwayat")):
        awas("Sendi plastis hanya bekerja pada pushover dan riwayat waktu, sedangkan keduanya tidak aktif.")

    _analisis(m, salah, awas)
    if not any(x["tingkat"] == "salah" and "dialog" not in x for x in d):     # kestabilan lewat matriks kekakuan
        try:
            R = Rangka(m).siapkan()
            for b in D:
                sudut = set(b["titik"])
                for e, q in zip(R.ele, B):
                    if (q["i"] in sudut) != (q["j"] in sudut) and not R.jepit[e.i, 2] and not R.jepit[e.j, 2]:
                        awas("Sambungan batang ke bidang tidak menyalurkan momen.", batang=[q["id"]], bidang=[b["id"]])
        except Galat as g:
            t = next((i for i in T if f"titik {i} " in str(g)), None)
            salah(str(g), titik=[t] if t else [])
    return d


def _bagi(b, k):
    if len(b["titik"]) == 3:
        return max(int(b.get("nx") or 1), int(b.get("ny") or 1))
    return int((b.get("nx") if k % 2 == 0 else b.get("ny")) or 1)


def _jaring(T, D, salah):
    """Bidang bersebelahan hanya menyatu bila titik jaring di garis pertemuannya sama."""
    sisi = []
    for b in D:
        p = [(T[t]["x"], T[t]["y"]) for t in b["titik"] if t in T]
        for k in range(len(p)):
            a, c, n = p[k], p[(k + 1) % len(p)], _bagi(b, k)
            sisi.append((b["id"], a, c, [(a[0] + (c[0] - a[0]) * i / n, a[1] + (c[1] - a[1]) * i / n) for i in range(n + 1)]))
    sudah = set()
    for i, (u, a, c, p) in enumerate(sisi):
        L = math.dist(a, c)
        if L < 1e-9:
            continue
        e = ((c[0] - a[0]) / L, (c[1] - a[1]) / L)
        s = lambda q: (q[0] - a[0]) * e[0] + (q[1] - a[1]) * e[1]
        for v, a2, c2, p2 in sisi[i + 1:]:
            if v == u or (u, v) in sudah or any(abs((q[1] - a[1]) * e[0] - (q[0] - a[0]) * e[1]) > 1e-4 for q in (a2, c2)):
                continue
            lo, hi = max(0.0, min(s(a2), s(c2))), min(L, max(s(a2), s(c2)))
            if hi - lo < 1e-3:
                continue
            x, y = (sorted(round(s(q), 4) for q in d if lo - 1e-4 <= s(q) <= hi + 1e-4) for d in (p, p2))
            if len(x) != len(y) or any(abs(q - r) > 2e-4 for q, r in zip(x, y)):
                sudah.add((u, v))
                salah(f"Titik jaring bidang {u} dan {v} tidak bertemu di sisi pertemuannya, jadi keduanya tidak menyatu. "
                      "Samakan pembagian elemennya, atau gambar bidangnya dengan sudut yang saling bertemu.", bidang=[u, v])


def _isi_beban(m, kunci):
    """Beban yang ikut dalam kasus ('k:DL') atau kombinasi ('c:K1')."""
    j, _, i = (kunci or "").partition(":")
    f = {i: 1} if j == "k" else next((c["faktor"] for c in m.get("kombinasi", []) if c["id"] == i), {})
    return [q for d in ("bebanTitik", "bebanBatang", "bebanBidang") for q in m.get(d) or [] if f.get(q["kasus"])]


def _mendatar(m, q):
    if "fx" in q or "qx" in q:
        return bool(q.get("fx") or q.get("qx") or q.get("mz"))
    if q.get("arah") in ("Y", "YP") and q.get("tipe") not in ("momen", "suhu"):
        return False
    return True


def _analisis(m, salah, awas):
    """Pengaturan analisis yang pasti gagal lebih baik diketahui sebelum menunggu lama."""
    A = m.get("analisis") or {}
    sendi = any(b.get("sendi") for b in m.get("batang", []))
    q = A.get("pushover") or {}
    if q.get("aktif"):
        s = lambda t: salah("Pushover: " + t, dialog="pushover")
        if not q.get("dorong"):
            s("pola beban dorong belum dipilih.")
        elif not q["dorong"].startswith("auto-") and not _isi_beban(m, q["dorong"]):
            i = q["dorong"][2:]
            nama = next((k.get("nama") or i for k in [*m["kasus"], *m.get("kombinasi", [])] if k["id"] == i), i)
            s(f"{nama} dipilih sebagai pola beban dorong, tetapi belum berisi beban. "
              "Pilih kasus yang berisi gaya dorong, atau pakai pola otomatis.")
        elif q.get("dorong") == q.get("tetap"):
            s("beban tetap dan beban dorong tidak boleh sama, karena bebannya terhitung dua kali.")
        t = next((t for t in m["titik"] if t["id"] == q.get("titik")), None)
        if not t:
            s("titik kontrol belum dipilih.")
        elif t.get("tumpuan") in ("jepit", "sendi"):
            s("titik kontrol berada di tumpuan, jadi tidak bisa bergerak.")
        if q.get("arah", "x") == "x" and (q.get("dorong") or "auto-")[:5] != "auto-" and _isi_beban(m, q["dorong"]) and not any(_mendatar(m, b) for b in _isi_beban(m, q["dorong"])):
            awas("Pushover: titik kontrol diukur ke arah X, tetapi pola dorongnya hanya berisi beban tegak.")
        if not q.get("target"):
            s("target perpindahan tidak boleh nol.")
        if q.get("metode", "sendi") == "sendi" and not sendi:
            s("belum ada sendi plastis di batang. Pasang sendi, atau pilih metode serat.")
    q = A.get("riwayat") or {}
    if q.get("aktif"):
        s = lambda t: salah("Riwayat waktu: " + t, dialog="riwayat")
        if len(q.get("data") or []) < 2:
            s("data percepatan gempa belum diisi.")
        if not float(q.get("skala") or 1):
            s("faktor skala tidak boleh nol.")
        if q.get("metode") == "sendi" and not sendi:
            s("belum ada sendi plastis di batang. Pasang sendi, atau pilih perilaku elastis.")
    rs = [c for c in m.get("kombinasi", []) if c["faktor"].get("RS")]
    gempa = {k["id"] for k in m["kasus"] if k.get("jenis") == "gempa"}
    for c in rs:
        if any(c["faktor"].get(k) for k in gempa):
            salah(f"Kombinasi {c['nama']} memuat gempa statik dan respons spektrum sekaligus, jadi gempanya terhitung dua kali.", dialog="kombinasi")


def _silang(a, b, T, salah, awas):
    p, q, r, s = (T[k] for k in (a["i"], a["j"], b["i"], b["j"]))
    d1, d2 = (q["x"] - p["x"], q["y"] - p["y"]), (s["x"] - r["x"], s["y"] - r["y"])
    det = d1[0] * d2[1] - d1[1] * d2[0]
    w = (r["x"] - p["x"], r["y"] - p["y"])
    l1, l2 = math.hypot(*d1), math.hypot(*d2)
    if abs(det) > 1e-9 * l1 * l2:
        t, u = (w[0] * d2[1] - w[1] * d2[0]) / det, (w[0] * d1[1] - w[1] * d1[0]) / det
        if 1e-6 < t < 1 - 1e-6 and 1e-6 < u < 1 - 1e-6:
            awas(f"Batang {a['id']} dan {b['id']} bersilangan tanpa titik sambung. Biarkan kalau memang tidak tersambung.", batang=[a["id"], b["id"]])
    elif abs(w[0] * d1[1] - w[1] * d1[0]) < 1e-6 * l1 and {a["i"], a["j"]} != {b["i"], b["j"]}:
        k = sorted(((v[0] * d1[0] + v[1] * d1[1]) / l1**2 for v in (w, (s["x"] - p["x"], s["y"] - p["y"]))))
        if min(k[1], 1) - max(k[0], 0) > 1e-6:
            salah(f"Batang {a['id']} dan {b['id']} bertumpuk.", batang=[a["id"], b["id"]])
