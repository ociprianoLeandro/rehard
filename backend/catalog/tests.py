from django.contrib.admin.sites import AdminSite
from django.contrib.auth.models import Permission
from django.test import RequestFactory
from django.urls import reverse

from catalog.admin import CategoryAdmin, ReferenceValueInline
from core.factories import make_admin, make_technician
from datetime import timedelta
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.test import TestCase
from django.utils import timezone

from .models import Category, ConditionLevel, PointsPolicy, ReferenceValue


class ReferenceDataTests(TestCase):
    """Dados carregados pela migration catalog.0002_initial_data."""

    def test_politica_de_pontos_inicial_segue_secao_6_1(self):
        policy = PointsPolicy.current()

        self.assertEqual(policy.base_points, 50)
        self.assertEqual(policy.point_value, Decimal("0.10"))
        self.assertEqual(policy.max_discount_rate, Decimal("0.300"))
        self.assertEqual(
            [policy.rate_for(level) for level in ConditionLevel.values],
            [Decimal("0.700"), Decimal("0.500"), Decimal("0.250"), Decimal("0.000")],
        )
        self.assertEqual(policy.reservation_minutes, 30)

    def test_categorias_iniciais_tem_valor_de_referencia(self):
        categories = Category.objects.all()

        self.assertGreaterEqual(categories.count(), 10)
        for category in categories:
            with self.subTest(category=category.slug):
                self.assertIsNotNone(category.current_reference_value())

    def test_dispositivos_de_armazenamento_exigem_apagamento(self):  # RN13
        wipe = set(Category.objects.filter(requires_data_wipe=True).values_list("slug", flat=True))

        self.assertTrue({"hd", "ssd", "notebook", "computador-desktop"} <= wipe)


class PricingTests(TestCase):
    def setUp(self):
        self.policy = PointsPolicy.current()

    def test_preco_sugerido_por_nivel(self):  # RN06
        self.assertEqual(self.policy.suggested_price(Decimal("500.00"), "A"), Decimal("350.00"))
        self.assertEqual(self.policy.suggested_price(Decimal("500.00"), "B"), Decimal("250.00"))
        self.assertEqual(self.policy.suggested_price(Decimal("500.00"), "C"), Decimal("125.00"))
        self.assertEqual(self.policy.suggested_price(Decimal("500.00"), "D"), Decimal("0.00"))

    def test_pontos_do_exemplo_do_documento(self):  # 6.1: item de R$ 200 rende 200 + 50
        self.assertEqual(self.policy.donation_points([Decimal("200.00")]), 250)

    def test_doacao_sem_itens_aproveitados_gera_pontos_base(self):  # RN07
        self.assertEqual(self.policy.donation_points([]), 50)

    def test_soma_dos_precos_e_arredondada(self):
        cases = {
            ("99.95", "99.95"): 250,  # R$ 199,90 -> 200 pontos + 50 base
            ("199.50",): 250,  # meio real arredonda para cima
            ("199.49",): 249,
        }
        for prices, expected in cases.items():
            with self.subTest(prices=prices):
                self.assertEqual(
                    self.policy.donation_points([Decimal(p) for p in prices]), expected
                )


class ReferenceValueTests(TestCase):
    def test_valor_vigente_e_o_mais_recente_ja_iniciado(self):
        category = Category.objects.get(slug="monitor")
        now = timezone.now()
        ReferenceValue.objects.create(category=category, value=Decimal("300.00"), valid_from=now)
        ReferenceValue.objects.create(category=category, value=Decimal("999.00"), valid_from=now + timedelta(days=1))

        in_one_hour = now + timedelta(hours=1)
        self.assertEqual(category.current_reference_value(at=in_one_hour).value, Decimal("300.00"))
        in_two_days = now + timedelta(days=2)
        self.assertEqual(category.current_reference_value(at=in_two_days).value, Decimal("999.00"))

    def test_valor_de_referencia_deve_ser_positivo(self):
        category = Category.objects.get(slug="monitor")

        with self.assertRaises(IntegrityError), transaction.atomic():
            ReferenceValue.objects.create(category=category, value=Decimal("0.00"))

    def test_nome_de_categoria_unico_sem_diferenciar_maiusculas(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Category.objects.create(name="MONITOR", slug="monitor-2")

class CategoryAdminReferenceTests(TestCase):
    def setUp(self):
        self.admin = make_admin("admin-cat@example.com")
        self.admin.is_staff = True
        self.admin.is_superuser = True
        self.admin.save(update_fields=["is_staff", "is_superuser"])

        self.technician = make_technician("tec-cat@example.com")
        self.technician.is_staff = True
        self.technician.save(update_fields=["is_staff"])
        perms = Permission.objects.filter(
            content_type__app_label="catalog",
            codename__in=[
                "view_category",
                "add_category",
                "change_category",
                "view_referencevalue",
                "add_referencevalue",
                "change_referencevalue",
            ],
        )
        self.technician.user_permissions.set(perms)

        self.category = Category.objects.create(
            name="Placa de Som",
            slug="placa-de-som",
            is_active=True,
        )
        self.change_url = reverse("admin:catalog_category_change", args=[self.category.pk])

    def test_admin_cadastra_valor_de_referencia_e_grava_created_by(self):
        self.client.force_login(self.admin)

        response = self.client.post(
            self.change_url,
            {
                "name": "Placa de Som",
                "slug": "placa-de-som",
                "description": "",
                "is_active": "on",
                "reference_values-TOTAL_FORMS": "1",
                "reference_values-INITIAL_FORMS": "0",
                "reference_values-MIN_NUM_FORMS": "0",
                "reference_values-MAX_NUM_FORMS": "1000",
                "reference_values-0-value": "150.00",
                "reference_values-0-valid_from_0": "2026-12-01",
                "reference_values-0-valid_from_1": "10:00:00",
            },
        )
        self.assertEqual(response.status_code, 302)

        ref = self.category.reference_values.get()
        self.assertEqual(ref.value, Decimal("150.00"))
        self.assertEqual(ref.created_by, self.admin)

    def test_valores_anteriores_sao_somente_leitura_e_restritos_ao_admin(self):
        admin_request = RequestFactory().get(self.change_url)
        admin_request.user = self.admin

        tech_request = RequestFactory().get(self.change_url)
        tech_request.user = self.technician

        inline = ReferenceValueInline(Category, AdminSite())
        category_admin = CategoryAdmin(Category, AdminSite())

        self.assertTrue(inline.has_add_permission(admin_request, self.category))
        self.assertFalse(inline.has_change_permission(admin_request, self.category))
        self.assertFalse(inline.can_delete)

        self.assertFalse(inline.has_add_permission(tech_request, self.category))
        self.assertFalse(category_admin.has_add_permission(tech_request))
        self.assertFalse(category_admin.has_change_permission(tech_request, self.category))
        self.assertFalse(category_admin.has_delete_permission(tech_request, self.category))

        self.client.force_login(self.technician)
        add_url = reverse("admin:catalog_category_add")
        self.assertEqual(self.client.get(add_url).status_code, 403)

        response = self.client.post(
            self.change_url,
            {
                "name": "Placa de Som",
                "slug": "placa-de-som",
                "description": "",
                "is_active": "on",
                "reference_values-TOTAL_FORMS": "1",
                "reference_values-INITIAL_FORMS": "0",
                "reference_values-MIN_NUM_FORMS": "0",
                "reference_values-MAX_NUM_FORMS": "1000",
                "reference_values-0-value": "200.00",
                "reference_values-0-valid_from_0": "2026-12-01",
                "reference_values-0-valid_from_1": "10:00:00",
            },
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(self.category.reference_values.count(), 0)