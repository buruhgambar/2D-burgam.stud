"""Versi online burgam.stud: tampilan React yang sama, dipasang sebagai komponen Streamlit.

Coba di PC: jalankan "coba versi online.bat".
"""
import base64
import gzip
import os
import sys
import tempfile

import streamlit as st
import streamlit.components.v1 as components

SINI = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(SINI, "backend")] if os.path.join(SINI, "backend") not in sys.path else []

import sesi  # noqa: E402

st.set_page_config(page_title="burgam.stud", page_icon=os.path.join(SINI, "frontend", "dist", "logo_hitam.png"), layout="wide")
# halaman React memenuhi seluruh layar; hiasan bawaan Streamlit disembunyikan
st.markdown("""<style>
header[data-testid="stHeader"],[data-testid="stToolbar"],[data-testid="stDecoration"],[data-testid="stStatusWidget"],footer{display:none!important}
.stApp,[data-testid="stMain"]{overflow:hidden}
[data-testid="stMainBlockContainer"]{padding:0!important;max-width:none!important}
[data-testid="stVerticalBlock"]{gap:0!important}
[data-testid="stElementContainer"]:has(style){display:none}
iframe{position:fixed;inset:0;width:100vw!important;height:100vh!important;height:100dvh!important;border:0;z-index:10}
</style>""", unsafe_allow_html=True)


@st.cache_resource(show_spinner=False)
def _pusat_versi(versi):
    # versi: waktu ubah kode mesin, supaya pembaruan dari GitHub memakai antrean dan sesi yang baru
    return sesi.Pusat(tempfile.mkdtemp(prefix="burgam_online_"), maks=int(os.environ.get("BURGAM_BERSAMAAN", 2)),
                      batas_waktu=float(os.environ.get("BURGAM_BATAS_DETIK", 600)))


def _pusat():
    return _pusat_versi(os.path.getmtime(sesi.__file__))


def _bungkus(id_, kode, teks):
    if len(teks) < 20000:
        return {"id": id_, "kode": kode, "isi": teks, "gz": False}
    return {"id": id_, "kode": kode, "isi": base64.b64encode(gzip.compress(teks.encode(), 5)).decode(), "gz": True}


halaman = components.declare_component("burgam", path=os.path.join(SINI, "frontend", "dist"))
ini = st.session_state
if "sesi" not in ini:
    ini.sesi, ini.jawaban = _pusat().baru(), None
permintaan = halaman(jawaban=ini.jawaban, key="burgam", default=None)
if permintaan and permintaan["id"] != (ini.jawaban or {}).get("id"):
    _pusat().catat(ini.sesi)
    kode, teks = sesi.layani(ini.sesi, permintaan["alamat"], permintaan["isi"])
    ini.jawaban = _bungkus(permintaan["id"], kode, teks)
    st.rerun()
