from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from core.factories import make_donation, make_technician, make_user

from .models import Donation, DonationStatus


class DonationCancelTests(APITestCase):
    """Cancelamento pelo doador (RF07, RN03, RN04)."""

    def setUp(self):
        self.donor = make_user()
        self.technician = make_technician()
        self.donation = make_donation(self.donor)
        self.client.force_login(self.donor)

    def cancel(self, donation=None, client=None):
        url = reverse("donations:cancel", args=[(donation or self.donation).pk])
        return (client or self.client).post(url)

    def test_doador_cancela_doacao_cadastrada(self):
        response = self.cancel()

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()["status"], DonationStatus.CANCELLED)
        self.assertIsNone(response.json()["delivery_instructions"])
        self.assertEqual(
            [entry["status"] for entry in response.json()["status_history"]],
            [DonationStatus.REGISTERED, DonationStatus.CANCELLED],
        )

    def test_historico_registra_autor_e_data(self):
        self.cancel()

        entry = self.donation.status_history.last()
        self.assertEqual(entry.from_status, DonationStatus.REGISTERED)
        self.assertEqual(entry.to_status, DonationStatus.CANCELLED)
        self.assertEqual(entry.changed_by, self.donor)
        self.assertIsNotNone(entry.created_at)

    def test_nao_cancela_doacao_de_outra_conta(self):
        other = make_donation(make_user("outra@example.com"))

        response = self.cancel(other)

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        other.refresh_from_db()
        self.assertEqual(other.status, DonationStatus.REGISTERED)

    def test_nao_cancela_depois_do_recebimento(self):  # RN03, RN04
        steps = [DonationStatus.RECEIVED, DonationStatus.IN_TRIAGE, DonationStatus.RECYCLED]
        for step in steps:
            with self.subTest(status=step):
                self.donation.change_status(step, by=self.technician)
                history = self.donation.status_history.count()

                response = self.cancel()

                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn("recebida", response.json()["detail"])
                self.donation.refresh_from_db()
                self.assertEqual(self.donation.status, step)
                self.assertEqual(self.donation.status_history.count(), history)

    def test_cancelar_de_novo_e_recusado(self):
        self.cancel()

        response = self.cancel()

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.json()["detail"], "Esta doação já foi cancelada.")
        self.assertEqual(self.donation.status_history.count(), 2)

    def test_recebimento_concorrente_vence_e_cancelamento_e_recusado(self):
        # O laboratório recebe a doação depois que a tela do doador foi carregada.
        Donation.objects.get(pk=self.donation.pk).change_status(
            DonationStatus.RECEIVED, by=self.technician
        )

        response = self.cancel()

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.donation.refresh_from_db()
        self.assertEqual(self.donation.status, DonationStatus.RECEIVED)
        self.assertIsNotNone(self.donation.received_at)

    def test_exige_login(self):
        response = self.cancel(client=APIClient())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_exige_token_csrf(self):
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(self.donor)

        response = self.cancel(client=client)

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.donation.refresh_from_db()
        self.assertEqual(self.donation.status, DonationStatus.REGISTERED)

    def test_aceita_somente_post(self):
        url = reverse("donations:cancel", args=[self.donation.pk])

        self.assertEqual(self.client.get(url).status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
