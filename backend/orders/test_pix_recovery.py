"""RH-15: recuperação de cobrança Pix quando a resposta do Asaas se perde.

Um Asaas falso guarda as cobranças que "existem" no provedor, para simular
o caso real: o POST cria a cobrança, mas a resposta não chega à aplicação.
"""

import os
import threading
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from django.db import connection
from django.test import TestCase, TransactionTestCase
from django.urls import reverse
from rest_framework.test import APIClient

from core.factories import make_admin, make_donation, make_listed_item, make_technician, make_user
from laboratory.models import ItemStatus
from wallet.models import PointTransaction, Wallet

from . import pix, services
from .models import Order, OrderStatus, Payment
from .pix import AsaasUnavailable
from .test_pix import SANDBOX


class FakeAsaas:
    """Responde como a API do Asaas Sandbox para listar, criar e consultar QR."""

    def __init__(self, customer):
        self.customer = customer
        self.charges = []
        self.posts = 0
        self.lists = 0
        self.post_mode = "ok"  # ok | lost_response | fail
        self.list_failures = 0
        self.has_more = False
        self.hide_after_create = 0  # quantas listagens não enxergam a cobrança recém-criada
        self.fail_lookup_after_post = False  # a consulta de recuperação também falha

    def charge(self, reference, *, value, customer=None, billing="PIX", status="PENDING",
               deleted=False, charge_id=None):
        charge = {
            "id": charge_id or f"pay_fake_{len(self.charges) + 1}",
            "customer": customer or self.customer,
            "billingType": billing,
            "value": float(value),
            "externalReference": reference,
            "status": status,
            "deleted": deleted,
        }
        self.charges.append(charge)
        return charge

    def __call__(self, method, endpoint, *, data=None):
        if method == "GET" and endpoint.startswith("/payments?"):
            self.lists += 1
            if self.list_failures:
                self.list_failures -= 1
                raise AsaasUnavailable("Falha temporária ao listar.")
            query = parse_qs(urlsplit(endpoint).query)
            prefix = query["externalReference"][0]
            visible = self.charges
            if self.hide_after_create:
                self.hide_after_create -= 1
                visible = visible[:-1]
            # O filtro do Asaas não é documentado como exato: imita uma busca parcial.
            data_ = [c for c in visible if c["externalReference"].startswith(prefix)]
            return {"object": "list", "hasMore": self.has_more, "totalCount": len(data_), "data": data_}
        if method == "POST" and endpoint == "/payments":
            self.posts += 1
            if self.post_mode == "fail":
                raise AsaasUnavailable("Asaas recusou a criação.")
            created = self.charge(data["externalReference"], value=data["value"])
            if self.post_mode == "lost_response":
                if self.fail_lookup_after_post:
                    self.fail_lookup_after_post = False
                    self.list_failures = 1
                raise AsaasUnavailable("Timeout depois de o Asaas criar a cobrança.")
            return {"id": created["id"]}
        if method == "GET" and endpoint.endswith("/pixQrCode"):
            return {"payload": "pix-copia-cola", "encodedImage": "YWJj"}
        raise AssertionError(f"Chamada inesperada ao Asaas: {method} {endpoint}")


@patch.dict(os.environ, SANDBOX)
class PixRecoveryTests(TestCase):
    def setUp(self):
        donor = make_user("doador-rh15@example.com")
        self.buyer = make_user("comprador-rh15@example.com")
        self.item = make_listed_item(donor, make_technician(), make_admin())
        Wallet.for_user(self.buyer).credit_donation(make_donation(self.buyer), 500, "Crédito")
        self.order, _ = services.create_order(self.buyer, self.item.pk, points=100)
        self.reference = f"rehard-order-{self.order.pk}"
        self.client = APIClient()
        self.client.force_login(self.buyer)
        self.asaas = FakeAsaas(SANDBOX["ASAAS_SANDBOX_CUSTOMER_ID"])

    def generate(self):
        with patch("orders.pix.asaas_api", side_effect=self.asaas):
            return self.client.post(reverse("orders:pix", args=[self.order.pk]))

    def assert_reservation_untouched(self):
        self.order.refresh_from_db()
        self.item.refresh_from_db()
        self.assertEqual(self.order.status, OrderStatus.AWAITING_PAYMENT)
        self.assertEqual(self.item.status, ItemStatus.RESERVED)
        self.assertFalse(PointTransaction.objects.filter(order=self.order).exists())

    # ---------- recuperação ----------

    def test_timeout_apos_criacao_recupera_sem_novo_post(self):
        self.asaas.post_mode = "lost_response"

        response = self.generate()

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.asaas.posts, 1)
        payment = Payment.objects.get()
        self.assertEqual(payment.external_id, self.asaas.charges[0]["id"])
        self.assertEqual(payment.amount, self.order.total)
        self.assertEqual(response.data["payment"]["pix_copy_paste"], "pix-copia-cola")

    def test_cobranca_que_aparece_so_na_retentativa_nao_e_duplicada(self):
        self.asaas.post_mode = "lost_response"
        # As duas listagens da primeira tentativa (antes do POST e logo após o
        # timeout) ainda não enxergam a cobrança; a retentativa já a enxerga.
        self.asaas.hide_after_create = 2

        first = self.generate()
        second = self.generate()

        self.assertEqual(first.status_code, 503)
        self.assertEqual(second.status_code, 200, second.data)
        self.assertEqual(self.asaas.posts, 1)
        self.assertEqual(len(self.asaas.charges), 1)
        self.assertEqual(Payment.objects.get().external_id, self.asaas.charges[0]["id"])

    def test_cobranca_existente_no_provedor_e_adotada_antes_do_post(self):
        # Ex.: o worker foi encerrado no meio do POST e nada foi gravado localmente.
        existing = self.asaas.charge(self.reference, value=self.order.total)

        response = self.generate()

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.asaas.posts, 0)
        self.assertEqual(Payment.objects.get().external_id, existing["id"])

    def test_cobranca_local_existente_dispensa_consulta(self):
        self.generate()
        lists, posts = self.asaas.lists, self.asaas.posts

        response = self.generate()

        self.assertEqual(response.status_code, 200)
        self.assertEqual((self.asaas.lists, self.asaas.posts), (lists, posts))
        self.assertEqual(Payment.objects.count(), 1)

    # ---------- ambiguidade: falha segura, sem duplicar ----------

    def test_multiplas_correspondencias_exigem_conciliacao(self):
        self.asaas.charge(self.reference, value=self.order.total)
        self.asaas.charge(self.reference, value=self.order.total)

        with self.assertLogs("orders.pix", level="WARNING"):
            response = self.generate()

        self.assertEqual(response.status_code, 409)
        self.assertIn("mais de uma cobrança", response.data["detail"])
        self.assertEqual(self.asaas.posts, 0)
        self.assertFalse(Payment.objects.exists())
        self.assert_reservation_untouched()

    def test_cobranca_divergente_nao_e_adotada(self):
        cases = {
            "valor": {"value": self.order.total + 1},
            "cliente": {"value": self.order.total, "customer": "cus_outro"},
            "tipo": {"value": self.order.total, "billing": "BOLETO"},
            "status pago": {"value": self.order.total, "status": "RECEIVED"},
            "status estornado": {"value": self.order.total, "status": "REFUNDED"},
        }
        for label, fields in cases.items():
            with self.subTest(divergencia=label):
                self.asaas.charges.clear()
                self.asaas.charge(self.reference, **fields)

                with self.assertLogs("orders.pix", level="WARNING"):
                    response = self.generate()

                self.assertEqual(response.status_code, 409)
                self.assertEqual(self.asaas.posts, 0)
                self.assertFalse(Payment.objects.exists())
        self.assert_reservation_untouched()

    def test_listagem_paginada_e_tratada_como_ambigua(self):
        self.asaas.has_more = True

        response = self.generate()

        self.assertEqual(response.status_code, 409)
        self.assertEqual(self.asaas.posts, 0)

    def test_referencia_parecida_e_cobranca_removida_sao_ignoradas(self):
        # Filtro parcial do provedor: "rehard-order-1" também traria "rehard-order-10".
        self.asaas.charge(f"{self.reference}0", value=self.order.total)
        self.asaas.charge(self.reference, value=self.order.total, deleted=True)

        response = self.generate()

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.asaas.posts, 1)
        created = self.asaas.charges[-1]
        self.assertEqual(Payment.objects.get().external_id, created["id"])

    # ---------- falhas do provedor ----------

    def test_falha_temporaria_na_consulta_nao_cria_cobranca(self):
        self.asaas.list_failures = 1

        response = self.generate()

        self.assertEqual(response.status_code, 503)
        self.assertEqual(self.asaas.posts, 0)
        self.assertFalse(Payment.objects.exists())
        self.assert_reservation_untouched()

    def test_falha_ambigua_sem_cobranca_visivel_bloqueia_novo_post(self):
        self.asaas.post_mode = "fail"

        failed = self.generate()
        self.asaas.post_mode = "ok"
        retried = self.generate()

        self.assertEqual(failed.status_code, 503)
        self.assertEqual(retried.status_code, 409, retried.data)
        self.assertEqual(self.asaas.posts, 1)
        self.assertEqual(len(self.asaas.charges), 0)
        self.assertFalse(Payment.objects.exists())
        self.assertIsNotNone(Order.objects.get(pk=self.order.pk).pix_creation_started_at)
        self.assert_reservation_untouched()

    def test_visibilidade_prolongada_nao_permite_segundo_post(self):
        self.asaas.post_mode = "lost_response"
        self.asaas.hide_after_create = 4
        self.assertEqual(self.generate().status_code, 503)
        self.assertIsNotNone(Order.objects.get(pk=self.order.pk).pix_creation_started_at)
        self.assertEqual(self.generate().status_code, 409)
        self.assertEqual(self.generate().status_code, 409)
        self.assertEqual(self.asaas.posts, 1)
        self.assertEqual(self.generate().status_code, 200)
        self.assertEqual(self.asaas.posts, 1)
        self.assertEqual(Payment.objects.count(), 1)

    def test_intencao_persistida_antes_do_post_sobrevive_reinicio(self):
        from django.utils import timezone

        Order.objects.filter(pk=self.order.pk).update(pix_creation_started_at=timezone.now())
        self.assertEqual(self.generate().status_code, 409)
        self.assertEqual(self.asaas.posts, 0)
        existing = self.asaas.charge(self.reference, value=self.order.total)
        self.assertEqual(self.generate().status_code, 200)
        self.assertEqual(Payment.objects.get().external_id, existing["id"])
        self.assertEqual(self.asaas.posts, 0)

    def test_listagem_malformada_nao_autoriza_post(self):
        for result in ({"data": []}, {"hasMore": False, "data": [None]},
                       {"hasMore": False, "data": [{}]}):
            with self.subTest(result=result), patch("orders.pix.asaas_api", return_value=result) as api:
                response = self.client.post(reverse("orders:pix", args=[self.order.pk]))
                self.assertEqual(response.status_code, 409)
                self.assertEqual(api.call_count, 1)
        self.assertFalse(Payment.objects.exists())
        self.assertIsNone(Order.objects.get(pk=self.order.pk).pix_creation_started_at)

    def test_timeout_e_falha_na_consulta_seguinte_nao_duplicam_na_retentativa(self):
        # O POST criou a cobrança, a resposta se perdeu e a consulta de
        # recuperação também falhou: nada é gravado agora, e a próxima tentativa
        # encontra a cobrança antes de qualquer novo POST.
        self.asaas.post_mode = "lost_response"
        self.asaas.fail_lookup_after_post = True

        first = self.generate()
        retried = self.generate()

        self.assertEqual(first.status_code, 503)
        self.assertEqual(retried.status_code, 200, retried.data)
        self.assertEqual(self.asaas.posts, 1)
        self.assertEqual(Payment.objects.get().external_id, self.asaas.charges[0]["id"])

    def test_simulador_do_e2e_acompanha_a_consulta_previa(self):
        # O job E2E usa core/management/commands/run_qa_e2e_server.py como Asaas.
        from core.management.commands.run_qa_e2e_server import MOCK_CUSTOMER, mock_asaas_api

        with patch.dict(os.environ, {"ASAAS_SANDBOX_CUSTOMER_ID": MOCK_CUSTOMER}), \
                patch("orders.pix.asaas_api", side_effect=mock_asaas_api):
            response = self.client.post(reverse("orders:pix", args=[self.order.pk]))

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(Payment.objects.get().external_id, f"pay_rehard_qa_{self.order.pk}")

    # ---------- o restante do fluxo continua igual ----------

    def test_webhook_da_cobranca_recuperada_conclui_a_venda_uma_vez(self):
        self.asaas.post_mode = "lost_response"
        self.generate()
        payment = Payment.objects.get()
        event = {
            "id": "evt_rh15",
            "event": "PAYMENT_RECEIVED",
            "payment": {
                "id": payment.external_id,
                "customer": SANDBOX["ASAAS_SANDBOX_CUSTOMER_ID"],
                "value": str(self.order.total),
                "externalReference": self.reference,
                "billingType": "PIX",
                "status": "RECEIVED",
            },
        }

        def deliver():
            return APIClient().post(
                reverse("orders:asaas-webhook"), event, format="json",
                HTTP_ASAAS_ACCESS_TOKEN=SANDBOX["ASAAS_WEBHOOK_TOKEN"],
            )

        self.assertEqual(deliver().data["result"], "paid")
        self.assertEqual(deliver().data["result"], "duplicate")
        self.order.refresh_from_db()
        self.item.refresh_from_db()
        self.assertEqual(self.order.status, OrderStatus.PAID)
        self.assertEqual(self.item.status, ItemStatus.SOLD)
        self.assertEqual(PointTransaction.objects.filter(order=self.order).count(), 1)


class PixDurabilityTests(TransactionTestCase):
    """Conexões PostgreSQL reais; o estado incerto precisa sobreviver ao rollback."""
    serialized_rollback = True

    def setUp(self):
        self.buyer = make_user("durability-buyer@example.com")
        self.item = make_listed_item(make_user("durability-donor@example.com"),
                                     make_technician(), make_admin())
        self.order, _ = services.create_order(self.buyer, self.item.pk)
        self.asaas = FakeAsaas(SANDBOX["ASAAS_SANDBOX_CUSTOMER_ID"])

    def test_intencao_sobrevive_falha_e_nova_conexao(self):
        self.asaas.post_mode = "lost_response"
        self.asaas.hide_after_create = 4
        with patch.dict(os.environ, SANDBOX), patch("orders.pix.asaas_api", side_effect=self.asaas):
            with self.assertRaises(AsaasUnavailable):
                pix.create_pix_for_order(self.order.pk)
            connection.close()
            self.assertIsNotNone(Order.objects.get(pk=self.order.pk).pix_creation_started_at)
            self.assertFalse(Payment.objects.exists())
            for _ in range(2):
                with self.assertRaises(pix.PixReconciliationRequired):
                    pix.create_pix_for_order(self.order.pk)
            pix.create_pix_for_order(self.order.pk)
        self.assertEqual(self.asaas.posts, 1)
        self.assertEqual(Payment.objects.filter(order=self.order).count(), 1)

    def test_duas_conexoes_nao_criam_duas_cobrancas(self):
        barrier = threading.Barrier(2)

        def attempt():
            try:
                barrier.wait(timeout=10)
                return pix.create_pix_for_order(self.order.pk).pk
            except pix.PixReconciliationRequired:
                return None
            finally:
                connection.close()

        with patch.dict(os.environ, SANDBOX), patch("orders.pix.asaas_api", side_effect=self.asaas):
            with ThreadPoolExecutor(max_workers=2) as pool:
                futures = [pool.submit(attempt) for _ in range(2)]
                results = [future.result(timeout=30) for future in futures]
        self.assertTrue(any(result is not None for result in results))
        self.assertEqual(self.asaas.posts, 1)
        self.assertEqual(Payment.objects.filter(order=self.order).count(), 1)
