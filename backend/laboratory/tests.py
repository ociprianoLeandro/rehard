from django.contrib.admin.sites import AdminSite
from django.contrib.auth.models import Permission
from django.test import RequestFactory
from django.urls import reverse

from laboratory.admin import ItemAdmin
from laboratory.models import RepairUpdate

from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.utils import timezone

from core.factories import (
    make_admin,
    make_donation_in_triage,
    make_item,
    make_technician,
    make_user,
)

from .models import Item, ItemStatus, TechnicalReport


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
                "justification": "",
            },
        )
        self.item.refresh_from_db()
        self.assertEqual(self.item.status, ItemStatus.IN_STOCK)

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