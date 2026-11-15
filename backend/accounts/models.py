from django.contrib.auth.base_user import BaseUserManager
from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower


class Role(models.TextChoices):
    """Funções do sistema (seção 3.2 do documento de requisitos)."""

    USER = "USER", "Usuário"
    TECHNICIAN = "TECHNICIAN", "Técnico"
    ADMIN = "ADMIN", "Administrador"


class UserManager(BaseUserManager):
    use_in_migrations = True

    @staticmethod
    def normalize(email):
        """E-mail sempre sem espaços e em minúsculas."""
        return (email or "").strip().lower()

    def get_by_natural_key(self, email):
        # Usado pelo login: "Ana@X.com" e "ana@x.com" são a mesma conta.
        return self.get(email=self.normalize(email))

    def _create_user(self, email, password, **extra_fields):
        if not email:
            raise ValueError("O e-mail é obrigatório.")
        user = self.model(email=self.normalize(email), **extra_fields)
        user.set_password(password)  # RNF05: senha armazenada apenas como hash
        user.save(using=self._db)
        return user

    def create_user(self, email, password=None, **extra_fields):
        extra_fields.setdefault("role", Role.USER)
        extra_fields.setdefault("is_staff", False)
        extra_fields.setdefault("is_superuser", False)
        return self._create_user(email, password, **extra_fields)

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault("role", Role.ADMIN)
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        if extra_fields["is_staff"] is not True:
            raise ValueError("Superusuário precisa ter is_staff=True.")
        if extra_fields["is_superuser"] is not True:
            raise ValueError("Superusuário precisa ter is_superuser=True.")
        return self._create_user(email, password, **extra_fields)


class User(AbstractUser):
    """Usuário da plataforma, autenticado por e-mail (RF01, RF02).

    `role` define o que a pessoa pode fazer no reHard e é verificado no backend.
    `is_staff` apenas libera o painel /admin do Django (ferramenta interna).
    """

    Role = Role

    # Campos do AbstractUser que não fazem parte do domínio
    username = None
    first_name = None
    last_name = None

    email = models.EmailField("e-mail", unique=True)
    name = models.CharField("nome", max_length=150)
    role = models.CharField(
        "função", max_length=20, choices=Role.choices, default=Role.USER
    )

    # RF01 / RNF09: consentimento para tratamento de dados pessoais e fotografias.
    # Nulo apenas para contas criadas por linha de comando; o endpoint de
    # cadastro deve torná-lo obrigatório.
    privacy_consent_at = models.DateTimeField(
        "consentimento LGPD em", null=True, blank=True
    )
    privacy_consent_version = models.CharField(
        "versão do termo de privacidade", max_length=20, blank=True
    )

    USERNAME_FIELD = "email"
    EMAIL_FIELD = "email"
    REQUIRED_FIELDS = ["name"]

    objects = UserManager()

    class Meta:
        verbose_name = "usuário"
        verbose_name_plural = "usuários"
        constraints = [
            # Unicidade sem diferenciar maiúsculas, inclusive para gravações
            # que não passam pelo save() (bulk_create, update, SQL direto).
            models.UniqueConstraint(
                Lower("email"), name="accounts_user_email_ci_unique"
            ),
            # choices não são validadas pelo banco; esta constraint é.
            models.CheckConstraint(
                condition=Q(role__in=Role.values),
                name="accounts_user_role_valid",
            ),
            # Superusuário é sempre administrador.
            models.CheckConstraint(
                condition=Q(is_superuser=False) | Q(role=Role.ADMIN),
                name="accounts_user_superuser_is_admin",
            ),
        ]

    def __str__(self):
        return self.email

    def save(self, *args, **kwargs):
        # Cobre admin, serializers e qualquer outro caminho que use save().
        self.email = UserManager.normalize(self.email)
        super().save(*args, **kwargs)

    def get_full_name(self):
        return self.name

    def get_short_name(self):
        return self.name.split()[0] if self.name else self.email

    @property
    def is_technician(self):
        return self.role == Role.TECHNICIAN

    @property
    def is_platform_admin(self):
        return self.role == Role.ADMIN
