# -*- mode: python ; coding: utf-8 -*-
# PyInstaller : compile le serveur local Gesti-Fact (Django + SQLite + waitress) en exécutable Windows.
#   .venv\Scripts\pyinstaller gestifact-server.spec --noconfirm
from PyInstaller.utils.hooks import collect_data_files, collect_submodules

EXCLUDED = ("django.contrib.gis", "django.contrib.postgres", "django.db.backends.postgresql",
            "django.db.backends.mysql", "django.db.backends.oracle", "psycopg")


def keep(name):
    return not name.startswith(EXCLUDED) and ".tests" not in name


hiddenimports = []
for package in ("config", "accounts", "invoices", "django", "rest_framework", "rest_framework_simplejwt",
                "corsheaders", "waitress", "num2words", "dotenv"):
    hiddenimports += collect_submodules(package, filter=keep)

datas = []
for package in ("django", "rest_framework", "rest_framework_simplejwt", "reportlab", "num2words"):
    datas += collect_data_files(package, excludes=["**/tests/**", "**/*.po"])

a = Analysis(
    ["desktop_server.py"],
    pathex=["."],
    datas=datas,
    hiddenimports=hiddenimports,
    excludes=["tkinter", "psycopg", "psycopg_binary", "django.contrib.gis", "pytest"],
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="gestifact-server",
    console=False,
    upx=False,
)
coll = COLLECT(exe, a.binaries, a.datas, strip=False, upx=False, name="gestifact-server")
