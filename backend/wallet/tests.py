from decimal import Decimal
from unittest import mock

from django.core.exceptions import ValidationError
from django.db import DatabaseError, IntegrityError, transaction
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from catalog.models import PointsPolicy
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

from .models import PointTransaction, PointTransactionKind, Wallet
from .services import complete_triage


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


def triage_with_report(donor, technician, items=(), **fields):
    """Doação em triagem com laudo e itens `(nível, categoria[, preço sugerido])`."""
    donation = make_donation_in_triage(donor, technician, **fields)
    TechnicalReport.objects.create(
        donation=donation, technician=technician, description="Laudo de teste"
    )
    for level, slug, *price in items:
        extra = {"suggested_price": Decimal(price[0])} if price else {}
        make_item(donation, technician, level, slug, **extra)
    return donation


class CompleteTriageTests(TestCase):  # RF14, RN07, RN08
    def setUp(self):
        self.donor = make_user("doador@example.com")
        self.technician = make_technician()

    def credits(self):
        return PointTransaction.objects.filter(kind=PointTransactionKind.DONATION_CREDIT)

    def test_conclusao_credita_pontos_base_mais_itens(self):
        # Placa de vídeo A: 500 × 70% = 350; RAM B: 80 × 50% = 40 -> 50 + 390.
        donation = triage_with_report(
            self.donor,
            self.technician,
            [("A", "placa-de-video"), ("B", "memoria-ram")],
        )

        result = complete_triage(donation, by=self.technician)

        self.assertTrue(result.created)
        self.assertEqual(result.points, 440)
        self.assertEqual(result.donation.status, DonationStatus.COMPLETED)
        wallet = Wallet.objects.get(user=self.donor)
        self.assertEqual(wallet.balance, 440)
        movement = wallet.transactions.get()
        self.assertEqual(movement.kind, PointTransactionKind.DONATION_CREDIT)
        self.assertEqual(movement.donation, donation)
        self.assertEqual(movement.balance_after, 440)
        self.assertEqual(result.movement, movement)
        self.assertIsNotNone(donation.technical_report.completed_at)

    def test_credito_vai_para_o_doador_e_nao_para_o_tecnico(self):
        donation = triage_with_report(self.donor, self.technician, [("A", "placa-de-video")])

        complete_triage(donation, by=self.technician)

        self.assertFalse(Wallet.objects.filter(user=self.technician).exists())
        self.assertEqual(Wallet.objects.get(user=self.donor).balance, 400)

    def test_item_nivel_d_nao_soma_pontos(self):
        donation = triage_with_report(
            self.donor, self.technician, [("A", "memoria-ram"), ("D", "placa-de-video")]
        )

        result = complete_triage(donation, by=self.technician)

        self.assertEqual(result.points, 50 + 56)  # RAM A: 80 × 70% = 56
        self.assertEqual(result.donation.status, DonationStatus.COMPLETED)

    def test_finalizar_duas_vezes_nao_credita_duas_vezes(self):
        donation = triage_with_report(self.donor, self.technician, [("A", "placa-de-video")])

        first = complete_triage(donation, by=self.technician)
        history_size = donation.status_history.count()
        second = complete_triage(donation, by=self.technician)

        self.assertTrue(first.created)
        self.assertFalse(second.created)
        self.assertEqual(second.movement, first.movement)
        self.assertEqual(second.points, first.points)
        self.assertEqual(self.credits().count(), 1)
        self.assertEqual(Wallet.objects.get(user=self.donor).balance, 400)
        self.assertEqual(donation.status_history.count(), history_size)

    def test_doacao_integralmente_reciclada_recebe_apenas_pontos_base(self):
        donation = triage_with_report(
            self.donor, self.technician, [("D", "fonte"), ("D", "placa-mae")]
        )

        result = complete_triage(donation, by=self.technician)

        self.assertEqual(result.points, 50)
        self.assertEqual(result.donation.status, DonationStatus.RECYCLED)
        self.assertEqual(Wallet.objects.get(user=self.donor).balance, 50)

    def test_doacao_sem_nenhum_item_recebe_apenas_pontos_base(self):
        donation = triage_with_report(self.donor, self.technician)

        result = complete_triage(donation, by=self.technician)

        self.assertEqual(result.points, 50)
        self.assertEqual(result.donation.status, DonationStatus.RECYCLED)
        self.assertEqual(self.credits().get().points, 50)

    def test_triagem_inconclusa_nao_gera_credito(self):  # RN08
        not_in_triage = [
            make_donation(self.donor),  # Cadastrada
            make_donation(self.donor),  # Recebida
        ]
        not_in_triage[1].change_status(DonationStatus.RECEIVED, by=self.technician)
        for donation in not_in_triage:
            with self.subTest(status=donation.status), self.assertRaises(ValidationError):
                complete_triage(donation, by=self.technician)

        self.assertFalse(PointTransaction.objects.exists())
        self.assertFalse(Wallet.objects.exists())

    def test_sem_laudo_a_triagem_nao_conclui(self):
        donation = make_donation_in_triage(self.donor, self.technician)
        make_item(donation, self.technician, "A")

        with self.assertRaises(ValidationError) as ctx:
            complete_triage(donation, by=self.technician)

        self.assertEqual(ctx.exception.code, "report_required")
        donation.refresh_from_db()
        self.assertEqual(donation.status, DonationStatus.IN_TRIAGE)
        self.assertFalse(PointTransaction.objects.exists())

    def test_doacao_cancelada_nao_gera_credito(self):
        donation = make_donation(self.donor)
        donation.change_status(DonationStatus.CANCELLED, by=self.donor)

        with self.assertRaises(ValidationError):
            complete_triage(donation, by=self.technician)

        self.assertFalse(PointTransaction.objects.exists())

    def test_falha_no_credito_desfaz_a_conclusao(self):
        donation = triage_with_report(self.donor, self.technician, [("A", "placa-de-video")])

        with mock.patch.object(Wallet, "credit_donation", side_effect=RuntimeError("falha")):
            with self.assertRaises(RuntimeError):
                complete_triage(donation, by=self.technician)

        donation = Donation.objects.get(pk=donation.pk)
        self.assertEqual(donation.status, DonationStatus.IN_TRIAGE)
        self.assertIsNone(donation.technical_report.completed_at)
        self.assertFalse(PointTransaction.objects.exists())

    def test_arredondamento_da_soma_dos_precos(self):  # a validar com a equipe
        cases = {
            "199.90": 250,
            "199.50": 250,  # meio real arredonda para cima
            "199.49": 249,
            "0.40": 50,
        }
        for price, expected in cases.items():
            with self.subTest(price=price):
                donation = triage_with_report(
                    self.donor, self.technician, [("A", "placa-de-video", price)]
                )

                self.assertEqual(complete_triage(donation, by=self.technician).points, expected)

    def test_politica_sem_pontos_base_e_sem_itens_nao_cria_movimentacao(self):
        PointsPolicy.objects.create(base_points=0, valid_from=timezone.now())
        donation = triage_with_report(self.donor, self.technician)

        result = complete_triage(donation, by=self.technician)

        self.assertEqual(result.points, 0)
        self.assertIsNone(result.movement)
        self.assertEqual(result.donation.status, DonationStatus.RECYCLED)
        self.assertFalse(PointTransaction.objects.exists())

    def test_doacao_final_sem_credito_registrado_e_inconsistencia(self):
        donation = triage_with_report(self.donor, self.technician)
        # Simula uma doação finalizada fora do serviço (sem crédito).
        donation.change_status(DonationStatus.RECYCLED, by=self.technician)

        with self.assertRaises(ValidationError) as ctx:
            complete_triage(donation, by=self.technician)

        self.assertEqual(ctx.exception.code, "credit_missing")


class WalletApiTests(TestCase):  # RF15, RF16, RN09
    def setUp(self):
        self.donor = make_user("doador@example.com")
        self.technician = make_technician()
        self.balance_url = reverse("wallet:balance")
        self.statement_url = reverse("wallet:statement")

    def complete(self, donor, items):
        donation = triage_with_report(donor, self.technician, items)
        return complete_triage(donation, by=self.technician)

    def test_exige_login(self):
        for url in (self.balance_url, self.statement_url):
            with self.subTest(url=url):
                self.assertIn(self.client.get(url).status_code, (401, 403))

    def test_usuario_sem_carteira_tem_saldo_zero_e_extrato_vazio(self):
        self.client.force_login(self.donor)

        balance = self.client.get(self.balance_url)
        statement = self.client.get(self.statement_url)

        self.assertEqual(balance.status_code, 200)
        self.assertEqual(balance.json()["balance"], 0)
        self.assertEqual(statement.json()["count"], 0)
        self.assertEqual(statement.json()["results"], [])
        self.assertFalse(Wallet.objects.exists())  # GET não cria carteira

    def test_saldo_e_extrato_batem(self):
        self.complete(self.donor, [("A", "placa-de-video")])  # +400
        self.complete(self.donor, [])  # +50
        item = make_listed_item(make_user("outro@example.com"), self.technician, make_admin())
        Wallet.for_user(self.donor).debit_order(make_order(self.donor, item), 120, "Compra")
        self.client.force_login(self.donor)

        balance = self.client.get(self.balance_url).json()["balance"]
        rows = self.client.get(self.statement_url).json()["results"]

        self.assertEqual(balance, 400 + 50 - 120)
        self.assertEqual(sum(r["signed_points"] for r in rows), balance)
        self.assertEqual(rows[0]["balance_after"], balance)  # mais recente primeiro
        self.assertEqual(
            [(r["kind"], r["signed_points"]) for r in rows],
            [
                (PointTransactionKind.PURCHASE_DEBIT, -120),
                (PointTransactionKind.DONATION_CREDIT, 50),
                (PointTransactionKind.DONATION_CREDIT, 400),
            ],
        )
        self.assertEqual(rows[0]["kind_label"], "Débito em compra")

    def test_extrato_e_paginado(self):
        for _ in range(3):
            self.complete(self.donor, [])
        self.client.force_login(self.donor)

        page = self.client.get(self.statement_url, {"page_size": 2}).json()

        self.assertEqual(page["count"], 3)
        self.assertEqual(len(page["results"]), 2)
        self.assertIsNotNone(page["next"])

    def test_usuario_nao_ve_a_carteira_de_terceiros(self):  # RNF06
        other = make_user("outro@example.com")
        self.complete(self.donor, [("A", "placa-de-video")])
        self.complete(other, [])
        self.client.force_login(other)

        balance = self.client.get(self.balance_url, {"user": self.donor.pk}).json()
        statement = self.client.get(self.statement_url, {"user": self.donor.pk}).json()

        self.assertEqual(balance["balance"], 50)
        self.assertEqual(statement["count"], 1)
        self.assertEqual(statement["results"][0]["points"], 50)

    def test_tecnico_nao_ve_a_carteira_do_doador(self):
        self.complete(self.donor, [("A", "placa-de-video")])
        self.client.force_login(self.technician)

        self.assertEqual(self.client.get(self.balance_url).json()["balance"], 0)
        self.assertEqual(self.client.get(self.statement_url).json()["count"], 0)

    def test_nao_ha_escrita_nem_transferencia(self):  # RN09
        self.complete(self.donor, [("A", "placa-de-video")])
        other = make_user("outro@example.com")
        self.client.force_login(self.donor)

        for url in (self.balance_url, self.statement_url):
            for method in ("post", "put", "patch", "delete"):
                with self.subTest(url=url, method=method):
                    response = getattr(self.client, method)(
                        url, {"balance": 9999, "to": other.pk}, content_type="application/json"
                    )
                    self.assertEqual(response.status_code, 405)

        self.assertEqual(Wallet.objects.get(user=self.donor).balance, 400)
        self.assertFalse(Wallet.objects.filter(user=other).exists())
