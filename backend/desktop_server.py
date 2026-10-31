"""Serveur local de Gesti-Fact pour l'application de bureau (Windows, sans Internet).

Lancé par Electron (desktop/main.js) ou à la main :
    python desktop_server.py --port 8765 --frontend ../frontend/dist

- Base SQLite embarquée dans %LOCALAPPDATA%\\Gesti-Fact (ou GESTIFACT_DATA_DIR)
- Applique les migrations au démarrage
- Sert l'API Django et l'interface web compilée sur http://127.0.0.1:<port>
"""
import argparse
import os
import sys
from pathlib import Path

FROZEN = getattr(sys, "frozen", False)
BUNDLE_DIR = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))


def default_data_dir():
    base = os.getenv("LOCALAPPDATA") or os.getenv("APPDATA") or str(Path.home())
    return Path(base) / "Gesti-Fact"


def main():
    parser = argparse.ArgumentParser(description="Serveur local Gesti-Fact")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=int(os.getenv("GESTIFACT_PORT", "8765")))
    parser.add_argument("--data-dir", default=os.getenv("GESTIFACT_DATA_DIR") or str(default_data_dir()))
    parser.add_argument("--frontend", default=os.getenv("GESTIFACT_FRONTEND_DIR") or str(BUNDLE_DIR / "web"))
    args = parser.parse_args()

    data_dir = Path(args.data_dir)
    data_dir.mkdir(parents=True, exist_ok=True)

    # Journal dans le dossier de données (l'exécutable n'a pas de console)
    if FROZEN and sys.stdout is None:
        log = open(data_dir / "server.log", "a", encoding="utf-8", buffering=1)
        sys.stdout = sys.stderr = log

    os.environ["GESTIFACT_DESKTOP"] = "1"
    os.environ["GESTIFACT_DATA_DIR"] = str(data_dir)
    os.environ.setdefault("DB_ENGINE", "sqlite")
    os.environ.setdefault("DJANGO_ALLOWED_HOSTS", f"127.0.0.1,localhost,{args.host}")
    if Path(args.frontend, "index.html").is_file():
        os.environ["GESTIFACT_FRONTEND_DIR"] = str(Path(args.frontend).resolve())
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    sys.path.insert(0, str(BUNDLE_DIR))

    import django
    from django.core.management import call_command

    django.setup()
    call_command("migrate", interactive=False, verbosity=0)

    from waitress import serve

    from config.wsgi import application

    print(f"Gesti-Fact : http://{args.host}:{args.port}/  (données : {data_dir})", flush=True)
    serve(application, host=args.host, port=args.port, threads=8, ident="Gesti-Fact")


if __name__ == "__main__":
    main()
