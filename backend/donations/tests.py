from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase

from core.factories import make_donation, make_technician, make_user

from .models import Donation, DonationStatus


class DonationLifecycleTests(TestCase):
    def setUp(self):
        self.donor = make_user("doador@example.com")
        self.technician = make_technician()

    def history(self, donation):
        return list(donation.status_history.values_list("from_status", "to_status"))

    def test_cadastro_registra_historico_inicial(self):
        donation = make_donation(self.donor)

        self.assertEqual(donation.status, DonationStatus.REGISTERED)
        self.assertEqual(self.history(donation), [("", DonationStatus.REGISTERED)])
        self.assertEqual(donation.status_history.get().changed_by, self.donor)

    def test_fluxo_completo_preserva_historico(self):  # RF08
        donation = make_donation(self.donor)

        donation.change_status(DonationStatus.RECEIVED, by=self.technician, note="Entregue.")
        donation.change_status(DonationStatus.IN_TRIAGE, by=self.technician)
        donation.change_status(DonationStatus.COMPLETED, by=self.technician)

        self.assertEqual(donation.status, DonationStatus.COMPLETED)
        self.assertEqual(donation.received_by, self.technician)
        self.assertIsNotNone(donation.received_at)
        self.assertEqual(
            self.history(donation),
            [
                ("", DonationStatus.REGISTERED),
                (DonationStatus.REGISTERED, DonationStatus.RECEIVED),
                (DonationStatus.RECEIVED, DonationStatus.IN_TRIAGE),
                (DonationStatus.IN_TRIAGE, DonationStatus.COMPLETED),
            ],
        )

    def test_triagem_sem_itens_termina_reciclada(self):
        donation = make_donation(self.donor)
        donation.change_status(DonationStatus.RECEIVED, by=self.technician)
        donation.change_status(DonationStatus.IN_TRIAGE, by=self.technician)

        donation.change_status(DonationStatus.RECYCLED, by=self.technician)

        self.assertEqual(donation.status, DonationStatus.RECYCLED)

    def test_transicao_invalida_e_rejeitada_sem_alterar_nada(self):
        donation = make_donation(self.donor)

        with self.assertRaises(ValidationError):
            donation.change_status(DonationStatus.COMPLETED, by=self.technician)

        donation.refresh_from_db()
        self.assertEqual(donation.status, DonationStatus.REGISTERED)
        self.assertEqual(donation.status_history.count(), 1)

    def test_doador_pode_cancelar_antes_do_recebimento(self):  # RF07
        donation = make_donation(self.donor)

        donation.change_status(DonationStatus.CANCELLED, by=self.donor)

        self.assertEqual(donation.status, DonationStatus.CANCELLED)

    def test_nao_cancela_apos_recebimento(self):  # RN03, RN04
        donation = make_donation(self.donor)
        donation.change_status(DonationStatus.RECEIVED, by=self.technician)

        with self.assertRaises(ValidationError):
            donation.change_status(DonationStatus.CANCELLED, by=self.donor)

    def test_estados_finais_nao_mudam(self):
        donation = make_donation(self.donor)
        donation.change_status(DonationStatus.CANCELLED, by=self.donor)

        with self.assertRaises(ValidationError):
            donation.change_status(DonationStatus.RECEIVED, by=self.technician)


class DonationConstraintTests(TestCase):
    def setUp(self):
        self.donation = make_donation(make_user("doador@example.com"))

    def test_status_recebido_exige_dados_do_recebimento(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Donation.objects.filter(pk=self.donation.pk).update(status=DonationStatus.RECEIVED)

    def test_status_invalido_rejeitado_pelo_banco(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Donation.objects.filter(pk=self.donation.pk).update(status="PERDIDA")
