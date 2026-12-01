from datetime import timedelta
from decimal import Decimal
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test import SimpleTestCase, TestCase
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from core.factories import (
    make_admin,
    make_donation_in_triage,
    make_item,
    make_listed_item,
    make_technician,
    make_user,
)

from .catalog_serializers import NAME_MAX_LENGTH, item_name
from .models import FIRST_DESTINATION, Item, ItemPhoto, ItemStatus


def photo(name="item.jpg"):
    data = BytesIO()
    Image.new("RGB", (20, 16), color="white").save(data, format="JPEG")
    return SimpleUploadedFile(name, data.getvalue(), content_type="image/jpeg")


class CatalogApiTestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.technician = make_technician()
        cls.admin = make_admin()
        cls.donor = make_user("doador@example.com")
        cls.buyer = make_user("comprador@example.com")

    def setUp(self):
        files = Path(self.enterContext(TemporaryDirectory()))
        self.enterContext(self.settings(
            MEDIA_ROOT=files / "public", DONATION_PHOTO_ROOT=files / "private"
        ))
        self.client = APIClient()  # visitante, sem login

    def listed(self, sale_price=Decimal("350.00")):
        return make_listed_item(self.donor, self.technician, self.admin, sale_price)

    def in_stock(self):
        donation = make_donation_in_triage(self.donor, self.technician)
        item = make_item(donation, self.technician, level="B")
        item.change_status(FIRST_DESTINATION["B"], by=self.technician)
        return item

    def list_url(self):
        return reverse("public_catalog:item-list")

    def ids(self, response):
        return [entry["id"] for entry in response.json()["results"]]


class CatalogListTests(CatalogApiTestCase):
    def test_visitante_sem_login_consulta_o_catalogo(self):  # RF17
        item = self.listed()

        response = self.client.get(self.list_url())

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.ids(response), [item.pk])

    def test_cartao_traz_foto_nome_categoria_preco_e_conservacao(self):  # critério de aceite
        item = self.listed(Decimal("350.00"))
        item.description = "Placa de vídeo GTX 1060 6 GB\nFunciona em qualquer slot PCIe."
        item.save(update_fields=["description"])
        stored = ItemPhoto.objects.create(item=item, image=photo())

        entry = self.client.get(self.list_url()).json()["results"][0]

        self.assertEqual(entry, {
            "id": item.pk,
            "name": "Placa de vídeo GTX 1060 6 GB",
            "category": "Placa de vídeo",
            "category_slug": "placa-de-video",
            "price": "350.00",
            "condition_level": "A",
            "condition_level_label": "A: funcionando, pouco uso",
            "photo_url": f"/api/catalog/items/{item.pk}/photos/{stored.pk}/",
        })

    def test_item_sem_foto_devolve_photo_url_nulo(self):
        self.listed()

        entry = self.client.get(self.list_url()).json()["results"][0]

        self.assertIsNone(entry["photo_url"])

    def test_somente_itens_no_catalogo_aparecem(self):  # critério de aceite
        available = self.listed()
        reserved = self.listed()
        reserved.change_status(ItemStatus.RESERVED, by=self.buyer)
        sold = self.listed()
        sold.change_status(ItemStatus.RESERVED, by=self.buyer)
        sold.change_status(ItemStatus.SOLD, by=self.buyer)
        in_stock = self.in_stock()
        recycled = make_item(
            make_donation_in_triage(self.donor, self.technician), self.technician, level="D"
        )
        recycled.change_status(ItemStatus.RECYCLED, by=self.technician)
        identified = make_item(
            make_donation_in_triage(self.donor, self.technician), self.technician, level="A"
        )

        response = self.client.get(self.list_url())

        self.assertEqual(self.ids(response), [available.pk])
        self.assertEqual(response.json()["count"], 1)
        hidden = {reserved.pk, sold.pk, in_stock.pk, recycled.pk, identified.pk}
        self.assertTrue(hidden.isdisjoint(self.ids(response)))

    def test_item_volta_ao_catalogo_quando_a_reserva_e_desfeita(self):
        item = self.listed()
        item.change_status(ItemStatus.RESERVED, by=self.buyer)
        self.assertEqual(self.ids(self.client.get(self.list_url())), [])

        item.change_status(ItemStatus.LISTED, by=self.buyer, note="Reserva expirada.")

        self.assertEqual(self.ids(self.client.get(self.list_url())), [item.pk])

    def test_catalogo_vazio_responde_lista_vazia(self):
        response = self.client.get(self.list_url())

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["count"], 0)
        self.assertEqual(response.json()["results"], [])

    def test_nao_expoe_dados_internos(self):
        self.listed()

        entry = self.client.get(self.list_url()).json()["results"][0]

        for private_field in (
            "suggested_price", "sale_price", "donation", "description", "status",
            "data_wiped_at", "data_wipe_notes", "registered_by", "status_history",
        ):
            with self.subTest(field=private_field):
                self.assertNotIn(private_field, entry)

    def test_somente_leitura(self):
        self.client.force_login(self.admin)

        response = self.client.post(self.list_url(), {}, format="json")

        self.assertEqual(response.status_code, 405)

    def test_mais_recentes_primeiro(self):
        older = self.listed()
        newer = self.listed()
        Item.objects.filter(pk=older.pk).update(created_at=timezone.now() - timedelta(days=1))

        self.assertEqual(self.ids(self.client.get(self.list_url())), [newer.pk, older.pk])

    def test_paginacao_com_link_relativo(self):
        for _ in range(13):
            self.listed()

        first = self.client.get(self.list_url()).json()
        second = self.client.get(first["next"]).json()

        self.assertEqual(first["count"], 13)
        self.assertEqual(len(first["results"]), 12)
        self.assertTrue(first["next"].startswith("/api/catalog/items/"))
        self.assertEqual(len(second["results"]), 1)
        self.assertIsNone(second["next"])
        self.assertEqual(
            len({entry["id"] for entry in first["results"] + second["results"]}), 13
        )

    def test_tamanho_da_pagina_pode_ser_reduzido(self):
        for _ in range(3):
            self.listed()

        response = self.client.get(self.list_url(), {"page_size": 2})

        self.assertEqual(len(response.json()["results"]), 2)
        self.assertEqual(response.json()["count"], 3)

    def test_numero_de_consultas_nao_cresce_com_a_quantidade_de_itens(self):  # RNF01
        def queries():
            with CaptureQueriesContext(connection) as captured:
                self.assertEqual(self.client.get(self.list_url()).status_code, 200)
            return len(captured)

        first = self.listed()
        ItemPhoto.objects.create(item=first, image=photo())
        baseline = queries()
        for _ in range(4):
            item = self.listed()
            ItemPhoto.objects.create(item=item, image=photo("a.jpg"))
            ItemPhoto.objects.create(item=item, image=photo("b.jpg"))

        self.assertEqual(queries(), baseline)


class CatalogPhotoTests(CatalogApiTestCase):
    def photo_url(self, item, stored):
        return reverse(
            "public_catalog:item-photo", kwargs={"item_id": item.pk, "photo_id": stored.pk}
        )

    def test_visitante_ve_a_foto_de_item_no_catalogo(self):
        item = self.listed()
        stored = ItemPhoto.objects.create(item=item, image=photo())

        response = self.client.get(self.photo_url(item, stored))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "image/jpeg")
        self.assertEqual(response["X-Content-Type-Options"], "nosniff")
        self.assertTrue(response["Content-Disposition"].startswith("inline"))
        self.assertIn("public", response["Cache-Control"])
        self.assertTrue(b"".join(response.streaming_content).startswith(b"\xff\xd8"))

    def test_foto_de_item_reservado_continua_visivel(self):
        item = self.listed()
        stored = ItemPhoto.objects.create(item=item, image=photo())
        item.change_status(ItemStatus.RESERVED, by=self.buyer)

        self.assertEqual(self.client.get(self.photo_url(item, stored)).status_code, 200)

    def test_foto_de_item_nao_publicado_nao_e_entregue(self):
        item = self.in_stock()
        stored = ItemPhoto.objects.create(item=item, image=photo())

        self.assertEqual(self.client.get(self.photo_url(item, stored)).status_code, 404)

    def test_foto_de_item_vendido_nao_e_entregue(self):
        item = self.listed()
        stored = ItemPhoto.objects.create(item=item, image=photo())
        item.change_status(ItemStatus.RESERVED, by=self.buyer)
        item.change_status(ItemStatus.SOLD, by=self.buyer)

        self.assertEqual(self.client.get(self.photo_url(item, stored)).status_code, 404)

    def test_foto_nao_e_entregue_com_o_item_de_outra_foto(self):
        item = self.listed()
        other = self.listed()
        stored = ItemPhoto.objects.create(item=other, image=photo())

        url = reverse(
            "public_catalog:item-photo", kwargs={"item_id": item.pk, "photo_id": stored.pk}
        )

        self.assertEqual(self.client.get(url).status_code, 404)

    def test_arquivo_ausente_responde_404(self):
        item = self.listed()
        stored = ItemPhoto.objects.create(item=item, image=photo())
        Path(stored.image.storage.path(stored.image.name)).unlink()

        self.assertEqual(self.client.get(self.photo_url(item, stored)).status_code, 404)


class ItemNameTests(SimpleTestCase):
    def test_usa_a_primeira_linha_preenchida(self):
        self.assertEqual(item_name("\n  Memória DDR4 8 GB  \nSegunda linha"), "Memória DDR4 8 GB")

    def test_descricao_curta_fica_igual(self):
        self.assertEqual(item_name("Fonte 500 W"), "Fonte 500 W")

    def test_descricao_longa_e_cortada_em_palavra_inteira(self):
        name = item_name("Notebook " + "ultrafino " * 20)

        self.assertLessEqual(len(name), NAME_MAX_LENGTH)
        self.assertTrue(name.endswith("…"))
        self.assertTrue(name.removesuffix("…").endswith("ultrafino"))

    def test_palavra_unica_enorme_e_cortada_no_limite(self):
        name = item_name("x" * 200)

        self.assertEqual(len(name), NAME_MAX_LENGTH)
        self.assertTrue(name.endswith("…"))

    def test_descricao_vazia(self):
        self.assertEqual(item_name(""), "")
        self.assertEqual(item_name(None), "")
