"""Testes do fluxo Pix Asaas Sandbox sem chamadas externas."""
import os
from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch

from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from core.factories import make_admin, make_donation, make_listed_item, make_technician, make_user
from laboratory.models import ItemStatus
from wallet.models import PointTransaction, Wallet

from . import services
from .models import Order, OrderStatus, Payment, PaymentStatus

SANDBOX = {
    "ASAAS_SANDBOX_API_KEY": "$aact_hmlg_test_mock",
    "ASAAS_SANDBOX_CUSTOMER_ID": "cus_test_mock",
    "ASAAS_WEBHOOK_TOKEN": "token-webhook-de-testes-com-mais-de-32-caracteres",
}


@patch.dict(os.environ, SANDBOX)
class AsaasPixTests(TestCase):
    def setUp(self):
        self.donor = make_user("doador-pix@example.com")
        self.buyer = make_user("comprador-pix@example.com")
        self.item = make_listed_item(self.donor, make_technician(), make_admin())
        Wallet.for_user(self.buyer).credit_donation(
            make_donation(self.buyer), 500, "Crédito de teste"
        )
        self.order, _ = services.create_order(self.buyer, self.item.pk, points=100)
        self.client = APIClient()
        self.client.force_login(self.buyer)
        self.webhook = reverse("orders:asaas-webhook")

    def generate(self):
        with patch("orders.pix.asaas_api", side_effect=[
            {"object": "list", "hasMore": False, "data": []},  # nenhuma cobrança anterior (RH-15)
            {"id": "pay_test_123"},
            {"payload": "pix-copia-cola", "encodedImage": "YWJj"},
        ]):
            return self.client.post(reverse("orders:pix", args=[self.order.pk]))

    def send(self, *, event="PAYMENT_RECEIVED", value=Decimal("340.00"),
             payment_id="pay_test_123", token=SANDBOX["ASAAS_WEBHOOK_TOKEN"],
             changes=None, missing=()):
        payment = {
            "id": payment_id,
            "customer": SANDBOX["ASAAS_SANDBOX_CUSTOMER_ID"],
            "value": str(value),
            "externalReference": f"rehard-order-{self.order.pk}",
            "billingType": "PIX",
            "status": "RECEIVED",
        }
        payment.update(changes or {})
        for field in missing:
            payment.pop(field, None)
        return APIClient().post(
            self.webhook,
            {"id": "evt_test_1", "event": event, "payment": payment},
            format="json", HTTP_ASAAS_ACCESS_TOKEN=token,
        )

    def test_cria_pix_uma_vez_e_reutiliza_na_retentativa(self):
        response = self.generate()
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["payment"]["pix_copy_paste"], "pix-copia-cola")
        self.assertEqual(Payment.objects.count(), 1)
        response = self.client.post(reverse("orders:pix", args=[self.order.pk]))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(Payment.objects.count(), 1)

    def test_qr_pix_nao_e_exibido_depois_de_cancelar(self):
        response = self.generate()
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["payment"]["pix_copy_paste"], "pix-copia-cola")
        cancelled = self.client.post(reverse("orders:cancel", args=[self.order.pk]))
        self.assertEqual(cancelled.status_code, 200)
        self.assertEqual(cancelled.data["payment"]["status"], PaymentStatus.PENDING)
        self.assertEqual(cancelled.data["payment"]["pix_copy_paste"], "")
        self.assertEqual(cancelled.data["payment"]["pix_qr_code"], "")
        detail = self.client.get(reverse("orders:detail", args=[self.order.pk]))
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.data["payment"]["pix_copy_paste"], "")

    def test_qr_pix_nao_e_exibido_depois_de_expirar(self):
        self.generate()
        Order.objects.filter(pk=self.order.pk).update(
            expires_at=timezone.now() - timedelta(seconds=1)
        )
        detail = self.client.get(reverse("orders:detail", args=[self.order.pk]))
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.data["status"], OrderStatus.EXPIRED)
        self.assertEqual(detail.data["payment"]["pix_copy_paste"], "")
        self.assertEqual(detail.data["payment"]["pix_qr_code"], "")
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, OrderStatus.EXPIRED)

    def test_falta_de_credenciais_recusa_geracao(self):
        with patch.dict(os.environ, {"ASAAS_SANDBOX_API_KEY": ""}):
            response = self.client.post(reverse("orders:pix", args=[self.order.pk]))
        self.assertEqual(response.status_code, 503)
        self.assertFalse(Payment.objects.exists())

    def test_webhook_sem_token_correto_recusado(self):
        self.generate()
        for token in ("", "errado"):
            with self.subTest(token=token):
                response = self.send(token=token)
                self.assertEqual(response.status_code, 403)
                self.order.refresh_from_db()
                self.assertEqual(self.order.status, OrderStatus.AWAITING_PAYMENT)

    def test_webhook_valido_vende_e_debita_pontos_uma_vez(self):
        self.generate()
        response = self.send()
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["result"], "paid")
        self.order.refresh_from_db()
        self.item.refresh_from_db()
        self.assertEqual(self.order.status, OrderStatus.PAID)
        self.assertEqual(self.item.status, ItemStatus.SOLD)
        self.assertEqual(Wallet.objects.get(user=self.buyer).balance, 400)
        self.assertEqual(PointTransaction.objects.filter(order=self.order).count(), 1)
        duplicate = self.send()
        self.assertEqual(duplicate.data["result"], "duplicate")
        self.assertEqual(PointTransaction.objects.filter(order=self.order).count(), 1)
        self.assertEqual(Wallet.objects.get(user=self.buyer).balance, 400)

    def test_valor_divergente_nao_confirma(self):
        self.generate()
        response = self.send(value=Decimal("1.00"))
        self.assertEqual(response.status_code, 400)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, OrderStatus.AWAITING_PAYMENT)
        self.assertEqual(Payment.objects.get().status, PaymentStatus.PENDING)

    def test_webhook_incompleto_ou_de_outra_cobranca_nao_confirma(self):
        self.generate()
        for field in ("value", "externalReference", "billingType", "status", "customer"):
            with self.subTest(missing=field):
                response = self.send(missing=(field,))
                self.assertEqual(response.status_code, 400)
        for changes in (
            {"value": "NaN"},
            {"value": "350.00"},
            {"externalReference": "rehard-order-999999"},
            {"billingType": "BOLETO"},
            {"status": "CONFIRMED"},
            {"customer": "cus_outra_conta"},
        ):
            with self.subTest(changes=changes):
                response = self.send(changes=changes)
                self.assertEqual(response.status_code, 400)

        self.order.refresh_from_db()
        self.item.refresh_from_db()
        self.assertEqual(self.order.status, OrderStatus.AWAITING_PAYMENT)
        self.assertEqual(self.item.status, ItemStatus.RESERVED)
        self.assertEqual(Payment.objects.get().status, PaymentStatus.PENDING)
        self.assertEqual(Wallet.objects.get(user=self.buyer).balance, 500)
        self.assertFalse(PointTransaction.objects.filter(order=self.order).exists())

    def test_pix_tardio_nao_vende_nem_debita(self):
        self.generate()
        Order.objects.filter(pk=self.order.pk).update(
            expires_at=timezone.now() - timedelta(minutes=1)
        )
        response = self.send()
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["result"], "manual_review")
        self.order.refresh_from_db()
        self.item.refresh_from_db()
        self.assertEqual(self.order.status, OrderStatus.EXPIRED)
        self.assertEqual(self.item.status, ItemStatus.LISTED)
        self.assertEqual(Payment.objects.get().status, PaymentStatus.CONFIRMED)
        self.assertFalse(PointTransaction.objects.filter(order=self.order).exists())
        self.assertEqual(Wallet.objects.get(user=self.buyer).balance, 500)

    def test_pix_apos_cancelamento_exige_conciliacao_sem_venda(self):
        self.generate()
        cancelled = self.client.post(reverse("orders:cancel", args=[self.order.pk]))
        self.assertEqual(cancelled.status_code, 200)

        response = self.send()
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["result"], "manual_review")
        self.order.refresh_from_db()
        self.item.refresh_from_db()
        self.assertEqual(self.order.status, OrderStatus.CANCELLED)
        self.assertEqual(self.item.status, ItemStatus.LISTED)
        self.assertEqual(Payment.objects.get().status, PaymentStatus.CONFIRMED)
        self.assertEqual(Wallet.objects.get(user=self.buyer).balance, 500)
        self.assertFalse(PointTransaction.objects.filter(order=self.order).exists())
        self.assertEqual(self.send().data["result"], "duplicate")

    def test_evento_nao_pago_ou_desconhecido_ignorado(self):
        self.generate()
        self.assertEqual(self.send(event="PAYMENT_CREATED").data["result"], "ignored")
        self.assertEqual(self.send(payment_id="pay_outra_conta").data["result"], "unknown")
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, OrderStatus.AWAITING_PAYMENT)

    def test_outro_usuario_nao_gera_pix_para_pedido(self):
        other = APIClient()
        other.force_login(make_user("outro-pix@example.com"))
        response = other.post(reverse("orders:pix", args=[self.order.pk]))
        self.assertEqual(response.status_code, 404)

    def test_pix_exige_sessao_e_csrf(self):
        url = reverse("orders:pix", args=[self.order.pk])
        self.assertEqual(APIClient().post(url).status_code, 403)
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(self.buyer)
        self.assertEqual(client.post(url).status_code, 403)


    def test_qr_indisponivel_preserva_cobranca_e_reutiliza(self):
        from .pix import AsaasUnavailable

        url = reverse("orders:pix", args=[self.order.pk])
        with patch("orders.pix.asaas_api", side_effect=[
            {"object": "list", "hasMore": False, "data": []},
            {"id": "pay_test_123"}, AsaasUnavailable("QR pendente")
        ]) as api:
            response = self.client.post(url)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.data["payment"]["pix_copy_paste"], "")
            self.assertEqual(api.call_count, 3)
        original = Payment.objects.get()
        with patch("orders.pix.asaas_api", return_value={
            "payload": "pix-copia-cola", "encodedImage": "YWJj"
        }) as api:
            response = self.client.post(url)
            self.assertEqual(response.status_code, 200)
            api.assert_called_once_with("GET", "/payments/pay_test_123/pixQrCode")
        self.assertEqual(Payment.objects.count(), 1)
        original.refresh_from_db()
        self.assertEqual(original.pix_copy_paste, "pix-copia-cola")

    def test_admin_filtro_conciliacao_somente_leitura(self):
        self.generate()
        from accounts.models import User

        admin_user = User.objects.create_superuser(
            "admin-conciliacao@example.com", "senha-forte-de-teste-123!", name="Admin de teste"
        )
        admin_client = APIClient()
        admin_client.force_login(admin_user)
        url = reverse("admin:orders_payment_changelist")
        response = admin_client.get(url, {"reconciliation": "required"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.context["cl"].result_count, 0)

        self.client.post(reverse("orders:cancel", args=[self.order.pk]))
        self.assertEqual(self.send().data["result"], "manual_review")
        response = admin_client.get(url, {"reconciliation": "required"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.context["cl"].result_count, 1)
        self.assertContains(response, "Requer conciliação")
        self.assertContains(response, "pay_test_123")
        self.assertEqual(Payment.objects.get().status, PaymentStatus.CONFIRMED)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, OrderStatus.CANCELLED)
