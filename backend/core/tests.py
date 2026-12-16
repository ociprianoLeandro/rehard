from django.apps import apps
from django.contrib import admin
from django.db import models
from django.test import SimpleTestCase, TestCase
from django.urls import reverse

from accounts.models import User


class SchemaPolicyTests(SimpleTestCase):
    """Regras de modelagem válidas para todos os apps do projeto."""

    def test_nenhum_float_field(self):
        # Valores monetários devem usar DecimalField (numeric no Postgres).
        offenders = [
            f"{model._meta.label}.{field.name}"
            for model in apps.get_models()
            for field in model._meta.get_fields()
            if isinstance(field, models.FloatField)
        ]

        self.assertEqual(offenders, [], "Use DecimalField em vez de FloatField.")


class AdminSmokeTests(TestCase):
    """Todas as telas de listagem e de cadastro do /admin carregam."""

    def setUp(self):
        self.client.force_login(
            User.objects.create_superuser("root@example.com", "x", name="Root")
        )

    def test_paginas_do_admin_carregam(self):
        for model in admin.site._registry:
            opts = model._meta
            urls = [reverse(f"admin:{opts.app_label}_{opts.model_name}_changelist")]
            if admin.site._registry[model].has_add_permission(self._request()):
                urls.append(reverse(f"admin:{opts.app_label}_{opts.model_name}_add"))
            for url in urls:
                with self.subTest(url=url):
                    self.assertEqual(self.client.get(url).status_code, 200)

    def _request(self):
        from django.test import RequestFactory

        request = RequestFactory().get("/")
        request.user = User.objects.get(email="root@example.com")
        return request


class ProductionSecretValidationTests(SimpleTestCase):
    """Um compose de homologação não deve aceitar chaves de exemplo."""

    def setUp(self):
        from config.production_checks import validate_environment
        self.validate = validate_environment
        self.good = {
            "DJANGO_DEBUG": "0",
            "DJANGO_SECRET_KEY": "mvp_secure_key_P6v*9w!e@2L#5T-rH7s=0x+3Q!8y?X5kA_fZ4mR",
            "POSTGRES_PASSWORD": "strong-password-Q7w2-random",
            "DJANGO_ALLOWED_HOSTS": "api,rehard.example.org",
            "DJANGO_CSRF_TRUSTED_ORIGINS": "https://rehard.example.org",
        }

    def test_rejeita_valores_de_exemplo_e_configuracao_insegura(self):
        self.validate(self.good)
        invalid = [
            ("DJANGO_DEBUG", "1"),
            ("DJANGO_SECRET_KEY", "SUBSTITUIR_COM_CHAVE_ALEATORIA_FORTE"),
            ("POSTGRES_PASSWORD", "SUBSTITUIR_COM_SEGREDO_FORTE"),
            ("DJANGO_ALLOWED_HOSTS", "api,SEU_DOMINIO_PUBLICO"),
            ("DJANGO_ALLOWED_HOSTS", "*"),
            ("DJANGO_CSRF_TRUSTED_ORIGINS", "http://rehard.example.org"),
            ("DJANGO_CSRF_TRUSTED_ORIGINS", "https://SEU_DOMINIO_PUBLICO"),
        ]
        for key, value in invalid:
            with self.subTest(key=key, value=value):
                with self.assertRaises(ValueError):
                    self.validate({**self.good, key: value})


class ReadinessEndpointTests(TestCase):
    """Liveness não deve ser confundido com disponibilidade do banco."""

    def test_health_e_ready_respondem_sem_autenticacao(self):
        self.assertEqual(self.client.get("/api/health/").status_code, 200)
        ready = self.client.get("/api/ready/")
        self.assertEqual(ready.status_code, 200)
        self.assertEqual(ready.json()["status"], "ok")

    def test_ready_indica_503_se_postgresql_indisponivel(self):
        from unittest.mock import patch
        from django.db import OperationalError

        with patch("config.urls.connections") as connections:
            connections.__getitem__.return_value.cursor.side_effect = OperationalError(
                "banco de testes indisponível"
            )
            response = self.client.get("/api/ready/")
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["status"], "unavailable")
        self.assertNotIn("banco de testes", response.content.decode())
