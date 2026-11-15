from django.apps import apps
from django.db import models
from django.test import SimpleTestCase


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
