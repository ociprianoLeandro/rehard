from django.core.exceptions import ValidationError
from django.db import DatabaseError, IntegrityError, transaction
from django.test import TestCase

from core.factories import (
    make_admin,
    make_donation,
    make_listed_item,
    make_order,
    make_technician,
    make_user,
)

from .models import PointTransaction, PointTransactionKind, Wallet


class WalletTests(TestCase):
    def setUp(self):
        self.user = make_user("doador@example.com")
        self.wallet = Wallet.for_user(self.user)
        self.donation = make_donation(self.user)

    def test_credito_atualiza_saldo_e_extrato(self):  # RF14–RF16
        movement = self.wallet.credit_donation(self.donation, 250, "Triagem concluída")

        self.wallet.refresh_from_db()
        self.assertEqual(self.wallet.balance, 250)
        self.assertEqual(movement.kind, PointTransactionKind.DONATION_CREDIT)
        self.assertEqual(movement.balance_after, 250)

    def test_debito_de_compra(self):  # RF20
        self.wallet.credit_donation(self.donation, 250)
        item = make_listed_item(make_user("outro@example.com"), make_technician(), make_admin())
        order = make_order(self.user, item)

        self.wallet.debit_order(order, 100)

        self.wallet.refresh_from_db()
        self.assertEqual(self.wallet.balance, 150)
        self.assertEqual(
            list(self.wallet.transactions.values_list("kind", "points", "balance_after")),
            [
                (PointTransactionKind.PURCHASE_DEBIT, 100, 150),
                (PointTransactionKind.DONATION_CREDIT, 250, 250),
            ],
        )

    def test_saldo_nunca_fica_negativo(self):  # RN11
        item = make_listed_item(make_user("outro@example.com"), make_technician(), make_admin())
        order = make_order(self.user, item)

        with self.assertRaises(ValidationError):
            self.wallet.debit_order(order, 1)

        self.wallet.refresh_from_db()
        self.assertEqual(self.wallet.balance, 0)
        self.assertFalse(PointTransaction.objects.exists())

    def test_saldo_negativo_rejeitado_pelo_banco(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Wallet.objects.filter(pk=self.wallet.pk).update(balance=-1)

    def test_um_credito_por_doacao(self):  # RN07, RN08
        self.wallet.credit_donation(self.donation, 250)

        with self.assertRaises(IntegrityError), transaction.atomic():
            self.wallet.credit_donation(self.donation, 250)

        self.wallet.refresh_from_db()
        self.assertEqual(self.wallet.balance, 250)


class PointTransactionImmutabilityTests(TestCase):  # RN16, RNF08
    def setUp(self):
        user = make_user("doador@example.com")
        self.movement = Wallet.for_user(user).credit_donation(make_donation(user), 250)

    def test_model_recusa_alteracao(self):
        self.movement.points = 999

        with self.assertRaises(ValidationError):
            self.movement.save()

    def test_model_recusa_remocao(self):
        with self.assertRaises(ValidationError):
            self.movement.delete()

    def test_trigger_bloqueia_update_direto(self):
        with self.assertRaises(DatabaseError), transaction.atomic():
            PointTransaction.objects.filter(pk=self.movement.pk).update(points=999)

    def test_trigger_bloqueia_delete_direto(self):
        with self.assertRaises(DatabaseError), transaction.atomic():
            PointTransaction.objects.filter(pk=self.movement.pk).delete()
