from datetime import timedelta
from decimal import Decimal

from django.contrib.admin.sites import AdminSite
from django.contrib.auth.models import Permission
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import RequestFactory, TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from core.factories import (
    make_admin,
    make_donation,
    make_donation_in_triage,
    make_item,
    make_technician,
    make_user,
)
from laboratory.admin import ItemAdmin

from .models import Item, ItemStatus, RecyclingRecord, RepairUpdate, TechnicalReport

class DonationItemsTests(TestCase):
    def setUp(self):
        self.technician = make_technician()
        self.donation = make_donation_in_triage(make_user("doador@example.com"), self.technician)

    def test_uma_doacao_produz_varios_itens_com_historico(self):  # critério de aceite
        items = [
            make_item(self.donation, self.technician, "A", "placa-de-video"),
            make_item(self.donation, self.technician, "B", "memoria-ram"),
            make_item(self.donation, self.technician, "C", "processador"),
            make_item(self.donation, self.technician, "D", "fonte"),
        ]

        self.assertEqual(self.donation.items.count(), 4)
        for item in items:
            with self.subTest(level=item.condition_level):
                self.assertEqual(item.status, ItemStatus.IDENTIFIED)
                self.assertEqual(item.status_history.count(), 1)

    def test_laudo_unico_por_doacao(self):  # RF10
        TechnicalReport.objects.create(donation=self.donation, technician=self.technician, description="Laudo 1")

        with self.assertRaises(IntegrityError), transaction.atomic():
            TechnicalReport.objects.create(donation=self.donation, technician=self.technician, description="Laudo 2")


class ItemLifecycleTests(TestCase):
    def setUp(self):
        self.technician = make_technician()
        self.admin = make_admin()
        self.donation = make_donation_in_triage(make_user("doador@example.com"), self.technician)
        TechnicalReport.objects.create(
            donation=self.donation,
            technician=self.technician,
            description="Laudo de teste.",
        )

    def test_destino_apos_triagem_segue_o_nivel(self):  # 6.3.2, RN14
        cases = {
            "A": (ItemStatus.IN_STOCK, ItemStatus.IN_REPAIR),
            "B": (ItemStatus.IN_STOCK, ItemStatus.RECYCLED),
            "C": (ItemStatus.IN_REPAIR, ItemStatus.IN_STOCK),
            "D": (ItemStatus.RECYCLED, ItemStatus.IN_STOCK),
        }
        for level, (allowed, forbidden) in cases.items():
            with self.subTest(level=level):
                item = make_item(self.donation, self.technician, level, "placa-mae")
                with self.assertRaises(ValidationError):
                    item.change_status(forbidden, by=self.technician)
                item.change_status(allowed, by=self.technician)
                self.assertEqual(item.status, allowed)

    def test_nivel_c_vai_ao_estoque_apos_reparo(self):  # RN12
        item = make_item(self.donation, self.technician, "C", "placa-mae")

        item.change_status(ItemStatus.IN_REPAIR, by=self.technician)
        item.change_status(ItemStatus.IN_STOCK, by=self.technician, note="Reparo concluído.")

        self.assertEqual(item.status, ItemStatus.IN_STOCK)

    def test_publicacao_exige_preco_de_venda(self):
        item = make_item(self.donation, self.technician, "A", "placa-de-video")
        item.change_status(ItemStatus.IN_STOCK, by=self.technician)

        with self.assertRaises(ValidationError):
            item.change_status(ItemStatus.LISTED, by=self.admin)

        item.change_status(
            ItemStatus.LISTED,
            by=self.admin,
            note="Preço ajustado: placa com cooler novo.",
            sale_price=Decimal("380.00"),
        )
        self.assertEqual(item.status, ItemStatus.LISTED)
        self.assertEqual(item.sale_price, Decimal("380.00"))
        self.assertEqual(item.status_history.last().note, "Preço ajustado: placa com cooler novo.")

    def test_publicacao_exige_laudo_tecnico(self):  # RN12
        outra_doacao = make_donation_in_triage(make_user("outro@example.com"), self.technician)
        item = make_item(outra_doacao, self.technician, "A", "placa-de-video")
        item.change_status(ItemStatus.IN_STOCK, by=self.technician)

        with self.assertRaises(ValidationError):
            item.change_status(ItemStatus.LISTED, by=self.admin, sale_price=item.suggested_price)

        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.IN_STOCK)

    def test_publicacao_exige_perfil_admin_no_dominio(self):
        item = make_item(self.donation, self.technician, "A", "placa-de-video")
        item.change_status(ItemStatus.IN_STOCK, by=self.technician)
        with self.assertRaises(ValidationError):
            item.change_status(
                ItemStatus.LISTED,
                by=self.technician,
                sale_price=item.suggested_price,
            )
        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.IN_STOCK)

    def test_preco_diferente_do_sugerido_exige_justificativa(self):  # UC03
        item = make_item(self.donation, self.technician, "A", "placa-de-video")
        item.change_status(ItemStatus.IN_STOCK, by=self.technician)
        preco = item.suggested_price + Decimal("10.00")

        with self.assertRaises(ValidationError):
            item.change_status(ItemStatus.LISTED, by=self.admin, sale_price=preco)
        with self.assertRaises(ValidationError):
            item.change_status(ItemStatus.LISTED, by=self.admin, sale_price=preco, note="   ")

        item.change_status(ItemStatus.LISTED, by=self.admin, sale_price=preco, note="Cooler novo.")
        self.assertEqual(item.status, ItemStatus.LISTED)
        self.assertEqual(item.status_history.last().note, "Cooler novo.")

    def test_preco_igual_ao_sugerido_dispensa_justificativa(self):
        item = make_item(self.donation, self.technician, "A", "placa-de-video")
        item.change_status(ItemStatus.IN_STOCK, by=self.technician)

        item.change_status(ItemStatus.LISTED, by=self.admin, sale_price=item.suggested_price)

        self.assertEqual(item.status, ItemStatus.LISTED)

    def test_reserva_expirada_nao_pede_justificativa_de_preco(self):  # RN18
        item = make_item(self.donation, self.technician, "A", "placa-de-video")
        item.change_status(ItemStatus.IN_STOCK, by=self.technician)
        item.change_status(
            ItemStatus.LISTED,
            by=self.admin,
            sale_price=item.suggested_price + Decimal("10.00"),
            note="Ajuste de preço.",
        )

        item.change_status(ItemStatus.RESERVED, by=None)
        item.change_status(ItemStatus.LISTED, by=None)

        self.assertEqual(item.status, ItemStatus.LISTED)


    def test_armazenamento_exige_apagamento_antes_de_publicar(self):  # RN13
        item = make_item(self.donation, self.technician, "A", "ssd")
        item.change_status(ItemStatus.IN_STOCK, by=self.technician)

        with self.assertRaises(ValidationError):
            item.change_status(ItemStatus.LISTED, by=self.admin, sale_price=Decimal("90.00"))

        item.change_status(
            ItemStatus.LISTED,
            by=self.admin,
            sale_price=Decimal("90.00"),
            note="Preço de teste.",
            data_wiped_at=timezone.now(),
            data_wipe_notes="Secure erase.",
        )
        self.assertEqual(item.status, ItemStatus.LISTED)

    def test_armazenamento_exige_apagamento_antes_de_reciclar(self):  # RN13
        item = make_item(self.donation, self.technician, "D", "hd")

        with self.assertRaises(ValidationError):
            item.change_status(ItemStatus.RECYCLED, by=self.technician)

    def test_reserva_expirada_volta_ao_catalogo_e_depois_e_vendida(self):  # RN18
        item = make_item(self.donation, self.technician, "A", "placa-de-video")
        item.change_status(ItemStatus.IN_STOCK, by=self.technician)
        item.change_status(
            ItemStatus.LISTED,
            by=self.admin,
            sale_price=Decimal("350.00"),
            note="Preço de teste.",
        )

        item.change_status(ItemStatus.RESERVED, by=None)
        item.change_status(ItemStatus.LISTED, by=None, note="Reserva expirada.")
        item.change_status(ItemStatus.RESERVED, by=None)
        item.change_status(ItemStatus.SOLD, by=None)

        self.assertEqual(item.status, ItemStatus.SOLD)
        self.assertEqual(item.status_history.count(), 7)
        with self.assertRaises(ValidationError):
            item.change_status(ItemStatus.LISTED, by=self.admin)


class ItemConstraintTests(TestCase):
    def setUp(self):
        technician = make_technician()
        donation = make_donation_in_triage(make_user("doador@example.com"), technician)
        self.item_a = make_item(donation, technician, "A")
        self.item_d = make_item(donation, technician, "D", "fonte")

    def test_nivel_d_nao_pode_ir_ao_estoque_no_banco(self):  # RN14
        with self.assertRaises(IntegrityError), transaction.atomic():
            Item.objects.filter(pk=self.item_d.pk).update(status=ItemStatus.IN_STOCK)

    def test_item_publicado_exige_preco_no_banco(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Item.objects.filter(pk=self.item_a.pk).update(status=ItemStatus.LISTED)

    def test_valores_monetarios_sao_decimal(self):
        self.item_a.refresh_from_db()

        self.assertIsInstance(self.item_a.suggested_price, Decimal)

class ItemAdminPublishTests(TestCase):
    def setUp(self):
        self.technician = make_technician("tec-admin-test@example.com")
        self.admin = make_admin("admin-pub@example.com")
        self.admin.is_staff = True
        self.admin.is_superuser = True
        self.admin.save(update_fields=["is_staff", "is_superuser"])

        self.donation = make_donation_in_triage(
            make_user("doador-pub@example.com"), self.technician
        )
        self.report = TechnicalReport.objects.create(
            donation=self.donation,
            technician=self.technician,
            description="Equipamento testado e aprovado.",
        )
        self.item = make_item(self.donation, self.technician, "A", "placa-de-video")
        self.item.change_status(ItemStatus.IN_STOCK, by=self.technician)
        self.changelist_url = reverse("admin:laboratory_item_changelist")

    def test_admin_publica_item_elegivel_com_preco_sugerido(self):
        self.client.force_login(self.admin)

        response = self.client.post(
            self.changelist_url,
            {"action": "publish_item", "_selected_action": [str(self.item.pk)]},
        )
        self.assertEqual(response.status_code, 200)

        response = self.client.post(
            self.changelist_url,
            {
                "action": "publish_item",
                "_selected_action": [str(self.item.pk)],
                "apply": "1",
                "sale_price": str(self.item.suggested_price),
                "public_description": "Item revisado para publicação.",
                "public_report": "Teste técnico revisado.",
                "justification": "",
            },
        )
        self.assertEqual(response.status_code, 302)
        self.item.refresh_from_db()
        self.assertEqual(self.item.status, ItemStatus.LISTED)
        self.assertEqual(self.item.sale_price, self.item.suggested_price)

    def test_admin_publica_com_preco_divergente_exige_e_registra_justificativa(self):
        self.client.force_login(self.admin)
        novo_preco = self.item.suggested_price + Decimal("25.00")

        response = self.client.post(
            self.changelist_url,
            {
                "action": "publish_item",
                "_selected_action": [str(self.item.pk)],
                "apply": "1",
                "sale_price": str(novo_preco),
                "public_description": "Item revisado para publicação.",
                "public_report": "Teste técnico revisado.",
                "justification": "",
            },
        )
        self.assertEqual(response.status_code, 200)
        self.item.refresh_from_db()
        self.assertEqual(self.item.status, ItemStatus.IN_STOCK)

        response = self.client.post(
            self.changelist_url,
            {
                "action": "publish_item",
                "_selected_action": [str(self.item.pk)],
                "apply": "1",
                "sale_price": str(novo_preco),
                "public_description": "Item revisado para publicação.",
                "public_report": "Teste técnico revisado.",
                "justification": "Cooler substituído.",
            },
        )
        self.assertEqual(response.status_code, 302)
        self.item.refresh_from_db()
        self.assertEqual(self.item.status, ItemStatus.LISTED)
        self.assertEqual(self.item.sale_price, novo_preco)
        history = self.item.status_history.last()
        self.assertEqual(history.note, "Cooler substituído.")
        self.assertEqual(history.changed_by, self.admin)

    def test_admin_nao_publica_itens_inelegiveis(self):
        self.client.force_login(self.admin)

        doacao_sem_laudo = make_donation_in_triage(
            make_user("sem-laudo@example.com"), self.technician
        )
        item_sem_laudo = make_item(
            doacao_sem_laudo, self.technician, "A", "placa-de-video"
        )
        item_sem_laudo.change_status(ItemStatus.IN_STOCK, by=self.technician)

        item_c = make_item(self.donation, self.technician, "C", "placa-de-video")
        item_c.change_status(ItemStatus.IN_REPAIR, by=self.technician)

        item_hd = make_item(self.donation, self.technician, "A", "hd")
        item_hd.change_status(ItemStatus.IN_STOCK, by=self.technician)

        for target, expected_status in (
            (item_sem_laudo, ItemStatus.IN_STOCK),
            (item_c, ItemStatus.IN_REPAIR),
            (item_hd, ItemStatus.IN_STOCK),
        ):
            with self.subTest(item=target.pk):
                self.client.post(
                    self.changelist_url,
                    {
                        "action": "publish_item",
                        "_selected_action": [str(target.pk)],
                        "apply": "1",
                        "sale_price": str(target.suggested_price),
                "public_description": "Item revisado para publicação.",
                "public_report": "Teste técnico revisado.",
                        "justification": "",
                    },
                )
                target.refresh_from_db()
                self.assertEqual(target.status, expected_status)

    def test_tecnico_nao_acessa_nem_executa_acao_de_publicacao(self):
        self.technician.is_staff = True
        self.technician.save(update_fields=["is_staff"])
        perms = Permission.objects.filter(
            content_type__app_label="laboratory",
            codename__in=["view_item", "change_item"],
        )
        self.technician.user_permissions.set(perms)

        request = RequestFactory().get(self.changelist_url)
        request.user = self.technician
        item_admin = ItemAdmin(Item, AdminSite())
        self.assertNotIn("publish_item", item_admin.get_actions(request))

        self.client.force_login(self.technician)
        self.client.post(
            self.changelist_url,
            {
                "action": "publish_item",
                "_selected_action": [str(self.item.pk)],
                "apply": "1",
                "sale_price": str(self.item.suggested_price),
                "public_description": "Item revisado para publicação.",
                "public_report": "Teste técnico revisado.",
                "justification": "",
            },
        )
        self.item.refresh_from_db()
        self.assertEqual(self.item.status, ItemStatus.IN_STOCK)

    def test_campos_tecnicos_nao_podem_ser_editados_diretamente_no_admin(self):
        item_admin = ItemAdmin(Item, AdminSite())
        for field in ("suggested_price", "data_wiped_at", "data_wipe_notes", "sale_price", "status"):
            self.assertIn(field, item_admin.readonly_fields)

    def test_exibicao_de_laudo_e_reparo_no_admin(self):
        item_admin = ItemAdmin(Item, AdminSite())
        self.assertTrue(item_admin.report_summary(self.item).startswith("Registrado:"))
        self.assertEqual(item_admin.repair_status(self.item), "Sem reparo")

        self.report.completed_at = timezone.now()
        self.report.save(update_fields=["completed_at"])
        self.report.completed_at = timezone.now()
        self.report.save(update_fields=["completed_at"])
        self.item.donation.refresh_from_db()
        self.assertTrue(item_admin.report_summary(self.item).startswith("Concluído:"))
        self.assertTrue(item_admin.report_summary(self.item).startswith("Concluído:"))

        item_c = make_item(self.donation, self.technician, "C", "placa-de-video")
        item_c.change_status(ItemStatus.IN_REPAIR, by=self.technician)
        RepairUpdate.objects.create(
            item=item_c, technician=self.technician, note="Trocando capacitor"
        )
        self.assertEqual(
            item_admin.repair_status(item_c), "Em reparo (Trocando capacitor)"
        )

        item_c.change_status(ItemStatus.IN_STOCK, by=self.technician)
        self.assertEqual(
            item_admin.repair_status(item_c), "Concluído (Trocando capacitor)"
        )


class RepairAndRecyclingApiTests(TestCase):
    """API de reparo, reciclagem e apagamento seguro (RF12, RF13, RN12–RN14)."""

    def setUp(self):
        self.technician = make_technician()
        self.admin = make_admin()
        self.donor = make_user("doador@example.com")
        self.donation = make_donation_in_triage(self.donor, self.technician)
        self.client = APIClient()
        self.client.force_authenticate(self.technician)

    def _url(self, name, pk):
        return reverse(f"laboratory:{name}", args=[pk])

    def _item_in_repair(self, category_slug="processador"):
        item = make_item(self.donation, self.technician, "C", category_slug)
        item.change_status(ItemStatus.IN_REPAIR, by=self.technician)
        return item

    def test_apenas_tecnico_acessa_reparo_e_reciclagem(self):  # critério de aceite
        item = self._item_in_repair()
        endpoints = [
            ("get", "item-list", None),
            ("get", "item-detail", item.pk),
            ("post", "repair-update", item.pk),
            ("post", "complete-repair", item.pk),
            ("post", "unviable-repair", item.pk),
            ("post", "recycle-item", item.pk),
            ("post", "data-wipe", item.pk),
            ("post", "donation-recycling", self.donation.pk),
        ]
        for user in (None, self.donor, self.admin):
            client = APIClient()
            if user:
                client.force_authenticate(user)
            for method, name, pk in endpoints:
                with self.subTest(user=user, endpoint=name):
                    url = reverse(f"laboratory:{name}", args=[pk] if pk else [])
                    response = getattr(client, method)(url, {"note": "x"}, format="json")
                    self.assertIn(response.status_code, (401, 403))
        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.IN_REPAIR)

    def test_andamento_do_reparo_aparece_no_detalhe(self):  # RF12
        item = self._item_in_repair()

        response = self.client.post(
            self._url("repair-update", item.pk), {"note": "Trocando capacitores."}, format="json"
        )

        self.assertEqual(response.status_code, 201)
        detail = self.client.get(self._url("item-detail", item.pk)).json()
        self.assertEqual([u["note"] for u in detail["repair_updates"]], ["Trocando capacitores."])

    def test_andamento_exige_item_em_reparo(self):
        item = make_item(self.donation, self.technician, "A")

        response = self.client.post(
            self._url("repair-update", item.pk), {"note": "x"}, format="json"
        )

        self.assertEqual(response.status_code, 400)

    def test_reparo_concluido_envia_item_c_ao_estoque(self):  # RN12
        item = self._item_in_repair()

        response = self.client.post(
            self._url("complete-repair", item.pk), {"note": "Funcionando."}, format="json"
        )

        self.assertEqual(response.status_code, 200)
        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.IN_STOCK)
        self.assertEqual(item.repair_updates.count(), 1)

    def test_reparo_inviavel_recicla_com_registro_rastreavel(self):  # RN12, RF13
        item = self._item_in_repair()

        response = self.client.post(
            self._url("unviable-repair", item.pk), {"note": "Núcleo danificado."}, format="json"
        )

        self.assertEqual(response.status_code, 200)
        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.RECYCLED)
        record = item.recycling_record
        self.assertEqual(record.technician, self.technician)
        self.assertEqual(record.donation, self.donation)
        self.assertIn("Núcleo danificado.", record.description)

    def test_item_c_inviavel_nao_volta_ao_catalogo(self):  # RN12
        item = self._item_in_repair()
        self.client.post(self._url("unviable-repair", item.pk), {"note": "Sem reparo."}, format="json")
        item.refresh_from_db()

        with self.assertRaises(ValidationError):
            item.change_status(ItemStatus.IN_STOCK, by=self.technician)
        with self.assertRaises(ValidationError):
            item.change_status(ItemStatus.LISTED, by=self.admin, sale_price=Decimal("50.00"))

    def test_item_d_vai_a_reciclagem_com_observacao_e_data(self):  # RN14, RF13
        item = make_item(self.donation, self.technician, "D", "fonte")
        sent_at = timezone.now() - timedelta(days=1)

        response = self.client.post(
            self._url("recycle-item", item.pk),
            {"description": "Fonte queimada.", "recycled_at": sent_at.isoformat()},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.RECYCLED)
        self.assertEqual(item.recycling_record.recycled_at, sent_at)

    def test_item_d_nao_pode_ser_concluido_como_reparo(self):  # RN14
        item = make_item(self.donation, self.technician, "D", "fonte")

        response = self.client.post(
            self._url("complete-repair", item.pk), {"note": "x"}, format="json"
        )

        self.assertEqual(response.status_code, 400)
        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.IDENTIFIED)

    def test_item_a_nao_pode_ser_reciclado_na_triagem(self):  # RN14
        item = make_item(self.donation, self.technician, "A")

        response = self.client.post(
            self._url("recycle-item", item.pk), {"description": "x"}, format="json"
        )

        self.assertEqual(response.status_code, 400)
        self.assertFalse(RecyclingRecord.objects.exists())

    def test_data_de_reciclagem_no_futuro_e_rejeitada(self):
        item = make_item(self.donation, self.technician, "D", "fonte")
        future = timezone.now() + timedelta(days=2)

        response = self.client.post(
            self._url("recycle-item", item.pk),
            {"description": "x", "recycled_at": future.isoformat()},
            format="json",
        )

        self.assertEqual(response.status_code, 400)

    def test_armazenamento_exige_apagamento_antes_de_reciclar(self):  # RN13
        item = make_item(self.donation, self.technician, "D", "hd")

        blocked = self.client.post(
            self._url("recycle-item", item.pk), {"description": "Disco com defeito."}, format="json"
        )
        wipe = self.client.post(
            self._url("data-wipe", item.pk), {"notes": "Sobrescrita em 3 passagens."}, format="json"
        )
        allowed = self.client.post(
            self._url("recycle-item", item.pk), {"description": "Disco com defeito."}, format="json"
        )

        self.assertEqual(blocked.status_code, 400)
        self.assertEqual(RecyclingRecord.objects.filter(item=item).count(), 1)
        self.assertEqual(wipe.status_code, 200)
        self.assertEqual(allowed.status_code, 200)

    def test_reparo_inviavel_de_armazenamento_exige_apagamento(self):  # RN13
        item = self._item_in_repair("ssd")

        response = self.client.post(
            self._url("unviable-repair", item.pk), {"note": "Controladora morta."}, format="json"
        )

        self.assertEqual(response.status_code, 400)
        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.IN_REPAIR)
        self.assertEqual(item.repair_updates.count(), 0)

    def test_apagamento_registra_evidencia_e_autor(self):  # RN13
        item = make_item(self.donation, self.technician, "A", "ssd")

        response = self.client.post(
            self._url("data-wipe", item.pk), {"notes": "Secure erase."}, format="json"
        )

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertIsNotNone(body["data_wiped_at"])
        self.assertEqual(body["data_wipe_notes"], "Secure erase.")
        last = item.status_history.last()
        self.assertEqual(last.changed_by, self.technician)
        self.assertIn("Secure erase.", last.note)

    def test_apagamento_so_para_categoria_que_exige_e_uma_vez(self):
        gpu = make_item(self.donation, self.technician, "A", "placa-de-video")
        ssd = make_item(self.donation, self.technician, "A", "ssd")

        not_required = self.client.post(self._url("data-wipe", gpu.pk), {"notes": "x"}, format="json")
        first = self.client.post(self._url("data-wipe", ssd.pk), {"notes": "x"}, format="json")
        again = self.client.post(self._url("data-wipe", ssd.pk), {"notes": "y"}, format="json")

        self.assertEqual(not_required.status_code, 400)
        self.assertEqual(first.status_code, 200)
        self.assertEqual(again.status_code, 400)

    def test_reciclagem_de_equipamento_sem_item(self):  # UC02, passo 6
        response = self.client.post(
            self._url("donation-recycling", self.donation.pk),
            {"description": "Gabinete e cabos sem aproveitamento."},
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        record = RecyclingRecord.objects.get()
        self.assertIsNone(record.item)
        self.assertEqual(record.donation, self.donation)

    def test_reciclagem_de_doacao_fora_de_triagem_e_rejeitada(self):
        other = make_donation(self.donor)

        response = self.client.post(
            self._url("donation-recycling", other.pk), {"description": "x"}, format="json"
        )

        self.assertEqual(response.status_code, 400)

    def test_filtro_de_status_invalido_retorna_400(self):
        response = self.client.get(
            reverse("laboratory:item-list"), {"status": "INVALIDO"}
        )
        self.assertEqual(response.status_code, 400)

    def test_lista_filtra_por_status(self):
        in_repair = self._item_in_repair()
        make_item(self.donation, self.technician, "A")

        response = self.client.get(reverse("laboratory:item-list"), {"status": "IN_REPAIR"})

        self.assertEqual([i["id"] for i in response.json()], [in_repair.pk])
        self.assertNotIn("sale_price", response.json()[0])
