from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from PIL import Image
from rest_framework.test import APIClient

from catalog.models import Category
from core.factories import category, make_donation, make_technician, make_user
from wallet.models import Wallet

from .models import Donation, DonationPhoto, DonationStatus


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


class DonationRegistrationApiTests(TestCase):
    registration_url = "/api/donations/registration/"
    create_url = "/api/donations/"

    @classmethod
    def setUpTestData(cls):
        cls.donor = make_user("doador@example.com")
        cls.other_donor = make_user("outro@example.com")
        cls.notebook = category("notebook")

    def setUp(self):
        files = Path(self.enterContext(TemporaryDirectory()))
        self.upload_root = files / "private"
        self.enterContext(self.settings(
            MEDIA_ROOT=files / "public", DONATION_PHOTO_ROOT=self.upload_root
        ))
        self.client = APIClient(enforce_csrf_checks=True)
        self.client.force_login(self.donor)
        response = self.client.get(self.registration_url)
        self.assertEqual(response.status_code, 200)
        self.registration = response.json()
        self.client.get(reverse("accounts:csrf"))
        self.csrf = {"HTTP_X_CSRFTOKEN": self.client.cookies[settings.CSRF_COOKIE_NAME].value}

    def photo(self, name="equipamento.jpg", image_format="JPEG", content_type="image/jpeg"):
        image_bytes = BytesIO()
        Image.new("RGB", (24, 18), color="white").save(image_bytes, format=image_format)
        return SimpleUploadedFile(name, image_bytes.getvalue(), content_type=content_type)

    def payload(self, **overrides):
        return {
            "category": self.notebook.pk,
            "description": "Notebook com carregador",
            "reported_defect": "Não liga.",
            "terms_accepted": "true",
            "terms_version": self.registration["terms"]["version"],
            "photos": [self.photo()],
            **overrides,
        }

    def submit(self, **overrides):
        return self.client.post(
            self.create_url, self.payload(**overrides), format="multipart", **self.csrf
        )

    def assert_no_registration(self):
        self.assertFalse(Donation.objects.exists())
        self.assertFalse(DonationPhoto.objects.exists())
        self.assertFalse(any(path.is_file() for path in self.upload_root.rglob("*")))

    def test_cadastro_e_dados_do_formulario_exigem_sessao(self):
        anonymous = APIClient()

        self.assertEqual(anonymous.get(self.registration_url).status_code, 403)
        response = anonymous.post(self.create_url, self.payload(), format="multipart")
        self.assertEqual(response.status_code, 403)
        self.assert_no_registration()

    def test_cadastro_exige_token_csrf(self):
        response = self.client.post(self.create_url, self.payload(), format="multipart")

        self.assertEqual(response.status_code, 403)
        self.assert_no_registration()

    def test_formulario_informa_estimativa_termo_e_entrega_antes_do_envio(self):
        disabled = Category.objects.create(name="Desativada", slug="desativada", is_active=False)

        response = self.client.get(self.registration_url)

        self.assertEqual(response.status_code, 200)
        data = response.json()
        estimates = {item["id"]: item["estimated_points"] for item in data["categories"]}
        self.assertEqual(estimates[self.notebook.pk], 450)
        self.assertNotIn(disabled.pk, estimates)
        self.assertIn("João Pessoa", data["delivery_instructions"])
        self.assertTrue(data["terms"]["version"])
        terms_text = data["terms"]["text"].lower()
        self.assertIn("propriedade é transferida", terms_text)
        self.assertIn("recebimento físico", terms_text)
        self.assert_no_registration()

    def test_formulario_usa_instrucoes_locais_configuradas(self):
        instructions = "Entregue presencialmente em João Pessoa no horário agendado."

        with self.settings(DONATION_DELIVERY_INSTRUCTIONS=instructions):
            response = self.client.get(self.registration_url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["delivery_instructions"], instructions)

    def test_categoria_sem_referencia_nao_exibe_estimativa_nem_permite_cadastro(self):
        new_category = Category.objects.create(name="Sem referência", slug="sem-referencia")

        registration = self.client.get(self.registration_url)
        response = self.submit(category=new_category.pk)

        estimates = {item["id"]: item["estimated_points"] for item in registration.json()["categories"]}
        self.assertIsNone(estimates[new_category.pk])
        self.assertEqual(response.status_code, 400)
        self.assertIn("category", response.data)
        self.assert_no_registration()

    def test_cadastro_vincula_sessao_fotos_termo_e_status_sem_creditar_pontos(self):
        wallet = Wallet.for_user(self.donor)
        before_submission = timezone.now()

        response = self.submit(
            photos=[self.photo(), self.photo("verso.png", "PNG", "image/png")],
            declared_condition="Carcaça em bom estado.",
            donor=self.other_donor.pk,
            status=DonationStatus.RECEIVED,
            estimated_points=9999,
            terms_accepted_at="2000-01-01T00:00:00Z",
        )

        self.assertEqual(response.status_code, 201, response.data)
        data = response.json()
        donation = Donation.objects.get(pk=data["id"])
        self.assertEqual(donation.donor, self.donor)
        self.assertEqual(donation.category, self.notebook)
        self.assertEqual(donation.description, "Notebook com carregador")
        self.assertEqual(donation.reported_defect, "Não liga.")
        self.assertEqual(donation.declared_condition, "Carcaça em bom estado.")
        self.assertEqual(donation.status, DonationStatus.REGISTERED)
        self.assertEqual(data["status"], DonationStatus.REGISTERED)
        self.assertEqual(data["status_label"], "Cadastrada")
        self.assertEqual(donation.status_history.get().changed_by, self.donor)
        self.assertEqual(donation.status_history.get().to_status, DonationStatus.REGISTERED)
        self.assertIsNone(donation.received_at)
        self.assertIsNone(donation.received_by)
        self.assertEqual(donation.terms_version, self.registration["terms"]["version"])
        self.assertEqual(data["terms_version"], donation.terms_version)
        self.assertEqual(parse_datetime(data["terms_accepted_at"]), donation.terms_accepted_at)
        self.assertGreaterEqual(donation.terms_accepted_at, before_submission)
        self.assertEqual(donation.estimated_points, 450)
        self.assertEqual(data["estimated_points"], 450)
        self.assertEqual(len(data["photos"]), 2)
        self.assertEqual(
            [photo["id"] for photo in data["photos"]],
            list(donation.photos.values_list("id", flat=True)),
        )
        for photo in donation.photos.all():
            self.assertTrue(photo.image.storage.exists(photo.image.name))
            self.assertTrue(Path(photo.image.path).is_relative_to(self.upload_root))
        wallet.refresh_from_db()
        self.assertEqual(wallet.balance, 0)
        self.assertFalse(donation.point_transactions.exists())

    def test_recusa_cada_campo_obrigatorio_ausente(self):
        required = (
            "category", "description", "reported_defect", "terms_accepted", "terms_version", "photos"
        )
        for field in required:
            with self.subTest(field=field):
                data = self.payload()
                del data[field]
                response = self.client.post(
                    self.create_url, data, format="multipart", **self.csrf
                )
                self.assertEqual(response.status_code, 400, response.data)
                self.assertIn(field, response.data)
        self.assert_no_registration()

    def test_recusa_campos_de_texto_vazios_e_categoria_inativa(self):
        self.notebook.is_active = False
        self.notebook.save(update_fields=["is_active"])

        response = self.submit(description="  ", reported_defect="\n")

        self.assertEqual(response.status_code, 400)
        for field in ("category", "description", "reported_defect"):
            self.assertIn(field, response.data)
        self.assert_no_registration()

    def test_recusa_termo_nao_aceito_ou_desatualizado(self):
        for field, value in (("terms_accepted", "false"), ("terms_version", "antiga")):
            with self.subTest(field=field):
                response = self.submit(**{field: value})
                self.assertEqual(response.status_code, 400)
                self.assertIn(field, response.data)
        self.assert_no_registration()

    def test_recusa_fotos_com_extensao_ou_conteudo_invalido(self):
        invalid_photos = [
            self.photo("equipamento.gif", "GIF", "image/gif"),
            self.photo("equipamento.jpg", "PNG", "image/jpeg"),
            SimpleUploadedFile("equipamento.jpg", b"foto corrompida", content_type="image/jpeg"),
        ]
        for invalid_photo in invalid_photos:
            with self.subTest(name=invalid_photo.name, size=invalid_photo.size):
                response = self.submit(photos=[self.photo(), invalid_photo])
                self.assertEqual(response.status_code, 400)
                self.assertIn("photos", response.data)
        self.assert_no_registration()

    def test_recusa_foto_acima_do_limite_de_tamanho(self):
        limit = self.registration["photo_rules"]["max_size_bytes"]
        valid_content = self.photo().read()
        oversized = SimpleUploadedFile(
            "grande.jpg",
            valid_content.ljust(limit + 1, b"\0"),
            content_type="image/jpeg",
        )

        response = self.submit(photos=[oversized])

        self.assertEqual(response.status_code, 400)
        self.assertIn("photos", response.data)
        self.assert_no_registration()

    def test_recusa_quantidade_de_fotos_acima_do_limite(self):
        limit = self.registration["photo_rules"]["max_count"]

        response = self.submit(photos=[self.photo() for _ in range(limit + 1)])

        self.assertEqual(response.status_code, 400)
        self.assertIn("photos", response.data)
        self.assert_no_registration()

    def test_falha_ao_gravar_segunda_foto_desfaz_cadastro_e_remove_arquivos(self):
        storage = DonationPhoto._meta.get_field("image").storage
        original_save = storage.save

        def fail_second_save(*args, **kwargs):
            saved_name = original_save(*args, **kwargs)
            if save.call_count == 2:
                raise OSError("Falha ao gravar foto de teste")
            return saved_name

        with patch.object(storage, "save", side_effect=fail_second_save) as save:
            with self.assertLogs("donations.views", level="ERROR"):
                response = self.submit(photos=[self.photo(), self.photo("verso.jpg")])

        self.assertEqual(response.status_code, 503)
        self.assertEqual(save.call_count, 2)
        self.assert_no_registration()

    def test_fotos_acessiveis_apenas_ao_doador(self):
        registration = self.submit()
        self.assertEqual(registration.status_code, 201, registration.data)
        photo_url = registration.json()["photos"][0]["url"]

        response = self.client.get(photo_url)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["Content-Type"], "image/jpeg")
        self.assertIn("no-store", response.headers["Cache-Control"])
        with Image.open(BytesIO(b"".join(response.streaming_content))) as image:
            self.assertEqual(image.size, (24, 18))
        photo = DonationPhoto.objects.get(pk=registration.json()["photos"][0]["id"])
        self.assertEqual(self.client.get(f"/media/{photo.image.name}").status_code, 404)
        self.assertEqual(APIClient().get(photo_url).status_code, 403)
        self.client.force_login(self.other_donor)
        self.assertEqual(self.client.get(photo_url).status_code, 404)

    def test_foto_legada_usa_a_mesma_autorizacao(self):
        donation = make_donation(self.donor)
        photo = donation.photos.create(image="donations/2026/01/legada.jpg")
        legacy_file = Path(settings.MEDIA_ROOT) / photo.image.name
        legacy_file.parent.mkdir(parents=True)
        legacy_file.write_bytes(self.photo().read())
        photo_url = f"{self.create_url}{donation.pk}/photos/{photo.pk}/"

        response = self.client.get(photo_url)

        self.assertEqual(response.status_code, 200)
        with Image.open(BytesIO(b"".join(response.streaming_content))) as image:
            self.assertEqual(image.size, (24, 18))
        self.client.force_login(self.other_donor)
        self.assertEqual(self.client.get(photo_url).status_code, 404)
