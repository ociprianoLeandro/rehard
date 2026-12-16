from urllib.parse import parse_qs, urlsplit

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
        self.balance_url = reverse("wallet:balance")
        self.url = reverse("wallet:statement")

    def test_exige_sessao(self):
        for url in (self.balance_url, self.url):
            with self.subTest(url=url):
                response = self.client.get(url)
                self.assertEqual(response.status_code, 403)
                self.assertIn("no-store", response.headers["Cache-Control"])

    def test_carteira_ausente_retorna_extrato_vazio_sem_gravar(self):
        self.client.force_login(self.user)

        balance = self.client.get(self.balance_url)
        statement = self.client.get(self.url)

        self.assertEqual(balance.status_code, 200)
        self.assertEqual(balance.data, {"balance": 0, "updated_at": None, "committed": 0, "available": 0})
        self.assertEqual(statement.status_code, 200)
        self.assertEqual(statement.data, {
            "count": 0, "next": None, "previous": None, "results": [],
        })
        for response in (balance, statement):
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
        self.assertEqual(self.client.get(self.balance_url).data["balance"], 150)
        self.assertEqual(response.data["count"], 2)
        self.assertEqual(
            [(row["id"], row["kind"], row["points"], row["balance_after"]) for row in response.data["results"]],
            [
                (debit.id, PointTransactionKind.PURCHASE_DEBIT, 100, 150),
                (credit.id, PointTransactionKind.DONATION_CREDIT, 250, 250),
            ],
        )
        self.assertEqual(response.data["results"][0]["order"], debit.order_id)
        self.assertEqual(response.data["results"][1]["donation"], credit.donation_id)

        filtered = self.client.get(self.url, {"kind": PointTransactionKind.DONATION_CREDIT})
        self.assertEqual(filtered.status_code, 200)
        self.assertEqual(filtered.data["count"], 1)
        self.assertEqual([row["id"] for row in filtered.data["results"]], [credit.id])
        self.assertEqual(self.client.get(self.url, {"kind": "INVALID"}).status_code, 400)

    def test_reserva_compromete_pontos_sem_debitar_saldo(self):
        from orders import services
        self.client.force_login(self.user)
        Wallet.for_user(self.user).credit_donation(make_donation(self.user), 500)
        another = make_user("vendedor-carteira@example.com")
        item = make_listed_item(another, make_technician(), make_admin())

        order, _ = services.create_order(self.user, item.pk, points=200)
        balance = self.client.get(self.balance_url).data
        self.assertEqual(balance["balance"], 500)
        self.assertEqual(balance["committed"], 200)
        self.assertEqual(balance["available"], 300)
        services.cancel_order(order, by=self.user)
        after = self.client.get(self.balance_url).data
        self.assertEqual(after["balance"], 500)
        self.assertEqual(after["committed"], 0)
        self.assertEqual(after["available"], 500)
        self.assertEqual(self.client.get(self.url).data["count"], 1)

    def test_pagina_extrato_em_ordem_decrescente(self):
        self.client.force_login(self.user)
        wallet = Wallet.for_user(self.user)
        transactions = [
            wallet.credit_donation(make_donation(self.user), 50)
            for _ in range(11)
        ]

        query = {"page_size": 10, "kind": PointTransactionKind.DONATION_CREDIT}
        first_page = self.client.get(self.url, query).data
        second_page = self.client.get(self.url, {**query, "page": 2}).data

        next_query = parse_qs(urlsplit(first_page["next"]).query)
        self.assertEqual(next_query["page"], ["2"])
        self.assertEqual(next_query["kind"], [PointTransactionKind.DONATION_CREDIT])
        self.assertEqual(first_page["count"], 11)
        self.assertEqual([row["id"] for row in first_page["results"]], [
            item.id for item in reversed(transactions[1:])
        ])
        self.assertIsNotNone(second_page["previous"])
        self.assertIsNone(second_page["next"])
        self.assertEqual([row["id"] for row in second_page["results"]], [transactions[0].id])
