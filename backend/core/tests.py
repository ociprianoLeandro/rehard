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
