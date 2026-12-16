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
    PASSWORD,
    make_admin,
    make_donation,
    make_donation_in_triage,
    make_item,
    make_listed_item,
    make_order,
    make_technician,
    make_user,
)
from donations.models import DonationPhoto, DonationStatus
from laboratory.models import ItemStatus, TechnicalReport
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


class ItemPublishTests(AdminApiTestCase):
    def in_stock_item(self, *, report=True):
        donation = make_donation_in_triage(self.ana, self.technician)
        if report:
            TechnicalReport.objects.create(donation=donation, technician=self.technician, description="Laudo.")
        item = make_item(donation, self.technician, level="B")
        item.change_status(ItemStatus.IN_STOCK, by=self.technician)
        return item

    def payload(self, item, **changes):
        return {
            "public_description": "Placa de vídeo GTX 1060 6 GB\nTestada em carga.",
            "public_report": "Funcionando; limpeza e pasta térmica nova.",
            "sale_price": str(item.suggested_price),
            "justification": "",
            **changes,
        }

    def test_lista_fila_para_publicar_e_detalhe(self):
        item = self.in_stock_item()
        data = self.client.get("/api/admin/items/", {"status": "IN_STOCK"}).json()
        self.assertEqual([row["id"] for row in data["results"]], [item.pk])
        self.assertEqual(data["status_counts"]["IN_STOCK"], 1)

        detail = self.client.get(f"/api/admin/items/{item.pk}/").json()
        self.assertEqual(detail["technical_report"]["description"], "Laudo.")
        self.assertEqual(detail["status_history"][-1]["status"], "IN_STOCK")

    def test_publica_com_preco_sugerido(self):
        item = self.in_stock_item()
        response = self.client.post(f"/api/admin/items/{item.pk}/publish/", self.payload(item), format="json")

        self.assertEqual(response.status_code, 200, response.content)
        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.LISTED)
        self.assertEqual(item.sale_price, item.suggested_price)
        self.assertEqual(item.public_report, "Funcionando; limpeza e pasta térmica nova.")
        self.assertEqual(item.status_history.last().changed_by, self.admin)
        catalog = self.client.get(f"/api/catalog/items/{item.pk}/")
        self.assertEqual(catalog.status_code, 200)

    def test_preco_diferente_exige_justificativa(self):
        item = self.in_stock_item()
        other = str(item.suggested_price + Decimal("10.00"))

        refused = self.client.post(f"/api/admin/items/{item.pk}/publish/", self.payload(item, sale_price=other), format="json")
        self.assertEqual(refused.status_code, 400)
        self.assertIn("justificativa", str(refused.json()))
        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.IN_STOCK)
        self.assertEqual(item.public_description, "")  # nada gravado pela metade

        accepted = self.client.post(
            f"/api/admin/items/{item.pk}/publish/",
            self.payload(item, sale_price=other, justification="Modelo com boa procura."),
            format="json",
        )
        self.assertEqual(accepted.status_code, 200)
        self.assertEqual(item.status_history.last().note, "Modelo com boa procura.")

    def test_recusa_item_sem_laudo_ou_fora_do_estoque_e_preco_invalido(self):
        no_report = self.in_stock_item(report=False)
        response = self.client.post(f"/api/admin/items/{no_report.pk}/publish/", self.payload(no_report), format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("laudo", str(response.json()))

        listed = make_listed_item(self.joao, self.technician, self.admin)
        response = self.client.post(f"/api/admin/items/{listed.pk}/publish/", self.payload(listed), format="json")
        self.assertEqual(response.status_code, 400)

        item = self.in_stock_item()
        for price in ("0", "-5", "abc"):
            with self.subTest(price=price):
                response = self.client.post(f"/api/admin/items/{item.pk}/publish/", self.payload(item, sale_price=price), format="json")
                self.assertEqual(response.status_code, 400)

        self.assertEqual(self.client.post("/api/admin/items/999999/publish/", self.payload(item), format="json").status_code, 404)

    def test_tecnico_nao_publica(self):
        item = self.in_stock_item()
        client = APIClient()
        client.force_login(self.technician)
        response = client.post(f"/api/admin/items/{item.pk}/publish/", self.payload(item), format="json")
        self.assertEqual(response.status_code, 403)


class ListedItemManagementTests(AdminApiTestCase):
    """Editar anúncio e retirar do catálogo depois de publicado (RF21–22)."""

    def setUp(self):
        super().setUp()
        self.item = make_listed_item(self.ana, self.technician, self.admin)

    def edit(self, item=None, **changes):
        item = item or self.item
        payload = {
            "public_description": item.public_description,
            "public_report": item.public_report,
            "sale_price": str(item.sale_price),
            "justification": "",
            **changes,
        }
        return self.client.post(f"/api/admin/items/{item.pk}/listing/", payload, format="json")

    def unpublish(self, item=None, reason="Foto com defeito; vou refazer."):
        item = item or self.item
        return self.client.post(f"/api/admin/items/{item.pk}/unpublish/", {"reason": reason}, format="json")

    def test_edita_textos_sem_justificativa_e_registra_no_historico(self):
        response = self.edit(public_description="Monitor 24 pol.\nSem riscos.", public_report="Painel IPS revisado.")

        self.assertEqual(response.status_code, 200, response.content)
        self.item.refresh_from_db()
        self.assertEqual(self.item.status, ItemStatus.LISTED)
        self.assertEqual(self.item.public_description, "Monitor 24 pol.\nSem riscos.")
        self.assertEqual(self.item.public_report, "Painel IPS revisado.")
        entry = self.item.status_history.last()
        self.assertEqual((entry.from_status, entry.to_status), (ItemStatus.LISTED, ItemStatus.LISTED))
        self.assertEqual(entry.changed_by, self.admin)
        self.assertIn("descrição pública", entry.note)
        self.assertIn("resumo técnico público", entry.note)
        catalog = self.client.get(f"/api/catalog/items/{self.item.pk}/").json()
        self.assertIn("Monitor 24 pol.", str(catalog))

    def test_novo_preco_diferente_do_sugerido_exige_justificativa(self):
        refused = self.edit(sale_price="299.90")
        self.assertEqual(refused.status_code, 400)
        self.assertIn("justificativa", str(refused.json()))
        self.item.refresh_from_db()
        self.assertEqual(self.item.sale_price, Decimal("350.00"))

        accepted = self.edit(sale_price="299.90", justification="Promoção de fim de ano.")
        self.assertEqual(accepted.status_code, 200, accepted.content)
        self.item.refresh_from_db()
        self.assertEqual(self.item.sale_price, Decimal("299.90"))
        note = self.item.status_history.last().note
        self.assertIn("R$ 350,00", note)
        self.assertIn("R$ 299,90", note)
        self.assertIn("Promoção de fim de ano.", note)

    def test_voltar_ao_preco_sugerido_dispensa_justificativa(self):
        other = self.item.suggested_price + Decimal("20.00")
        self.assertEqual(self.edit(sale_price=str(other), justification="Teste.").status_code, 200)
        self.item.refresh_from_db()
        response = self.edit(sale_price=str(self.item.suggested_price))
        self.assertEqual(response.status_code, 200, response.content)

    def test_sem_alteracao_responde_400_sem_historico(self):
        history = self.item.status_history.count()
        response = self.edit()
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.item.status_history.count(), history)

    def test_campos_invalidos_e_item_fora_do_catalogo(self):
        for changes in ({"sale_price": "0"}, {"sale_price": "abc"}, {"public_description": "  "}, {"public_report": ""}):
            with self.subTest(changes=changes):
                self.assertEqual(self.edit(**changes).status_code, 400)

        reserved = make_listed_item(self.joao, self.technician, self.admin)
        reserved.change_status(ItemStatus.RESERVED, by=self.ana)
        response = self.edit(reserved, public_report="Outro texto.")
        self.assertEqual(response.status_code, 400)
        self.assertIn("reservado", str(response.json()).lower())
        self.assertEqual(self.unpublish(reserved).status_code, 400)

        self.assertEqual(self.client.post("/api/admin/items/999999/listing/", {}, format="json").status_code, 404)
        self.assertEqual(self.client.post("/api/admin/items/999999/unpublish/", {"reason": "x"}, format="json").status_code, 404)

    def test_retirada_nao_pula_triagem_nem_reparo(self):
        donation = make_donation_in_triage(self.joao, self.technician)
        identified = make_item(donation, self.technician, level="A")
        repair = make_item(donation, self.technician, level="C")
        repair.change_status(ItemStatus.IN_REPAIR, by=self.technician)
        for item in (identified, repair):
            with self.subTest(status=item.status):
                previous = item.status
                history = item.status_history.count()
                self.assertEqual(self.unpublish(item).status_code, 400)
                item.refresh_from_db()
                self.assertEqual(item.status, previous)
                self.assertEqual(item.status_history.count(), history)

    def test_publicacao_nao_libera_item_reservado(self):
        from orders.services import create_order

        order, _ = create_order(self.joao, self.item.pk)
        self.item.refresh_from_db()
        before = (self.item.sale_price, self.item.public_description, self.item.public_report)
        history = self.item.status_history.count()
        response = self.client.post(f"/api/admin/items/{self.item.pk}/publish/", {
            "public_description": "Texto indevido",
            "public_report": "Outro laudo",
            "sale_price": "1.00",
            "justification": "Tentativa de republicação",
        }, format="json")
        self.assertEqual(response.status_code, 400)
        self.item.refresh_from_db()
        order.refresh_from_db()
        self.assertEqual(self.item.status, ItemStatus.RESERVED)
        self.assertEqual(order.status, OrderStatus.AWAITING_PAYMENT)
        self.assertEqual((self.item.sale_price, self.item.public_description, self.item.public_report), before)
        self.assertEqual(self.item.status_history.count(), history)

    def test_retira_do_catalogo_com_motivo_e_pode_publicar_de_novo(self):
        self.assertEqual(self.unpublish(reason="  ").status_code, 400)

        response = self.unpublish()
        self.assertEqual(response.status_code, 200, response.content)
        self.item.refresh_from_db()
        self.assertEqual(self.item.status, ItemStatus.IN_STOCK)
        entry = self.item.status_history.last()
        self.assertEqual((entry.from_status, entry.to_status), (ItemStatus.LISTED, ItemStatus.IN_STOCK))
        self.assertEqual(entry.note, "Foto com defeito; vou refazer.")
        self.assertEqual(self.client.get(f"/api/catalog/items/{self.item.pk}/").status_code, 404)
        # Os textos aprovados ficam guardados para a nova publicação.
        self.assertEqual(response.json()["public_report"], "Laudo de teste.")

        again = self.client.post(f"/api/admin/items/{self.item.pk}/publish/", {
            "public_description": self.item.public_description,
            "public_report": self.item.public_report,
            "sale_price": str(self.item.suggested_price),
        }, format="json")
        self.assertEqual(again.status_code, 200, again.content)

    def test_perfil_conta_so_publicacoes_e_nao_edicoes(self):
        self.edit(public_report="Texto revisado.")
        self.assertEqual(self.client.get("/api/admin/profile/").json()["published_items"], 1)

    def test_tecnico_e_comprador_nao_editam_nem_retiram(self):
        for user in (self.technician, self.joao):
            client = APIClient()
            client.force_login(user)
            with self.subTest(role=user.role):
                self.assertEqual(client.post(f"/api/admin/items/{self.item.pk}/listing/", {}, format="json").status_code, 403)
                self.assertEqual(client.post(f"/api/admin/items/{self.item.pk}/unpublish/", {"reason": "x"}, format="json").status_code, 403)

    def test_modelo_recusa_retirada_por_quem_nao_e_admin(self):
        from django.core.exceptions import ValidationError as DjangoValidationError

        with self.assertRaises(DjangoValidationError) as raised:
            self.item.change_status(ItemStatus.IN_STOCK, by=self.technician, note="Motivo.")
        self.assertEqual(raised.exception.code, "admin_required")


class ProfileTests(AdminApiTestCase):
    def test_perfil_do_administrador(self):
        make_listed_item(self.ana, self.technician, self.admin)
        data = self.client.get("/api/admin/profile/").json()
        self.assertEqual(data["email"], "admin@example.com")
        self.assertEqual(data["role_label"], "Administrador")
        self.assertEqual(data["published_items"], 1)
        self.assertIsNotNone(data["last_published_at"])

    def test_muda_nome_sem_mudar_email_nem_funcao(self):
        response = self.client.patch("/api/auth/me/", {"name": "  Marina Lopes ", "email": "x@x.com", "role": "USER"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.admin.refresh_from_db()
        self.assertEqual(self.admin.name, "Marina Lopes")
        self.assertEqual(self.admin.email, "admin@example.com")
        self.assertEqual(self.admin.role, "ADMIN")
        self.assertEqual(self.client.patch("/api/auth/me/", {"name": "  "}, format="json").status_code, 400)

    def test_troca_senha_e_mantem_sessao(self):
        client = APIClient()
        self.assertTrue(client.login(email=self.ana.email, password=PASSWORD))
        new = "outra-S3nha-bem-forte!"

        wrong = client.post("/api/auth/password/", {"current_password": "errada", "new_password": new}, format="json")
        self.assertEqual(wrong.status_code, 400)
        weak = client.post("/api/auth/password/", {"current_password": PASSWORD, "new_password": "123"}, format="json")
        self.assertEqual(weak.status_code, 400)

        ok = client.post("/api/auth/password/", {"current_password": PASSWORD, "new_password": new}, format="json")
        self.assertEqual(ok.status_code, 204)
        self.assertEqual(client.get("/api/auth/me/").status_code, 200)  # sessão continua
        self.ana.refresh_from_db()
        self.assertTrue(self.ana.check_password(new))

    def test_troca_de_senha_exige_csrf(self):
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(self.ana)
        response = client.post("/api/auth/password/", {"current_password": PASSWORD, "new_password": "x"}, format="json")
        self.assertEqual(response.status_code, 403)
