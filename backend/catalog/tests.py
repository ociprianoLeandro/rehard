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
