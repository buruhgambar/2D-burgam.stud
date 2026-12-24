"""Server lokal burgam.stud: melayani halaman dan menjalankan analisis.

Jalankan: python backend/server.py [--tanpa-browser]
"""
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import webbrowser

import uvicorn
from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

import proyek
from pekerja import _bersih
from penampang import Galat
from sesi import HITUNG, UMUM, Sesi, Tolak

SINI = os.path.dirname(os.path.abspath(__file__))
WEB = os.path.join(os.path.dirname(SINI), "frontend", "dist")
PORT = int(os.environ.get("BURGAM_PORT", 8127))
KERJA = tempfile.mkdtemp(prefix="burgam_")

def _sidik():
    """Waktu ubah terakhir kode mesin; dipakai untuk mengenali server yang masih memakai kode lama."""
    return max(os.path.getmtime(os.path.join(SINI, f)) for f in os.listdir(SINI) if f.endswith(".py"))


MULAI = _sidik()
app = FastAPI(title="burgam.stud")
sesi, server = Sesi(KERJA), None


@app.middleware("http")
async def hanya_lokal(minta: Request, lanjut):
    """Tolak permintaan dari situs lain yang diarahkan ke alamat lokal ini."""
    host = (minta.headers.get("host") or "").rsplit(":", 1)[0]
    asal = minta.headers.get("origin")
    if host not in ("127.0.0.1", "localhost") or (asal and not re.match(r"^http://(127\.0\.0\.1|localhost)(:\d+)?$", asal)):
        return JSONResponse({"pesan": "Ditolak."}, 403)
    r = await lanjut(minta)
    if not minta.url.path.startswith("/assets/"):
        r.headers["Cache-Control"] = "no-cache"
    return r


@app.exception_handler(Galat)
async def galat(_, e):
    return JSONResponse({"pesan": str(e)}, 400)


@app.exception_handler(KeyError)
@app.exception_handler(TypeError)
@app.exception_handler(ValueError)
async def data_salah(_, e):
    return JSONResponse({"pesan": f"Data belum lengkap atau salah ({type(e).__name__}: {e})."}, 400)


@app.exception_handler(Tolak)
async def tolak(_, e):
    return JSONResponse({"pesan": e.pesan}, e.kode)


@app.post("/api/jalankan")
async def jalankan(minta: Request):
    return await run_in_threadpool(sesi.jalankan, await minta.json())


@app.get("/api/status/{i}")
def status(i: str):
    return sesi.status(i)


@app.get("/api/hasil/{i}")
def hasil(i: str):
    return FileResponse(sesi.hasil(i), media_type="application/json")


@app.get("/api/matriks/{i}")
def matriks_csv(i: str, bebas: bool = False, ringkas: bool = False):
    return StreamingResponse((b.encode() for b in sesi.matriks(i, bebas, ringkas)), media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": "attachment"})


@app.post("/api/batal/{i}")
def batal(i: str):
    return sesi.batal(i)


@app.post("/api/desain/{i}")
async def desain_elemen(i: str, minta: Request):
    return JSONResponse(await run_in_threadpool(sesi.desain, i, await minta.json()))


def _umum(nama):
    async def f(minta: Request):
        d = await minta.json()

        def kerja():
            with HITUNG:
                return _bersih(UMUM[nama](d))
        return JSONResponse(await run_in_threadpool(kerja))
    app.post("/api/" + nama)(f)


for _n in UMUM:
    _umum(_n)


@app.get("/api/proyek")
def proyek_daftar():
    return proyek.daftar()


@app.post("/api/proyek/buka")
async def proyek_buka(minta: Request):
    return proyek.buka((await minta.json())["nama"])


@app.post("/api/proyek/simpan")
async def proyek_simpan(minta: Request):
    d = await minta.json()
    return proyek.simpan(d["nama"], d["model"], bool(d.get("timpa")))


@app.post("/api/proyek/buang")
async def proyek_buang(minta: Request):
    return proyek.buang((await minta.json())["nama"])


@app.post("/api/proyek/folder")
def proyek_folder():
    os.makedirs(proyek.AKAR, exist_ok=True)
    if hasattr(os, "startfile"):
        os.startfile(proyek.AKAR)
    return {"ok": True}


@app.get("/api/hidup")
def hidup():
    return {"aplikasi": "burgam.stud", "usang": _sidik() > MULAI + 1e-3}


@app.post("/api/keluar")
def keluar():
    if server:
        server.should_exit = True
    return {"ok": True}


if os.path.isdir(WEB):
    app.mount("/", StaticFiles(directory=WEB, html=True))


def _gantikan(alamat):
    """Akhiri server burgam.stud lama yang kodenya sudah usang. True bila tempatnya sudah kosong."""
    try:
        with urllib.request.urlopen(alamat + "/api/hidup", timeout=5) as f:
            d = json.load(f)
    except Exception:
        return False
    if d.get("aplikasi") != "burgam.stud" or d.get("usang") is False:
        return False
    print("Aplikasi yang sedang berjalan masih versi lama, jadi diganti dengan yang baru.")
    try:
        urllib.request.urlopen(urllib.request.Request(alamat + "/api/keluar", b"", method="POST"), timeout=5).close()
    except Exception:                        # versi lama belum mengenal perintah keluar
        for b in subprocess.run(["netstat", "-ano", "-p", "TCP"], capture_output=True, text=True).stdout.splitlines():
            k = b.split()
            if len(k) >= 5 and k[1] == f"127.0.0.1:{PORT}" and k[2].endswith(":0") and int(k[-1]) != os.getpid():
                subprocess.run(["taskkill", "/PID", k[-1], "/F"], capture_output=True)
    for _ in range(50):
        with socket.socket() as s:
            if s.connect_ex(("127.0.0.1", PORT)) != 0:
                return True
        time.sleep(0.2)
    return False


def main():
    global server
    alamat = f"http://127.0.0.1:{PORT}"
    buka = "--tanpa-browser" not in sys.argv
    with socket.socket() as s:
        terisi = s.connect_ex(("127.0.0.1", PORT)) == 0
    if terisi and not _gantikan(alamat):
        print(f"Aplikasi sudah berjalan di {alamat}")
        if buka:
            webbrowser.open(alamat)
        return
    if not os.path.isdir(WEB):
        print("Halaman belum dibangun. Jalankan 'npm install' lalu 'npm run build' di folder frontend.")
        return
    print(f"burgam.stud berjalan di {alamat}\nBiarkan jendela ini terbuka. Tutup jendela untuk mengakhiri.")
    if buka:
        threading.Timer(1.0, webbrowser.open, [alamat]).start()
    try:
        server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=PORT, log_level="warning"))
        server.run()
    finally:
        sesi.bersihkan()
        shutil.rmtree(KERJA, ignore_errors=True)


if __name__ == "__main__":
    main()
