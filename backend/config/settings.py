"""Configuration Django de Gesti-Fact."""
import os
from datetime import timedelta
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
# Le fichier .env sert au développement ; l'application de bureau (Setup.exe) a sa propre configuration
if os.getenv("GESTIFACT_DESKTOP", "").lower() not in ("1", "true", "yes", "on"):
    load_dotenv(BASE_DIR / ".env")


def env_bool(name, default=False):
    return os.getenv(name, str(default)).lower() in ("1", "true", "yes", "on")


def env_list(name, default=""):
    return [item.strip() for item in os.getenv(name, default).split(",") if item.strip()]


ON_VERCEL = bool(os.getenv("VERCEL"))
# Application de bureau (Setup.exe) : serveur local 127.0.0.1, base SQLite dans le dossier utilisateur
DESKTOP = env_bool("GESTIFACT_DESKTOP")
# Dossier des données locales (base SQLite, clé secrète)
DATA_DIR = Path(os.getenv("GESTIFACT_DATA_DIR") or BASE_DIR)
DATA_DIR.mkdir(parents=True, exist_ok=True)
# Dossier de l'interface web compilée (expo export) servie par Django en mode bureau
FRONTEND_DIR = Path(os.getenv("GESTIFACT_FRONTEND_DIR")) if os.getenv("GESTIFACT_FRONTEND_DIR") else None

DEV_SECRET_KEY = "dev-insecure-change-me-0123456789-abcdefghijklmnop"


def desktop_secret_key():
    """Clé secrète propre à chaque PC, générée au premier lancement et conservée dans DATA_DIR."""
    key_file = DATA_DIR / "secret.key"
    if key_file.exists():
        return key_file.read_text(encoding="utf-8").strip()
    import secrets

    key = secrets.token_urlsafe(50)
    key_file.write_text(key, encoding="utf-8")
    return key


SECRET_KEY = os.getenv("DJANGO_SECRET_KEY") or (desktop_secret_key() if DESKTOP else DEV_SECRET_KEY)
DEBUG = env_bool("DJANGO_DEBUG", not ON_VERCEL and not DESKTOP)
ALLOWED_HOSTS = env_list(
    "DJANGO_ALLOWED_HOSTS",
    ".vercel.app" if ON_VERCEL else "localhost,127.0.0.1" if DESKTOP else "localhost,127.0.0.1,0.0.0.0,*",
)
CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS", "https://*.vercel.app")

if not DEBUG and SECRET_KEY == DEV_SECRET_KEY:
    raise ImproperlyConfigured("Définissez DJANGO_SECRET_KEY dans les variables d'environnement de production.")

if ON_VERCEL:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "rest_framework_simplejwt.token_blacklist",
    "corsheaders",
    "accounts",
    "invoices",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

# Base de données :
# - par défaut : SQLite embarquée (fichier gestifact.sqlite3 dans DATA_DIR), aucun serveur ni Internet requis
# - DATABASE_URL (Neon / Vercel) en production en ligne
# - DB_ENGINE=postgres + variables POSTGRES_* pour un PostgreSQL local
if os.getenv("DATABASE_URL"):
    url = urlparse(os.environ["DATABASE_URL"])
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": url.path.lstrip("/"),
            "USER": unquote(url.username or ""),
            "PASSWORD": unquote(url.password or ""),
            "HOST": url.hostname,
            "PORT": url.port or 5432,
            "OPTIONS": {key: values[0] for key, values in parse_qs(url.query).items() if key == "sslmode"},
            "CONN_MAX_AGE": 0,
        }
    }
elif os.getenv("DB_ENGINE", "sqlite").lower() in ("sqlite", "sqlite3"):
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": DATA_DIR / "gestifact.sqlite3",
            # Attente en cas d'écriture concurrente plutôt qu'une erreur « database is locked »
            "OPTIONS": {"timeout": 20},
        }
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.getenv("POSTGRES_DB", "gestifact"),
            "USER": os.getenv("POSTGRES_USER", "postgres"),
            "PASSWORD": os.getenv("POSTGRES_PASSWORD", ""),
            "HOST": os.getenv("POSTGRES_HOST", "localhost"),
            "PORT": os.getenv("POSTGRES_PORT", "5432"),
        }
    }

AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 6}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
]

LANGUAGE_CODE = "fr-fr"
TIME_ZONE = os.getenv("TIME_ZONE", "Africa/Abidjan")
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ("accounts.authentication.ActivityJWTAuthentication",),
    "DEFAULT_PERMISSION_CLASSES": ("rest_framework.permissions.IsAuthenticated",),
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 20,
    # Limite les tentatives de réinitialisation par code de récupération (anti force brute)
    "DEFAULT_THROTTLE_RATES": {"password_reset": os.getenv("PASSWORD_RESET_RATE", "10/hour")},
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(hours=int(os.getenv("JWT_ACCESS_HOURS", "8"))),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=int(os.getenv("JWT_REFRESH_DAYS", "7"))),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "AUTH_HEADER_TYPES": ("Bearer",),
}

# CORS : le frontend Expo (web) tourne sur un autre port
CORS_ALLOW_ALL_ORIGINS = env_bool("CORS_ALLOW_ALL", DEBUG)
CORS_ALLOWED_ORIGINS = env_list("CORS_ALLOWED_ORIGINS", "http://localhost:8081,http://localhost:19006")
CORS_EXPOSE_HEADERS = ["Content-Disposition"]

# Un utilisateur est considéré « en ligne » s'il a fait une requête dans ce délai
ONLINE_WINDOW_MINUTES = int(os.getenv("ONLINE_WINDOW_MINUTES", "5"))
