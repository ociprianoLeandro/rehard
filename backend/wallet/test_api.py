from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIClient

from core.factories import (
    make_admin, make_donation, make_listed_item, make_order, make_technician, make_user,
)

from .models import PointTransactionKind, Wallet


class WalletStatementTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = make_user("doador@example.com")
        self.url = reverse("wallet:statement")

    def test_exige_sessao(self):
        self.assertEqual(self.client.get(self.url).status_code, 403)

    def test_carteira_ausente_retorna_extrato_vazio_sem_gravar(self):
        self.client.force_login(self.user)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {
            "balance": 0, "count": 0, "next_page": None, "previous_page": None, "results": [],
        })
        self.assertIn("no-store", response.headers["Cache-Control"])
        self.assertFalse(Wallet.objects.filter(user=self.user).exists())

    def test_saldo_e_extrato_expoem_apenas_movimentacoes_do_titular(self):
        self.client.force_login(self.user)
        wallet = Wallet.for_user(self.user)
        credit = wallet.credit_donation(make_donation(self.user), 250, "Triagem concluída")
        other = make_user("outro@example.com")
        other_wallet = Wallet.for_user(other)
        other_wallet.credit_donation(make_donation(other), 500)
        item = make_listed_item(other, make_technician(), make_admin())
        debit = wallet.debit_order(make_order(self.user, item), 100)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["balance"], 150)
        self.assertEqual(response.data["count"], 2)
        self.assertEqual(
            [(row["id"], row["kind"], row["points"], row["balance_after"]) for row in response.data["results"]],
            [
                (debit.id, PointTransactionKind.PURCHASE_DEBIT, 100, 150),
                (credit.id, PointTransactionKind.DONATION_CREDIT, 250, 250),
            ],
        )
        self.assertEqual(response.data["results"][0]["order_id"], debit.order_id)
        self.assertEqual(response.data["results"][1]["donation_id"], credit.donation_id)

        filtered = self.client.get(self.url, {"kind": PointTransactionKind.DONATION_CREDIT})
        self.assertEqual(filtered.data["balance"], 150)
        self.assertEqual([row["id"] for row in filtered.data["results"]], [credit.id])
        self.assertEqual(self.client.get(self.url, {"kind": "INVALID"}).status_code, 400)

    def test_pagina_extrato_em_ordem_decrescente(self):
        self.client.force_login(self.user)
        wallet = Wallet.for_user(self.user)
        transactions = [
            wallet.credit_donation(make_donation(self.user), 50)
            for _ in range(11)
        ]

        first_page = self.client.get(self.url).data
        second_page = self.client.get(self.url, {"page": 2}).data

        self.assertEqual(first_page["next_page"], 2)
        self.assertEqual(first_page["count"], 11)
        self.assertEqual([row["id"] for row in first_page["results"]], [
            item.id for item in reversed(transactions[1:])
        ])
        self.assertEqual(second_page["previous_page"], 1)
        self.assertIsNone(second_page["next_page"])
        self.assertEqual([row["id"] for row in second_page["results"]], [transactions[0].id])
