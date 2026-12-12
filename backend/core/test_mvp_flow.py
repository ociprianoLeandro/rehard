"""Teste integrado UC01→UC04 no Django, com provedor Asaas Sandbox simulado.

Exercita as APIs e a ação real de publicação no Django Admin. Não substitui
teste E2E no navegador, homologação externa do Asaas ou deploy HTTPS.
"""
import os
from decimal import Decimal
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.urls import reverse
from PIL import Image
from rest_framework.test import APIClient

from catalog.models import Category
from core.factories import make_admin, make_technician, make_user
from donations.models import Donation, DonationStatus
from laboratory.models import Item, ItemStatus
from orders.models import Order, OrderStatus, PaymentStatus
from wallet.models import PointTransaction, Wallet

SANDBOX_TEST = {
    "ASAAS_SANDBOX_API_KEY": "$aact_hmlg_test_mock",
    "ASAAS_SANDBOX_CUSTOMER_ID": "cus_test_mock",
    "ASAAS_WEBHOOK_TOKEN": "token-simulado-homologacao-rehard-12345678",
}


def picture(name="item.jpg"):
    image = BytesIO()
    Image.new("RGB", (24, 16), "white").save(image, format="JPEG")
    return SimpleUploadedFile(name, image.getvalue(), content_type="image/jpeg")


class MVPFlowTests(TestCase):
    def setUp(self):
        root = Path(self.enterContext(TemporaryDirectory()))
        self.enterContext(self.settings(
            MEDIA_ROOT=root / "public",
            DONATION_PHOTO_ROOT=root / "private",
        ))
        self.donor = make_user("doador-integrado@example.com")
        self.technician = make_technician("tecnico-integrado@example.com")
        self.admin = make_admin("admin-integrado@example.com")
        self.admin.is_staff = True
        self.admin.is_superuser = True
        self.admin.save(update_fields=["is_staff", "is_superuser"])
        self.donor_api = APIClient()
        self.donor_api.force_login(self.donor)
        self.tech_api = APIClient()
        self.tech_api.force_login(self.technician)
        self.admin_api = APIClient()
        self.admin_api.force_login(self.admin)

    def test_doacao_triagem_pontos_catalogo_pix_e_venda_sem_debito_duplo(self):
        """UC01→UC04, RF04–RF22, RN08, RN10 e RN18: caminho de aprovação."""
        # UC01: doador cadastra equipamento com termo e foto.
        cat = Category.objects.get(slug="placa-de-video")
        registration = self.donor_api.get(reverse("donations:registration"))
        self.assertEqual(registration.status_code, 200, registration.data)
        version = registration.data["terms"]["version"]
        response = self.donor_api.post(
            reverse("donations:create"),
            {
                "category": cat.pk,
                "description": "Placa de vídeo quebrada",
                "reported_defect": "Não inicia",
                "terms_accepted": "true",
                "terms_version": version,
                "photos": [picture("doacao.jpg")],
            },
            format="multipart",
        )
        self.assertEqual(response.status_code, 201, response.data)
        donation = Donation.objects.get(pk=response.data["id"])
        self.assertEqual(donation.status, DonationStatus.REGISTERED)

        # UC02: equipe recebe, registra laudo e itens e conclui triagem.
        prefix = f"/api/laboratory/donations/{donation.pk}/"
        self.assertEqual(self.tech_api.post(prefix + "receive/").status_code, 200)
        self.assertEqual(self.tech_api.post(prefix + "start-triage/").status_code, 200)
        self.assertIn(
            self.tech_api.put(prefix + "report/", {
                "description": "Observações internas: contato fictício 83999999999",
                "recycled_parts_notes": "",
            }, format="json").status_code,
            (200, 201),
        )
        item_response = self.tech_api.post(
            prefix + "items/",
            {
                "category": cat.pk,
                "description": "Placa de vídeo consertada",
                "condition_level": "A",
                "photos": [picture("item.jpg")],
            }, format="multipart",
        )
        self.assertEqual(item_response.status_code, 201, item_response.data)
        done = self.tech_api.post(prefix + "complete/")
        self.assertEqual(done.status_code, 200, done.data)
        credit = done.data["credited_points"]
        self.assertGreaterEqual(credit, 100)
        self.assertEqual(Wallet.objects.get(user=self.donor).balance, credit)
        donation.refresh_from_db()
        self.assertEqual(donation.status, DonationStatus.COMPLETED)
        item = Item.objects.get(donation=donation)
        self.assertEqual(item.status, ItemStatus.IN_STOCK)

        # UC03: administrador publica com resumo público revisado, não o laudo interno.
        published = self.admin_api.post(
            reverse("admin:laboratory_item_changelist"),
            {
                "action": "publish_item", "_selected_action": [str(item.pk)],
                "apply": "1", "sale_price": str(item.suggested_price),
                "public_description": "Placa de vídeo recondicionada, teste aprovado.",
                "public_report": "Funcionamento e temperatura verificados.",
                "justification": "",
            },
        )
        self.assertEqual(published.status_code, 302)
        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.LISTED)
        detail_url = reverse("public_catalog:item-detail", args=[item.pk])
        detail = APIClient().get(detail_url)
        self.assertEqual(detail.status_code, 200)
        self.assertNotIn("83999999999", str(detail.data))
        self.assertEqual(detail.data["report"], "Funcionamento e temperatura verificados.")

        # UC04: comprador reserva usando pontos ganhos na própria doação.
        checkout = self.donor_api.get(reverse("orders:checkout", args=[item.pk]))
        self.assertEqual(checkout.status_code, 200)
        self.assertGreaterEqual(checkout.data["points"]["available"], 100)
        order_response = self.donor_api.post(
            reverse("orders:list"), {"item": item.pk, "points": 100}, format="json"
        )
        self.assertEqual(order_response.status_code, 201, order_response.data)
        order = Order.objects.get(pk=order_response.data["id"])
        self.assertEqual(order.status, OrderStatus.AWAITING_PAYMENT)
        self.assertEqual(Wallet.objects.get(user=self.donor).balance, credit)

        # Pix: nenhuma chamada externa; apenas mocks do contrato com Sandbox.
        with patch.dict(os.environ, SANDBOX_TEST), patch(
            "orders.pix.asaas_api",
            side_effect=[
                {"object": "list", "hasMore": False, "data": []},  # consulta antes do POST (RH-15)
                {"id": "pay_integracao_1"},
                {"payload": "pix-dinamico-sandbox", "encodedImage": "YWJj"},
            ],
        ):
            pix_response = self.donor_api.post(reverse("orders:pix", args=[order.pk]))
            self.assertEqual(pix_response.status_code, 200, pix_response.data)
            self.assertEqual(
                pix_response.data["payment"]["pix_copy_paste"], "pix-dinamico-sandbox"
            )
            event = {
                "id": "evt_integracao_1", "event": "PAYMENT_RECEIVED",
                "payment": {
                    "id": "pay_integracao_1", "value": str(order.total),
                    "externalReference": f"rehard-order-{order.pk}",
                    "customer": SANDBOX_TEST["ASAAS_SANDBOX_CUSTOMER_ID"],
                    "billingType": "PIX", "status": "RECEIVED",
                },
            }
            headers = {"HTTP_ASAAS_ACCESS_TOKEN": SANDBOX_TEST["ASAAS_WEBHOOK_TOKEN"]}
            webhook = APIClient().post(
                reverse("orders:asaas-webhook"), event, format="json", **headers
            )
            self.assertEqual(webhook.status_code, 200, webhook.data)
            self.assertEqual(webhook.data["result"], "paid")
            duplicate = APIClient().post(
                reverse("orders:asaas-webhook"), event, format="json", **headers
            )
            self.assertEqual(duplicate.data["result"], "duplicate")

        order.refresh_from_db()
        item.refresh_from_db()
        self.assertEqual(order.status, OrderStatus.PAID)
        self.assertEqual(order.payments.get().status, PaymentStatus.CONFIRMED)
        self.assertEqual(item.status, ItemStatus.SOLD)
        self.assertEqual(Wallet.objects.get(user=self.donor).balance, credit - 100)
        self.assertEqual(PointTransaction.objects.filter(order=order).count(), 1)
        self.assertEqual(APIClient().get(detail_url).status_code, 404)
