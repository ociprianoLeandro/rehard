import os
import re
from secrets import token_hex, token_urlsafe

from django.conf import settings
from django.core.management.base import CommandError

from accounts.models import Role, User


def require_isolated_database():
    database = settings.DATABASES["default"]
    if (
        os.getenv("QA_E2E") != "1"
        or not settings.DEBUG
        or database["HOST"] != "db"
        or database["USER"] != "qa_e2e"
        or not re.fullmatch(r"rehard_e2e_[0-9a-f]{12}", database["NAME"])
    ):
        raise CommandError("Execute somente com o Compose isolado de QA E2E.")


def create_account(payload):
    role = {"user": Role.USER, "technician": Role.TECHNICIAN, "admin": Role.ADMIN}[
        payload.get("profile", "user")
    ]
    email = f"qa-{token_hex(8)}@example.test"
    password = token_urlsafe(24)
    create = User.objects.create_superuser if role == Role.ADMIN else User.objects.create_user
    create(email, password, name=f"QA {role.label}", role=role)
    return {"email": email, "password": password}
