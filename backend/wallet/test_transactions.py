"""Transações críticas da carteira de pontos (RH-13; RN07, RN08, RN11, RN16).

Critério de aceite da RH-13: sem débito duplicado e sem crédito duplicado,
inclusive quando duas operações chegam ao mesmo tempo. O que a RH-12 ainda
vai ligar (confirmação do pagamento chamando `debit_order`) já fica protegido
aqui no nível da carteira e do banco.
"""

from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase, TransactionTestCase
from django.utils import timezone

from core.concurrency import ERROR, OK, errors, kinds, run_concurrently, values
from core.factories import (
    make_admin,
    make_donation,
    make_donation_in_triage,
    make_item,
    make_listed_item,
    make_order,
    make_technician,
    make_user,
)
from donations.models import Donation, DonationStatus
from laboratory.models import TechnicalReport
from orders.models import OrderStatus

from .models import PointTransaction, PointTransactionKind, Wallet
from .services import complete_triage


def paid_order(buyer, item, points, discount):
    """Pedido já pago, como estará quando a RH-12 confirmar o Pix."""
    return make_order(
        buyer,
        item,
        points_used=points,
        discount=discount,
        status=OrderStatus.PAID,
        paid_at=timezone.now(),
    )


class DebitOnceTests(TestCase):
    def setUp(self):
        self.buyer = make_user("comprador@example.com")
        self.wallet = Wallet.for_user(self.buyer)
        self.wallet.credit_donation(make_donation(self.buyer), 250, "Crédito de teste")
        self.item = make_listed_item(
            make_user("doador@example.com"), make_technician(), make_admin()
        )

    def debits(self, order):
        return PointTransaction.objects.filter(order=order, kind=PointTransactionKind.PURCHASE_DEBIT)

    def test_um_pedido_nunca_debita_duas_vezes(self):  # débito duplicado (RN18)
        order = paid_order(self.buyer, self.item, 100, Decimal("10.00"))
        self.wallet.debit_order(order, 100)

        with self.assertRaises(IntegrityError), transaction.atomic():
            self.wallet.debit_order(order, 100)

        self.wallet.refresh_from_db()
        self.assertEqual(self.wallet.balance, 150)  # só o primeiro débito vale
        self.assertEqual(self.debits(order).count(), 1)

    def test_debito_recusado_por_saldo_nao_deixa_rastro(self):  # RN11
        order = paid_order(self.buyer, self.item, 300, Decimal("30.00"))

        with self.assertRaises(ValidationError) as refused:
            self.wallet.debit_order(order, 300)

        self.assertEqual(refused.exception.code, "insufficient_balance")
        self.wallet.refresh_from_db()
        self.assertEqual(self.wallet.balance, 250)
        self.assertFalse(self.debits(order).exists())

    def test_debito_usa_exatamente_o_saldo_disponivel(self):
        order = paid_order(self.buyer, self.item, 250, Decimal("25.00"))

        movement = self.wallet.debit_order(order, 250)

        self.wallet.refresh_from_db()
        self.assertEqual(self.wallet.balance, 0)
        self.assertEqual(movement.balance_after, 0)

    def test_extrato_fecha_com_o_saldo_depois_de_varias_movimentacoes(self):  # RNF08
        order = paid_order(self.buyer, self.item, 100, Decimal("10.00"))
        self.wallet.debit_order(order, 100)

        self.wallet.refresh_from_db()
        total = sum(
            movement.points if movement.kind == PointTransactionKind.DONATION_CREDIT else -movement.points
            for movement in self.wallet.transactions.all()
        )
        self.assertEqual(total, self.wallet.balance)
        last = self.wallet.transactions.first()  # mais recente primeiro
        self.assertEqual(last.balance_after, self.wallet.balance)


class ConcurrentWalletTests(TransactionTestCase):
    """Duas conexões reais disputando a mesma carteira ou a mesma doação."""

    # Restaura as categorias e a política de pontos (data migrations) após o flush.
    serialized_rollback = True

    def test_debitos_simultaneos_nunca_deixam_saldo_negativo(self):  # RN11
        buyer = make_user("comprador@example.com")
        donor, technician, admin = make_user("doador@example.com"), make_technician(), make_admin()
        Wallet.for_user(buyer).credit_donation(make_donation(buyer), 100, "Crédito de teste")
        # Dois pedidos pagos de 80 pontos cada, mas o saldo só cobre um deles.
        orders = [
            paid_order(buyer, make_listed_item(donor, technician, admin), 80, Decimal("8.00"))
            for _ in range(2)
        ]

        outcomes = run_concurrently(
            *[
                lambda order=order: Wallet.objects.get(user=buyer).debit_order(order, 80)
                for order in orders
            ]
        )

        self.assertEqual(kinds(outcomes), [ERROR, OK])
        (refused,) = errors(outcomes)
        self.assertIsInstance(refused, ValidationError)
        self.assertEqual(refused.code, "insufficient_balance")
        wallet = Wallet.objects.get(user=buyer)
        self.assertEqual(wallet.balance, 20)
        self.assertEqual(
            PointTransaction.objects.filter(kind=PointTransactionKind.PURCHASE_DEBIT).count(), 1
        )

    def test_conclusoes_simultaneas_da_triagem_creditam_uma_unica_vez(self):  # RN07, RN08
        donor, technician = make_user("doador@example.com"), make_technician()
        donation = make_donation_in_triage(donor, technician)
        TechnicalReport.objects.create(
            donation=donation, technician=technician, description="Laudo de teste"
        )
        make_item(donation, technician, "A", "placa-de-video")

        outcomes = run_concurrently(
            lambda: complete_triage(Donation.objects.get(pk=donation.pk), by=technician),
            lambda: complete_triage(Donation.objects.get(pk=donation.pk), by=technician),
        )

        self.assertEqual(kinds(outcomes), [OK, OK], errors(outcomes))
        results = values(outcomes)
        # Só uma conclusão credita; a outra devolve o mesmo crédito sem somar de novo.
        self.assertEqual(sorted(result.created for result in results), [False, True])
        self.assertEqual(results[0].movement.pk, results[1].movement.pk)
        credits = PointTransaction.objects.filter(kind=PointTransactionKind.DONATION_CREDIT)
        self.assertEqual(credits.count(), 1)
        self.assertGreater(results[0].points, 0)
        self.assertEqual(Wallet.objects.get(user=donor).balance, results[0].points)
        self.assertEqual(Donation.objects.get(pk=donation.pk).status, DonationStatus.COMPLETED)
