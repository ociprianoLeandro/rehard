from decimal import Decimal
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.core.exceptions import ValidationError as DomainValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.urls import reverse
from PIL import Image
from rest_framework.test import APIClient

from catalog.models import Category
from core.factories import make_admin, make_donation, make_technician, make_user
from donations.models import Donation, DonationStatus
from wallet.models import PointTransaction, Wallet

from .models import (
    Item,
    ItemPhoto,
    ItemStatus,
    ItemStatusHistory,
    RecyclingRecord,
    TechnicalReport,
)


def photo(name="item.jpg"):
    data = BytesIO()
    Image.new("RGB", (20, 16), color="white").save(data, format="JPEG")
    return SimpleUploadedFile(name, data.getvalue(), content_type="image/jpeg")


class TriageApiTestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.technician = make_technician()
        cls.admin = make_admin()
        cls.donor = make_user("doador@example.com")
        cls.other = make_user("outro@example.com")

    def setUp(self):
        files = Path(self.enterContext(TemporaryDirectory()))
        self.enterContext(self.settings(
            MEDIA_ROOT=files / "public", DONATION_PHOTO_ROOT=files / "private"
        ))
        self.donation = make_donation(self.donor, declared_condition="Funcionando perfeitamente")
        self.client = APIClient()
        self.client.force_login(self.technician)

    # ---------- helpers ----------

    def url(self, name, *args):
        return reverse(f"triage:{name}", args=args or [self.donation.pk])

    def post(self, name, data=None, *args, **kwargs):
        return self.client.post(self.url(name, *args), data or {}, **kwargs)

    def start_triage(self):
        self.assertEqual(self.post("receive").status_code, 200)
        self.assertEqual(self.post("start").status_code, 200)

    def write_report(self, **fields):
        data = {"description": "Fonte queimada; demais peças testadas.", **fields}
        return self.client.put(self.url("report"), data, format="json")

    def add_item(self, slug="placa-de-video", level="A", **fields):
        data = {
            "category": Category.objects.get(slug=slug).pk,
            "description": f"Item {slug} nível {level}",
            "condition_level": level,
            "photos": [photo()],
            **fields,
        }
        return self.client.post(self.url("items"), data, format="multipart")

    def ready_for_completion(self, *items):
        self.start_triage()
        self.assertEqual(self.write_report().status_code, 201)
        for slug, level in items:
            response = self.add_item(slug, level)
            self.assertEqual(response.status_code, 201, response.data)

    def refresh(self):
        self.donation.refresh_from_db()
        return self.donation


class PermissionTests(TriageApiTestCase):
    def test_somente_tecnico_acessa_a_triagem(self):  # RN15, RNF06
        self.start_triage()
        requests = [
            ("get", reverse("triage:queue"), None),
            ("get", reverse("triage:categories"), None),
            ("get", self.url("detail"), None),
            ("post", self.url("receive"), {}),
            ("post", self.url("start"), {}),
            ("put", self.url("report"), {"description": "x"}),
            ("post", self.url("items"), {}),
            ("post", self.url("complete"), {}),
        ]
        for user in (None, self.donor, self.admin):
            client = APIClient()
            if user:
                client.force_login(user)
            for method, url, data in requests:
                with self.subTest(user=user and user.email, url=url, method=method):
                    response = getattr(client, method)(url, data, format="json")
                    self.assertEqual(response.status_code, 403)
        self.assertFalse(TechnicalReport.objects.exists())
        self.assertFalse(Item.objects.exists())

    def test_acoes_exigem_csrf(self):
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(self.technician)

        response = client.post(self.url("receive"))

        self.assertEqual(response.status_code, 403)
        self.assertEqual(self.refresh().status, DonationStatus.REGISTERED)


class QueueAndDetailTests(TriageApiTestCase):
    def test_fila_mostra_doacoes_em_aberto_por_ordem_de_chegada(self):
        received = make_donation(self.other)
        received.change_status(DonationStatus.RECEIVED, by=self.technician)
        cancelled = make_donation(self.other)
        cancelled.change_status(DonationStatus.CANCELLED, by=self.other)

        data = self.client.get(reverse("triage:queue")).json()

        self.assertEqual([d["id"] for d in data["results"]], [self.donation.pk, received.pk])
        first = data["results"][0]
        self.assertEqual(first["donor_name"], self.donor.name)
        self.assertEqual(first["items_count"], 0)

        filtered = self.client.get(reverse("triage:queue"), {"status": "CANCELLED"}).json()
        self.assertEqual([d["id"] for d in filtered["results"]], [cancelled.pk])
        invalid = self.client.get(reverse("triage:queue"), {"status": "PERDIDA"})
        self.assertEqual(invalid.status_code, 400)

    def test_detalhe_traz_dados_e_fotos_do_doador(self):
        stored = ItemPhoto._meta.get_field("image").storage
        name = stored.save("donations/2026/12/equipamento.jpg", photo())
        donor_photo = self.donation.photos.create(image=name)

        data = self.client.get(self.url("detail")).json()

        self.assertEqual(data["donor_name"], self.donor.name)
        self.assertEqual(data["declared_condition"], "Funcionando perfeitamente")
        self.assertEqual(data["reported_defect"], self.donation.reported_defect)
        self.assertIsNone(data["technical_report"])
        self.assertEqual(data["items"], [])
        photo_url = data["photos"][0]["url"]
        self.assertEqual(
            photo_url, reverse("triage:donation-photo", args=[self.donation.pk, donor_photo.pk])
        )
        self.assertEqual(self.client.get(photo_url).status_code, 200)
        outsider = APIClient()
        outsider.force_login(self.other)
        self.assertEqual(outsider.get(photo_url).status_code, 403)

    def test_categorias_informam_exigencia_de_apagamento(self):
        data = {c["name"]: c for c in self.client.get(reverse("triage:categories")).json()}

        self.assertTrue(data["SSD"]["requires_data_wipe"])
        self.assertFalse(data["Placa de vídeo"]["requires_data_wipe"])

    def test_doacao_inexistente(self):
        self.assertEqual(self.client.get(self.url("detail", 999999)).status_code, 404)


class ReceiveAndStartTests(TriageApiTestCase):
    def test_recebimento_e_inicio_da_triagem_registram_o_tecnico(self):  # RF09
        self.start_triage()

        donation = self.refresh()
        self.assertEqual(donation.status, DonationStatus.IN_TRIAGE)
        self.assertEqual(donation.received_by, self.technician)
        history = list(donation.status_history.values_list("to_status", "changed_by"))
        self.assertEqual(history[1:], [
            (DonationStatus.RECEIVED, self.technician.pk),
            (DonationStatus.IN_TRIAGE, self.technician.pk),
        ])

    def test_transicoes_invalidas_retornam_erro_sem_alterar(self):
        self.assertEqual(self.post("start").status_code, 400)  # sem recebimento
        self.post("receive")
        self.assertEqual(self.post("receive").status_code, 400)  # recebimento repetido
        self.assertEqual(self.refresh().status, DonationStatus.RECEIVED)
        self.assertEqual(self.donation.status_history.count(), 2)

    def test_doacao_cancelada_nao_e_recebida(self):  # RN03
        self.donation.change_status(DonationStatus.CANCELLED, by=self.donor)

        response = self.post("receive")

        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.refresh().status, DonationStatus.CANCELLED)


class ReportTests(TriageApiTestCase):
    def test_laudo_so_na_triagem(self):
        self.assertEqual(self.write_report().status_code, 400)
        self.assertFalse(TechnicalReport.objects.exists())

    def test_cria_e_atualiza_laudo_associado_a_doacao(self):  # RF10
        self.start_triage()

        created = self.write_report()
        updated = self.write_report(
            description="Laudo revisado.", recycled_parts_notes="Gabinete e cabos."
        )

        self.assertEqual(created.status_code, 201)
        self.assertEqual(updated.status_code, 200)
        report = TechnicalReport.objects.get(donation=self.donation)
        self.assertEqual(report.description, "Laudo revisado.")
        self.assertEqual(report.technician, self.technician)
        self.assertEqual(updated.json()["technical_report"]["recycled_parts_notes"], "Gabinete e cabos.")

    def test_laudo_exige_descricao(self):
        self.start_triage()
        self.assertEqual(self.write_report(description="").status_code, 400)


class ItemTests(TriageApiTestCase):
    def setUp(self):
        super().setUp()
        self.start_triage()

    def test_registra_item_com_fotos_nivel_e_preco_sugerido(self):  # RF11, RN06
        response = self.add_item("placa-de-video", "A")

        self.assertEqual(response.status_code, 201, response.data)
        item = Item.objects.get()
        self.assertEqual(item.donation, self.donation)
        self.assertEqual(item.status, ItemStatus.IDENTIFIED)
        self.assertEqual(item.condition_level, "A")
        self.assertEqual(item.suggested_price, Decimal("350.00"))
        self.assertEqual(item.registered_by, self.technician)
        self.assertEqual(item.photos.count(), 1)
        self.assertNotIn("sale_price", response.json()["items"][0])

    def test_nivel_e_obrigatorio_e_nao_vem_da_condicao_declarada(self):  # RN05
        response = self.add_item(condition_level="")

        self.assertEqual(response.status_code, 400)
        self.assertIn("condition_level", response.json())
        self.assertFalse(Item.objects.exists())

    def test_recusa_item_sem_foto_ou_com_foto_invalida(self):
        no_photo = self.add_item(photos=[])
        bad_photo = self.add_item(
            photos=[SimpleUploadedFile("x.jpg", b"nao e imagem", content_type="image/jpeg")]
        )

        self.assertEqual(no_photo.status_code, 400)
        self.assertEqual(bad_photo.status_code, 400)
        self.assertFalse(Item.objects.exists())

    def test_apagamento_so_em_categoria_que_exige(self):
        rejected = self.add_item("placa-de-video", "A", data_wipe_notes="Formatado")
        accepted = self.add_item("ssd", "A", data_wipe_notes="Secure erase")

        self.assertEqual(rejected.status_code, 400)
        self.assertEqual(accepted.status_code, 201)
        self.assertIsNotNone(Item.objects.get().data_wiped_at)

    def test_falha_ao_gravar_foto_desfaz_o_item(self):
        storage = ItemPhoto._meta.get_field("image").storage
        with patch.object(storage, "save", side_effect=OSError("disco cheio")):
            with self.assertLogs("laboratory.triage_views", level="ERROR"):
                response = self.add_item()

        self.assertEqual(response.status_code, 503)
        self.assertFalse(Item.objects.exists())

    def test_foto_do_item_para_tecnico_e_administrador(self):
        self.add_item()
        url = self.client.get(self.url("detail")).json()["items"][0]["photos"][0]["url"]

        self.assertEqual(self.client.get(url).status_code, 200)
        admin = APIClient()
        admin.force_login(self.admin)
        self.assertEqual(admin.get(url).status_code, 200)
        donor = APIClient()
        donor.force_login(self.donor)
        self.assertEqual(donor.get(url).status_code, 403)

    def test_corrige_item_e_recalcula_preco(self):
        self.add_item("placa-de-video", "A")
        item = Item.objects.get()

        response = self.client.patch(
            self.url("item", self.donation.pk, item.pk), {"condition_level": "C"}, format="json"
        )

        self.assertEqual(response.status_code, 200, response.data)
        item.refresh_from_db()
        self.assertEqual(item.condition_level, "C")
        self.assertEqual(item.suggested_price, Decimal("125.00"))

    def test_item_de_outra_doacao_nao_e_corrigido(self):
        other = make_donation(self.other)
        self.add_item()
        item = Item.objects.get()

        response = self.client.patch(
            self.url("item", other.pk, item.pk), {"condition_level": "B"}, format="json"
        )

        self.assertIn(response.status_code, (400, 404))
        item.refresh_from_db()
        self.assertEqual(item.condition_level, "A")

    def test_remove_item_registrado_por_engano_com_fotos(self):
        self.add_item("placa-de-video", "A")
        self.add_item("ssd", "B")
        item = Item.objects.get(category__slug="placa-de-video")
        name = item.photos.get().image.name
        storage = ItemPhoto._meta.get_field("image").storage
        self.assertTrue(storage.exists(name))

        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.delete(self.url("item", self.donation.pk, item.pk))

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual([i["category_name"] for i in response.json()["items"]], ["SSD"])
        self.assertFalse(Item.objects.filter(pk=item.pk).exists())
        self.assertFalse(ItemPhoto.objects.filter(item_id=item.pk).exists())
        self.assertFalse(ItemStatusHistory.objects.filter(item_id=item.pk).exists())
        self.assertFalse(storage.exists(name))
        self.assertEqual(self.refresh().status, DonationStatus.IN_TRIAGE)

    def test_nao_remove_item_de_outra_doacao(self):
        other = make_donation(self.other)
        self.add_item()
        item = Item.objects.get()

        response = self.client.delete(self.url("item", other.pk, item.pk))

        self.assertIn(response.status_code, (400, 404))
        self.assertTrue(Item.objects.filter(pk=item.pk).exists())

    def test_somente_tecnico_remove_item(self):  # RN15
        self.add_item()
        item = Item.objects.get()
        for user in (None, self.donor, self.admin):
            client = APIClient()
            if user:
                client.force_login(user)
            with self.subTest(user=user and user.email):
                response = client.delete(self.url("item", self.donation.pk, item.pk))
                self.assertEqual(response.status_code, 403)
        self.assertTrue(Item.objects.filter(pk=item.pk).exists())

    def test_nao_remove_item_depois_de_concluida_a_triagem(self):
        self.assertEqual(self.write_report().status_code, 201)
        self.add_item("placa-de-video", "A")
        self.assertEqual(self.post("complete").status_code, 200)
        item = Item.objects.get()

        response = self.client.delete(self.url("item", self.donation.pk, item.pk))

        self.assertEqual(response.status_code, 400)
        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.IN_STOCK)


class CompleteTriageTests(TriageApiTestCase):
    def test_varios_itens_seguem_o_nivel_e_creditam_pontos(self):  # UC02, critério de aceite
        self.ready_for_completion(
            ("placa-de-video", "A"), ("memoria-ram", "B"), ("processador", "C"), ("fonte", "D")
        )

        response = self.post("complete")

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.refresh().status, DonationStatus.COMPLETED)
        statuses = dict(Item.objects.values_list("condition_level", "status"))
        self.assertEqual(statuses, {
            "A": ItemStatus.IN_STOCK,
            "B": ItemStatus.IN_STOCK,
            "C": ItemStatus.IN_REPAIR,
            "D": ItemStatus.RECYCLED,
        })
        self.assertTrue(RecyclingRecord.objects.filter(item__condition_level="D").exists())
        # 350 + 40 + 62,50 + 0 = 452,50 → 453 pontos + 50 base (6.1, decisão 2)
        self.assertEqual(response.json()["credited_points"], 503)
        self.assertEqual(Wallet.objects.get(user=self.donor).balance, 503)
        self.assertIsNotNone(TechnicalReport.objects.get().completed_at)

    def test_sem_itens_aproveitaveis_vira_reciclada_com_pontos_base(self):  # RN07
        self.ready_for_completion(("fonte", "D"))

        response = self.post("complete")

        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.refresh().status, DonationStatus.RECYCLED)
        self.assertEqual(response.json()["credited_points"], 50)

    def test_sem_itens_exige_descrever_partes_recicladas(self):
        self.ready_for_completion()

        rejected = self.post("complete")
        self.write_report(recycled_parts_notes="Equipamento inteiro sem aproveitamento.")
        accepted = self.post("complete")

        self.assertEqual(rejected.status_code, 400)
        self.assertEqual(accepted.status_code, 200)
        self.assertEqual(self.refresh().status, DonationStatus.RECYCLED)
        self.assertTrue(
            RecyclingRecord.objects.filter(donation=self.donation, item__isnull=True).exists()
        )

    def test_sem_laudo_nao_conclui(self):  # resultado técnico coerente
        self.start_triage()
        self.add_item()

        response = self.post("complete")

        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.refresh().status, DonationStatus.IN_TRIAGE)
        self.assertEqual(Item.objects.get().status, ItemStatus.IDENTIFIED)
        self.assertFalse(PointTransaction.objects.exists())

    def test_armazenamento_nivel_d_exige_apagamento(self):  # RN13
        self.ready_for_completion(("hd", "D"))
        item = Item.objects.get()

        rejected = self.post("complete")
        self.client.patch(
            self.url("item", self.donation.pk, item.pk),
            {"data_wipe_notes": "Destruição física dos pratos."},
            format="json",
        )
        accepted = self.post("complete")

        self.assertEqual(rejected.status_code, 400)
        self.assertIn("RN13", str(rejected.json()))
        self.assertEqual(accepted.status_code, 200, accepted.data)
        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.RECYCLED)

    def test_conclusao_repetida_nao_credita_duas_vezes(self):
        self.ready_for_completion(("placa-de-video", "A"))

        first = self.post("complete")
        second = self.post("complete")

        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 400)
        self.assertEqual(PointTransaction.objects.count(), 1)

    def test_apos_concluir_nao_altera_laudo_nem_itens(self):
        self.ready_for_completion(("placa-de-video", "A"))
        self.post("complete")
        item = Item.objects.get()

        self.assertEqual(self.write_report(description="Outro").status_code, 400)
        self.assertEqual(self.add_item().status_code, 400)
        response = self.client.patch(
            self.url("item", self.donation.pk, item.pk), {"condition_level": "B"}, format="json"
        )
        self.assertEqual(response.status_code, 400)

    def test_falha_no_credito_desfaz_toda_a_conclusao(self):
        self.ready_for_completion(("placa-de-video", "A"), ("fonte", "D"))

        with patch(
            "laboratory.triage_views.complete_triage",
            side_effect=DomainValidationError("Falha simulada."),
        ):
            response = self.post("complete")

        self.assertEqual(response.status_code, 400)
        self.assertEqual(Donation.objects.get(pk=self.donation.pk).status, DonationStatus.IN_TRIAGE)
        self.assertEqual(
            set(Item.objects.values_list("status", flat=True)), {ItemStatus.IDENTIFIED}
        )
        self.assertFalse(RecyclingRecord.objects.exists())
