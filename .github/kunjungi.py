"""Buka aplikasi dengan browser sungguhan; tekan tombol bangunkan bila sedang tidur."""
import os
import re
import sys
import time

from playwright.sync_api import sync_playwright

ALAMAT = os.environ["STREAMLIT_URL"].strip()


def siap(hal):
    """Tampilan burgam.stud berada di bingkai komponen, yang bisa bersarang di dalam bingkai lain."""
    for f in hal.frames:
        try:
            if f.locator(".merek").count():
                return True
        except Exception:                    # bingkai sedang dimuat ulang
            pass
    return False


with sync_playwright() as p:
    browser = p.chromium.launch(channel=os.environ.get("BROWSER_CHANNEL") or None)
    hal = browser.new_page()
    hal.goto(ALAMAT, wait_until="domcontentloaded", timeout=120_000)
    akhir = time.time() + 360
    while time.time() < akhir and not siap(hal):
        tombol = hal.get_by_role("button", name=re.compile("get this app back up", re.I))
        if tombol.count():
            print("Aplikasi sedang tidur, dibangunkan.")
            tombol.first.click()
        hal.wait_for_timeout(5000)
    ok = siap(hal)
    if ok:
        hal.wait_for_timeout(15_000)         # sambungan dibiarkan terbuka sebentar supaya terhitung sebagai kunjungan
    browser.close()
print("Aplikasi bangun." if ok else "Aplikasi tidak terbuka dalam 6 menit.")
sys.exit(0 if ok else 1)
