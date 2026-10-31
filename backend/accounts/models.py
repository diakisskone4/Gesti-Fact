from datetime import timedelta

import hashlib
import hmac
import secrets

from django.conf import settings
from django.contrib.auth.models import AbstractUser, UserManager
from django.db import models
from django.utils import timezone

# Alphabet sans caractères ambigus (0/O, 1/I/L) pour un code facile à recopier
RECOVERY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def normalize_recovery_code(code):
    return "".join(ch for ch in str(code or "").upper() if ch.isalnum())


def hash_recovery_code(code, salt=None):
    # Code aléatoire de 12 caractères (~59 bits) : un SHA-256 salé suffit (pas besoin d'un hachage lent)
    salt = salt or secrets.token_hex(8)
    digest = hashlib.sha256(f"{salt}:{normalize_recovery_code(code)}".encode()).hexdigest()
    return f"sha256${salt}${digest}"


class EmailUserManager(UserManager):
    """Gestionnaire qui utilise l'email comme identifiant de connexion."""

    def _create_user(self, username, email, password, **extra_fields):
        if not email:
            raise ValueError("L'adresse email est obligatoire.")
        email = self.normalize_email(email)
        username = username or email.split("@")[0]
        user = self.model(username=username, email=email, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_user(self, email, password=None, username=None, **extra_fields):
        extra_fields.setdefault("is_staff", False)
        extra_fields.setdefault("is_superuser", False)
        return self._create_user(username, email, password, **extra_fields)

    def create_superuser(self, email, password=None, username=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("role", User.Role.DEVELOPER)
        return self._create_user(username, email, password, **extra_fields)


class User(AbstractUser):
    class Role(models.TextChoices):
        USER = "user", "Utilisateur"
        DEVELOPER = "developer", "Développeur"

    email = models.EmailField("email", unique=True)
    username = models.CharField("nom d'utilisateur", max_length=150)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.USER)
    phone = models.CharField("téléphone", max_length=30, blank=True)
    last_seen = models.DateTimeField("dernière activité", null=True, blank=True)
    is_connected = models.BooleanField("connecté", default=False)
    # Code de récupération (haché comme un mot de passe) : permet de réinitialiser
    # le mot de passe hors ligne, sans email
    recovery_code_hash = models.CharField(max_length=128, blank=True, editable=False)

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["username"]

    objects = EmailUserManager()

    class Meta:
        verbose_name = "utilisateur"
        ordering = ["-last_seen", "-date_joined"]

    def __str__(self):
        return self.get_full_name() or self.email

    @property
    def is_developer(self):
        return self.is_superuser or self.role == self.Role.DEVELOPER

    def generate_recovery_code(self, save=True):
        """Crée un nouveau code (ex. 7KQ2-M9XA-PR4T) et invalide l'ancien. Le code clair n'est jamais stocké."""
        raw = "".join(secrets.choice(RECOVERY_ALPHABET) for _ in range(12))
        self.recovery_code_hash = hash_recovery_code(raw)
        if save:
            self.save(update_fields=["recovery_code_hash"])
        return "-".join(raw[i:i + 4] for i in range(0, 12, 4))

    def check_recovery_code(self, code):
        try:
            _, salt, _ = self.recovery_code_hash.split("$")
        except ValueError:
            return False
        if not normalize_recovery_code(code):
            return False
        return hmac.compare_digest(hash_recovery_code(code, salt), self.recovery_code_hash)

    @property
    def is_online(self):
        if not self.is_connected or not self.last_seen:
            return False
        window = timedelta(minutes=settings.ONLINE_WINDOW_MINUTES)
        return timezone.now() - self.last_seen <= window


class LoginEvent(models.Model):
    class Kind(models.TextChoices):
        LOGIN = "login", "Connexion"
        LOGOUT = "logout", "Déconnexion"
        FAILED = "failed", "Échec de connexion"
        RECOVERY = "recovery", "Code de récupération généré"

    user = models.ForeignKey(User, on_delete=models.CASCADE, null=True, blank=True, related_name="login_events")
    email = models.EmailField(blank=True)
    kind = models.CharField(max_length=10, choices=Kind.choices)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "événement de connexion"
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.get_kind_display()} — {self.email} — {self.created_at:%d/%m/%Y %H:%M}"
