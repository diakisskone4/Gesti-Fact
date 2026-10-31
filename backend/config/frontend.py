"""Service de l'interface web compilée (mode bureau, sans Internet)."""
from pathlib import Path

from django.conf import settings
from django.http import Http404
from django.views.static import serve


def frontend_view(request, path=""):
    root = Path(settings.FRONTEND_DIR)
    candidate = (root / path).resolve()
    # Fichier existant (JS, polices d'icônes, images…) : servi tel quel
    if path and candidate.is_file() and root.resolve() in candidate.parents:
        response = serve(request, path, document_root=str(root))
        if path.startswith("_expo/") or path.startswith("assets/"):
            # Noms de fichiers versionnés par Expo : cache long
            response["Cache-Control"] = "public, max-age=31536000, immutable"
        return response
    if path.startswith(("api/", "admin/")):
        raise Http404
    # Application monopage (Expo Router) : toutes les routes renvoient index.html
    response = serve(request, "index.html", document_root=str(root))
    response["Cache-Control"] = "no-cache"
    return response
