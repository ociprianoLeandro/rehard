"""Regras de `orders.services` que protegem pontos e vendas (RH-13).

Complementa `test_checkout.py`, que cobre o fluxo pela API: aqui ficam os
limites numéricos de desconto (RN10, RN11), a garantia de que um item
vendido não volta a ser reservado e de que um pedido pago nunca é desfeito
pela expiração ou pelo cancelamento.
"""

from datetime import timedelta
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from catalog.models import PointsPolicy
from core.factories import make_admin, make_donation, make_listed_item, make_technician, make_user
from laboratory.models import ItemStatus
from wallet.models import PointTransaction, Wallet

from . import services
from .models import Order, OrderStatus


def give_points(user, points):
    Wallet.for_user(user).credit_donation(make_donation(user), points, "Crédito de teste")


class OrderServiceTestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.technician = make_technician()
        cls.admin = make_admin()
        cls.donor = make_user("doador@example.com")
        cls.buyer = make_user("comprador@example.com")
        cls.other = make_user("outro@example.com")

    def listed_item(self, price="350.00"):
        return make_listed_item(self.donor, self.technician, self.admin, Decimal(price))

    def expire(self, order):
        Order.objects.filter(pk=order.pk).update(expires_at=timezone.now() - timedelta(seconds=1))

    def sell(self, order):
        """Simula a confirmação do pagamento: pedido pago e item vendido."""
        Order.objects.filter(pk=order.pk).update(status=OrderStatus.PAID, paid_at=timezone.now())
        order.item.change_status(ItemStatus.SOLD, by=None, note="Venda confirmada.")


class DiscountLimitTests(OrderServiceTestCase):  # RN10, RN11
    def test_desconto_maximo_arredonda_para_baixo_em_pontos_inteiros(self):
        # R$ 99,99 × 30% = R$ 29,997 → R$ 29,99 → 299 pontos (nunca 300).
        give_points(self.buyer, 1000)

        quote = services.points_quote(self.buyer, Decimal("99.99"), PointsPolicy.current())

        self.assertEqual(quote.max_points, 299)

    def test_limite_e_o_saldo_quando_ele_e_menor_que_o_desconto(self):
        give_points(self.buyer, 50)

        quote = services.points_quote(self.buyer, Decimal("350.00"), PointsPolicy.current())

        self.assertEqual((quote.balance, quote.available, quote.max_points), (50, 50, 50))

    def test_desconto_tem_duas_casas_decimais(self):
        self.assertEqual(services.discount_for(299, PointsPolicy.current()), Decimal("29.90"))

    def test_ultimo_ponto_permitido_e_aceito_e_o_seguinte_e_recusado(self):
        item = self.listed_item("99.99")
        give_points(self.buyer, 1000)

        with self.assertRaises(ValidationError) as refused:
            services.create_order(self.buyer, item.pk, points=300)
        self.assertIn("points", refused.exception.message_dict)
        self.assertFalse(Order.objects.exists())
        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.LISTED)

        order, created = services.create_order(self.buyer, item.pk, points=299)

        self.assertTrue(created)
        self.assertEqual(order.discount_amount, Decimal("29.90"))
        self.assertEqual(order.total, Decimal("70.09"))
        self.assertEqual(order.item_price - order.discount_amount, order.total)

    def test_reservar_nao_debita_pontos(self):  # RN18: débito só na confirmação do pagamento
        item = self.listed_item()
        give_points(self.buyer, 500)

        services.create_order(self.buyer, item.pk, points=500)

        self.assertEqual(Wallet.objects.get(user=self.buyer).balance, 500)
        self.assertFalse(PointTransaction.objects.filter(kind="PURCHASE_DEBIT").exists())


class SaleProtectionTests(OrderServiceTestCase):  # critério de aceite: sem venda duplicada
    def test_item_vendido_nao_pode_ser_reservado_de_novo(self):
        item = self.listed_item()
        order, _ = services.create_order(self.buyer, item.pk)
        self.sell(order)

        with self.assertRaises(ValidationError) as refused:
            services.create_order(self.other, item.pk)

        self.assertEqual(refused.exception.code, "item_unavailable")
        self.assertEqual(Order.objects.count(), 1)
        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.SOLD)

    def test_api_recusa_item_vendido_sem_criar_pedido(self):
        item = self.listed_item()
        order, _ = services.create_order(self.buyer, item.pk)
        self.sell(order)
        client = APIClient()
        client.force_login(self.other)

        response = client.post(reverse("orders:list"), {"item": item.pk}, format="json")

        self.assertEqual(response.status_code, 400)
        self.assertEqual(Order.objects.count(), 1)

    def test_pedido_pago_nao_expira_mesmo_com_prazo_vencido(self):
        item = self.listed_item()
        order, _ = services.create_order(self.buyer, item.pk)
        self.sell(order)
        self.expire(order)

        expired = services.expire_stale_orders()

        self.assertEqual(expired, 0)
        order.refresh_from_db()
        item.refresh_from_db()
        self.assertEqual(order.status, OrderStatus.PAID)
        self.assertEqual(item.status, ItemStatus.SOLD)

    def test_pedido_pago_nao_e_cancelado_pelo_servico(self):
        item = self.listed_item()
        order, _ = services.create_order(self.buyer, item.pk)
        self.sell(order)

        with self.assertRaises(ValidationError) as refused:
            services.cancel_order(order, by=self.buyer)

        self.assertEqual(refused.exception.code, "not_pending")
        order.refresh_from_db()
        self.assertEqual(order.status, OrderStatus.PAID)


class ExpirationRulesTests(OrderServiceTestCase):  # RN18
    def test_expiracao_informa_a_quantidade_e_e_idempotente(self):
        item = self.listed_item()
        order, _ = services.create_order(self.buyer, item.pk)
        self.expire(order)

        self.assertEqual(services.expire_stale_orders(), 1)
        history_size = item.status_history.count()

        self.assertEqual(services.expire_stale_orders(), 0)
        order.refresh_from_db()
        item.refresh_from_db()
        self.assertEqual(order.status, OrderStatus.EXPIRED)
        self.assertEqual(item.status, ItemStatus.LISTED)
        self.assertEqual(item.status_history.count(), history_size)

    def test_reserva_dentro_do_prazo_nao_expira(self):
        item = self.listed_item()
        order, _ = services.create_order(self.buyer, item.pk)

        self.assertEqual(services.expire_stale_orders(), 0)

        order.refresh_from_db()
        item.refresh_from_db()
        self.assertEqual(order.status, OrderStatus.AWAITING_PAYMENT)
        self.assertEqual(item.status, ItemStatus.RESERVED)

    def test_pedido_expirado_nao_pode_ser_cancelado_pela_api(self):
        item = self.listed_item()
        order, _ = services.create_order(self.buyer, item.pk)
        self.expire(order)
        client = APIClient()
        client.force_login(self.buyer)

        response = client.post(reverse("orders:cancel", args=[order.pk]))

        self.assertEqual(response.status_code, 400)
        order.refresh_from_db()
        self.assertEqual(order.status, OrderStatus.EXPIRED)  # não vira "cancelado"
        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.LISTED)

    def test_pontos_do_pedido_expirado_voltam_a_ficar_disponiveis(self):
        item = self.listed_item()
        give_points(self.buyer, 1000)
        order, _ = services.create_order(self.buyer, item.pk, points=400)
        policy = PointsPolicy.current()
        self.assertEqual(services.points_quote(self.buyer, item.sale_price, policy).available, 600)

        self.expire(order)

        quote = services.points_quote(self.buyer, item.sale_price, policy)
        self.assertEqual((quote.committed, quote.available), (0, 1000))
