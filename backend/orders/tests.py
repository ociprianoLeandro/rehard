from decimal import Decimal

from django.db import IntegrityError, transaction
from django.test import TestCase
from django.utils import timezone

from core.factories import make_admin, make_listed_item, make_order, make_technician, make_user

from .models import Order, OrderStatus, Payment, PaymentStatus


class OrderConstraintTests(TestCase):
    def setUp(self):
        technician = make_technician()
        admin = make_admin()
        donor = make_user("doador@example.com")
        self.item = make_listed_item(donor, technician, admin)
        self.other_item = make_listed_item(donor, technician, admin)
        self.buyer = make_user("comprador@example.com")
        self.other_buyer = make_user("outro@example.com")

    def test_uma_reserva_ativa_por_item(self):  # RN18
        make_order(self.buyer, self.item)

        with self.assertRaises(IntegrityError), transaction.atomic():
            make_order(self.other_buyer, self.item)

    def test_nova_reserva_apos_expirar(self):
        order = make_order(self.buyer, self.item)
        Order.objects.filter(pk=order.pk).update(status=OrderStatus.EXPIRED)

        make_order(self.other_buyer, self.item)

        self.assertEqual(self.item.orders.count(), 2)

    def test_item_vendido_uma_unica_vez(self):
        make_order(self.buyer, self.item, status=OrderStatus.PAID, paid_at=timezone.now())

        with self.assertRaises(IntegrityError), transaction.atomic():
            make_order(self.other_buyer, self.item, status=OrderStatus.PAID, paid_at=timezone.now())

    def test_um_pedido_pendente_por_comprador(self):
        make_order(self.buyer, self.item)

        with self.assertRaises(IntegrityError), transaction.atomic():
            make_order(self.buyer, self.other_item)

    def test_total_igual_preco_menos_desconto(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            make_order(self.buyer, self.item, total=Decimal("1.00"))

    def test_desconto_exige_pontos(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            make_order(self.buyer, self.item, points_used=0, discount=Decimal("10.00"))

    def test_desconto_com_pontos(self):  # RF20
        order = make_order(self.buyer, self.item, points_used=250, discount=Decimal("25.00"))
        order.refresh_from_db()

        self.assertEqual(order.total, Decimal("325.00"))
        self.assertIsInstance(order.total, Decimal)


class PaymentConstraintTests(TestCase):
    def setUp(self):
        item = make_listed_item(make_user("doador@example.com"), make_technician(), make_admin())
        self.order = make_order(make_user("comprador@example.com"), item)

    def make_payment(self, external_id="pay_123", **fields):
        return Payment.objects.create(
            order=self.order, external_id=external_id, amount=self.order.total, **fields
        )

    def test_mesma_cobranca_nao_e_registrada_duas_vezes(self):
        self.make_payment()

        with self.assertRaises(IntegrityError), transaction.atomic():
            self.make_payment()

    def test_um_pagamento_confirmado_por_pedido(self):
        self.make_payment("pay_1", status=PaymentStatus.CONFIRMED, confirmed_at=timezone.now())

        with self.assertRaises(IntegrityError), transaction.atomic():
            self.make_payment("pay_2", status=PaymentStatus.CONFIRMED, confirmed_at=timezone.now())
