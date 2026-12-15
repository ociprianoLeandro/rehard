from datetime import timedelta
from decimal import Decimal
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from core.factories import (
    make_admin,
    make_donation,
    make_donation_in_triage,
    make_listed_item,
    make_order,
    make_technician,
    make_user,
)
from donations.models import DonationPhoto, DonationStatus
from laboratory.models import TechnicalReport
from orders.models import OrderStatus, Payment, PaymentStatus
from wallet.models import Wallet


class AdminApiTestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = make_admin()
        cls.technician = make_technician()
        cls.ana = make_user("ana@example.com", name="Ana Paula")
        cls.joao = make_user("joao@example.com", name="João Mendes")

    def setUp(self):
        self.client = APIClient()
        self.client.force_login(self.admin)


class OverviewTests(AdminApiTestCase):
    url = "/api/admin/overview/"

    def test_banco_sem_movimento_devolve_zeros_e_oito_semanas(self):
        data = self.client.get(self.url).json()

        self.assertEqual(data["period"]["days"], 30)
        self.assertEqual(data["pending"], {"to_publish": 0, "awaiting_payment": 0, "to_check": 0})
        self.assertEqual(data["metrics"]["donations_received"], {"value": 0, "previous": 0, "change": None})
        self.assertEqual(data["metrics"]["sales_total"]["value"], "0.00")
        self.assertEqual(len(data["weekly"]), 8)
        self.assertEqual(data["latest_orders"], [])
        self.assertEqual(set(data["pipeline"]), {
            "awaiting_delivery", "in_triage", "in_repair", "in_stock",
            "listed", "reserved", "sold", "recycled",
        })

    def test_periodo_invalido_responde_400(self):
        for days in ("15", "abc", "-30", ""):
            with self.subTest(days=days):
                self.assertEqual(self.client.get(self.url, {"days": days}).status_code, 400)

    def test_conta_doacoes_vendas_pontos_e_pendencias(self):
        make_donation(self.ana)  # aguardando entrega
        make_donation_in_triage(self.ana, self.technician)  # recebida agora
        item = make_listed_item(self.joao, self.technician, self.admin, sale_price=Decimal("100.00"))
        now = timezone.now()
        make_order(
            self.ana, item, status=OrderStatus.PAID, paid_at=now,
            points_used=100, discount=Decimal("5.00"),
        )
        Wallet.for_user(self.joao).credit_donation(item.donation, 200)

        data = self.client.get(self.url, {"days": 7}).json()

        metrics = data["metrics"]
        self.assertEqual(metrics["donations_received"]["value"], 2)
        self.assertEqual(metrics["items_sold"]["value"], 1)
        self.assertEqual(metrics["sales_total"]["value"], "95.00")
        self.assertEqual(metrics["discount_total"]["value"], "5.00")
        self.assertEqual(metrics["points_credited"]["value"], 200)
        self.assertEqual(data["pipeline"]["awaiting_delivery"], 1)
        self.assertEqual(data["pipeline"]["in_triage"], 2)
        self.assertEqual(data["weekly"][-1]["donations_received"], 2)
        self.assertEqual(data["weekly"][-1]["items_sold"], 1)
        self.assertEqual(data["latest_orders"][0]["buyer"]["name"], "Ana Paula")

    def test_variacao_compara_com_o_periodo_anterior(self):
        old = make_donation_in_triage(self.ana, self.technician)
        type(old).objects.filter(pk=old.pk).update(received_at=timezone.now() - timedelta(days=40))
        make_donation_in_triage(self.joao, self.technician)
        make_donation_in_triage(self.joao, self.technician)

        metric = self.client.get(self.url).json()["metrics"]["donations_received"]

        self.assertEqual(metric, {"value": 2, "previous": 1, "change": 100})

    def test_pedidos_para_conferir(self):
        item = make_listed_item(self.joao, self.technician, self.admin)
        late = make_order(self.ana, item, status=OrderStatus.EXPIRED)
        Payment.objects.create(
            order=late, external_id="pay_tarde", amount=late.total,
            status=PaymentStatus.CONFIRMED, confirmed_at=timezone.now(),
        )
        item2 = make_listed_item(make_user("c@example.com"), self.technician, self.admin)
        make_order(self.joao, item2, pix_creation_started_at=timezone.now())

        data = self.client.get(self.url).json()

        self.assertEqual(data["pending"]["to_check"], 2)
        self.assertEqual(data["pending"]["awaiting_payment"], 1)


class DonationTests(AdminApiTestCase):
    url = "/api/admin/donations/"

    def test_lista_doacoes_de_todos_com_filtro_e_busca(self):
        first = make_donation(self.ana, description="Notebook Dell")
        make_donation(self.joao, description="HD externo")
        make_donation(self.joao, description="Memória").change_status(
            DonationStatus.CANCELLED, by=self.joao
        )

        data = self.client.get(self.url).json()
        self.assertEqual(data["count"], 3)
        self.assertEqual(data["status_counts"]["ALL"], 3)
        self.assertEqual(data["status_counts"]["CANCELLED"], 1)

        cancelled = self.client.get(self.url, {"status": "CANCELLED"}).json()
        self.assertEqual(cancelled["count"], 1)

        by_name = self.client.get(self.url, {"search": "ana paula"}).json()
        self.assertEqual([row["id"] for row in by_name["results"]], [first.pk])

        by_id = self.client.get(self.url, {"search": f"#{first.pk}"}).json()
        self.assertIn(first.pk, [row["id"] for row in by_id["results"]])

    def test_status_invalido_responde_400(self):
        self.assertEqual(self.client.get(self.url, {"status": "X"}).status_code, 400)

    def test_detalhe_traz_doador_laudo_itens_e_credito(self):
        item = make_listed_item(self.ana, self.technician, self.admin)
        donation = item.donation
        Wallet.for_user(self.ana).credit_donation(donation, 150)

        data = self.client.get(f"{self.url}{donation.pk}/").json()

        self.assertEqual(data["donor"]["email"], "ana@example.com")
        self.assertEqual(data["donor_summary"], {"donations": 1, "completed": 0, "balance": 150})
        self.assertEqual(data["technical_report"]["description"], "Laudo de teste.")
        self.assertEqual(data["items"][0]["status"], "LISTED")
        self.assertEqual(data["credit"]["points"], 150)
        self.assertEqual([entry["status"] for entry in data["status_history"]],
                         ["REGISTERED", "RECEIVED", "IN_TRIAGE"])
        self.assertNotIn("password", str(data))

    def test_doacao_inexistente_responde_404(self):
        self.assertEqual(self.client.get(f"{self.url}999999/").status_code, 404)


class DonationPhotoTests(AdminApiTestCase):
    def setUp(self):
        super().setUp()
        files = Path(self.enterContext(TemporaryDirectory()))
        self.enterContext(self.settings(MEDIA_ROOT=files / "public", DONATION_PHOTO_ROOT=files / "private"))

    def photo_for(self, donation):
        buffer = BytesIO()
        Image.new("RGB", (8, 6), color="white").save(buffer, format="JPEG")
        return DonationPhoto.objects.create(
            donation=donation,
            image=SimpleUploadedFile("foto.jpg", buffer.getvalue(), content_type="image/jpeg"),
        )

    def test_administrador_ve_foto_e_rota_confere_a_doacao(self):
        donation = make_donation(self.ana)
        other = make_donation(self.joao)
        photo = self.photo_for(donation)

        detail = self.client.get(f"/api/admin/donations/{donation.pk}/").json()
        self.assertEqual(detail["photos"][0]["url"], f"/api/admin/donations/{donation.pk}/photos/{photo.pk}/")

        response = self.client.get(detail["photos"][0]["url"])
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "image/jpeg")
        self.assertTrue(b"".join(response.streaming_content))

        wrong = self.client.get(f"/api/admin/donations/{other.pk}/photos/{photo.pk}/")
        self.assertEqual(wrong.status_code, 404)


class OrderTests(AdminApiTestCase):
    url = "/api/admin/orders/"

    def setUp(self):
        super().setUp()
        self.item = make_listed_item(self.joao, self.technician, self.admin, sale_price=Decimal("80.00"))
        self.order = make_order(self.ana, self.item, status=OrderStatus.EXPIRED)
        self.payment = Payment.objects.create(
            order=self.order, external_id="pay_tarde", amount=self.order.total,
            pix_copy_paste="000201-segredo", pix_qr_code="base64-segredo",
            status=PaymentStatus.CONFIRMED, confirmed_at=timezone.now(),
        )

    def test_lista_filtra_por_status_e_conferencia(self):
        data = self.client.get(self.url).json()
        self.assertEqual(data["count"], 1)
        self.assertTrue(data["results"][0]["needs_check"])
        self.assertEqual(data["status_counts"]["CHECK"], 1)

        self.assertEqual(self.client.get(self.url, {"check": "1"}).json()["count"], 1)
        self.assertEqual(self.client.get(self.url, {"status": "PAID"}).json()["count"], 0)
        self.assertEqual(self.client.get(self.url, {"search": "ana"}).json()["count"], 1)
        self.assertEqual(self.client.get(self.url, {"status": "X"}).status_code, 400)

    def test_detalhe_traz_pagamento_sem_dados_do_pix(self):
        response = self.client.get(f"{self.url}{self.order.pk}/")
        data = response.json()

        self.assertEqual(data["item"]["name"], "Item nível A")
        self.assertEqual(data["payments"][0]["external_id"], "pay_tarde")
        self.assertIn("Pagamento confirmado pelo provedor", [event["label"] for event in data["timeline"]])
        self.assertNotIn("segredo", response.content.decode())


class PointTests(AdminApiTestCase):
    url = "/api/admin/points/"

    def test_extrato_geral_com_totais_e_filtros(self):
        first = make_donation_in_triage(self.ana, self.technician)
        second = make_donation_in_triage(self.joao, self.technician)
        Wallet.for_user(self.ana).credit_donation(first, 120)
        Wallet.for_user(self.joao).credit_donation(second, 80)

        data = self.client.get(self.url).json()
        self.assertEqual(data["count"], 2)
        self.assertEqual(data["totals"], {"days": 30, "credited": 200, "used": 0, "balance": 200})
        self.assertEqual(data["results"][0]["user"]["name"], "João Mendes")

        only_ana = self.client.get(self.url, {"search": "ana@"}).json()
        self.assertEqual(only_ana["count"], 1)
        self.assertEqual(self.client.get(self.url, {"kind": "PURCHASE_DEBIT"}).json()["count"], 0)
        self.assertEqual(self.client.get(self.url, {"kind": "X"}).status_code, 400)


class ReadOnlyReportTests(TestCase):
    """O laudo continua sem edição pelo administrador: a área só lê (RN15)."""

    def test_nao_ha_rota_de_escrita_para_laudo(self):
        client = APIClient()
        client.force_login(make_admin("outro-admin@example.com"))
        donation = make_donation_in_triage(make_user("d@example.com"), make_technician("t2@example.com"))
        TechnicalReport.objects.create(donation=donation, technician=donation.received_by, description="x")
        self.assertEqual(client.patch(f"/api/admin/donations/{donation.pk}/", {}).status_code, 405)
