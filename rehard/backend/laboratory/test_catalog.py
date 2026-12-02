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
from .models import FIRST_DESTINATION, Item, ItemPhoto, ItemStatus, TechnicalReport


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

    def listed_as(self, category_slug, level, price, description):
        """Item publicado com categoria, nível, preço e descrição escolhidos."""
        donation = make_donation_in_triage(self.donor, self.technician)
        TechnicalReport.objects.create(
            donation=donation, technician=self.technician, description="Laudo de teste."
        )
        item = make_item(
            donation, self.technician, level=level, category_slug=category_slug,
            description=description,
        )
        if level == "C":
            item.change_status(ItemStatus.IN_REPAIR, by=self.technician)
            item.change_status(ItemStatus.IN_STOCK, by=self.technician)
        else:
            item.change_status(FIRST_DESTINATION[level], by=self.technician)
        item.change_status(
            ItemStatus.LISTED, by=self.admin, sale_price=Decimal(price), note="Preço de teste."
        )
        return item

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


class CatalogVisibilityTests(CatalogApiTestCase):
    """O catálogo só oferece itens `No catálogo`, em qualquer rota e para qualquer status."""

    def force_status(self, item, status):
        # Direto no banco: o teste vale para todos os status, inclusive futuros.
        Item.objects.filter(pk=item.pk).update(status=status)

    def test_todo_status_exceto_no_catalogo_some_das_ofertas(self):  # critério de aceite
        offered = set()  # itens criados até aqui que devem estar à venda
        for status in ItemStatus.values:
            item = self.listed()
            ItemPhoto.objects.create(item=item, image=photo())
            self.force_status(item, status)
            if status == ItemStatus.LISTED:
                offered.add(item.pk)
            params = {"q": item.category.name, "category": item.category.slug, "condition": "A"}

            with self.subTest(status=status):
                listing = self.client.get(self.list_url())
                searching = self.client.get(self.list_url(), params)
                categories = self.client.get(reverse("public_catalog:category-list"))

                self.assertEqual(set(self.ids(listing)), offered)
                self.assertEqual(set(self.ids(searching)), offered)
                counts = {entry["slug"]: entry["count"] for entry in categories.json()}
                self.assertEqual(counts.get(item.category.slug, 0), len(offered))

    def test_contagem_e_paginacao_ignoram_itens_ocultos(self):
        for status in (ItemStatus.RESERVED, ItemStatus.SOLD, ItemStatus.RECYCLED):
            self.force_status(self.listed(), status)
        available = self.listed()

        data = self.client.get(self.list_url()).json()

        self.assertEqual(data["count"], 1)
        self.assertEqual([entry["id"] for entry in data["results"]], [available.pk])

    def test_detalhe_so_aceita_no_catalogo_e_reservado(self):
        for status in ItemStatus.values:
            with self.subTest(status=status):
                item = self.listed()
                self.force_status(item, status)

                response = self.client.get(reverse("public_catalog:item-detail", kwargs={"pk": item.pk}))

                if status in (ItemStatus.LISTED, ItemStatus.RESERVED):
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.json()["available"], status == ItemStatus.LISTED)
                else:
                    self.assertEqual(response.status_code, 404)

    def test_respostas_de_disponibilidade_nao_ficam_em_cache(self):
        item = self.listed()
        urls = (
            self.list_url(),
            reverse("public_catalog:category-list"),
            reverse("public_catalog:item-detail", kwargs={"pk": item.pk}),
        )
        for url in urls:
            with self.subTest(url=url):
                self.assertIn("no-store", self.client.get(url)["Cache-Control"])


class CatalogSearchAndFilterTests(CatalogApiTestCase):
    def setUp(self):
        super().setUp()
        self.gpu = self.listed_as("placa-de-video", "A", "400.00", "Placa de vídeo GTX 1060 6 GB")
        self.ram = self.listed_as("memoria-ram", "B", "60.00", "Memória DDR4 8 GB\nPar de pentes")
        self.monitor = self.listed_as("monitor", "C", "150.00", "Monitor 24 polegadas com marca de uso")
        self.board = self.listed_as("placa-mae", "B", "180.00", "Placa-mãe AM4 com espelho")

    def search(self, **params):
        return self.client.get(self.list_url(), params)

    def found(self, **params):
        response = self.search(**params)
        self.assertEqual(response.status_code, 200, response.content)
        return sorted(self.ids(response))

    def ids_of(self, *items):
        return sorted(item.pk for item in items)

    # ---------- busca textual ----------

    def test_busca_na_descricao_sem_diferenciar_maiusculas(self):
        self.assertEqual(self.found(q="gtx"), self.ids_of(self.gpu))
        self.assertEqual(self.found(q="MEMÓRIA"), self.ids_of(self.ram))

    def test_busca_pelo_nome_da_categoria(self):
        self.assertEqual(self.found(q="monitor"), self.ids_of(self.monitor))
        self.assertEqual(self.found(q="vídeo"), self.ids_of(self.gpu))

    def test_busca_encontra_texto_de_qualquer_linha_da_descricao(self):
        self.assertEqual(self.found(q="pentes"), self.ids_of(self.ram))

    def test_varias_palavras_precisam_aparecer_todas(self):
        self.assertEqual(self.found(q="placa gtx"), self.ids_of(self.gpu))
        self.assertEqual(self.found(q="placa marca"), [])

    def test_busca_sem_resultado_responde_lista_vazia(self):
        response = self.search(q="impressora")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["count"], 0)
        self.assertEqual(response.json()["results"], [])

    def test_busca_vazia_ou_so_espacos_nao_filtra(self):
        everything = self.ids_of(self.gpu, self.ram, self.monitor, self.board)
        self.assertEqual(self.found(q=""), everything)
        self.assertEqual(self.found(q="   "), everything)

    def test_caracteres_especiais_sao_tratados_como_texto(self):
        self.assertEqual(self.found(q="%"), [])
        self.assertEqual(self.found(q="_"), [])
        self.assertEqual(self.found(q="'; DROP TABLE"), [])

    # ---------- filtros ----------

    def test_filtro_por_categoria(self):
        self.assertEqual(self.found(category="memoria-ram"), self.ids_of(self.ram))

    def test_filtro_por_varias_categorias(self):
        response = self.client.get(self.list_url() + "?category=monitor&category=placa-mae")

        self.assertEqual(sorted(self.ids(response)), self.ids_of(self.monitor, self.board))

    def test_categoria_inexistente_nao_retorna_itens(self):
        self.assertEqual(self.found(category="nao-existe"), [])

    def test_filtro_por_conservacao(self):
        self.assertEqual(self.found(condition="A"), self.ids_of(self.gpu))
        self.assertEqual(self.found(condition="B"), self.ids_of(self.ram, self.board))

    def test_filtro_por_varios_niveis(self):
        response = self.client.get(self.list_url() + "?condition=A&condition=C")

        self.assertEqual(sorted(self.ids(response)), self.ids_of(self.gpu, self.monitor))

    def test_filtro_por_faixa_de_preco_com_limites_inclusivos(self):
        self.assertEqual(
            self.found(min_price="150", max_price="180"), self.ids_of(self.monitor, self.board)
        )

    def test_so_preco_minimo_ou_so_maximo(self):
        self.assertEqual(self.found(min_price="180"), self.ids_of(self.gpu, self.board))
        self.assertEqual(self.found(max_price="60.00"), self.ids_of(self.ram))

    def test_preco_aceita_zero_e_campo_em_branco(self):
        everything = self.ids_of(self.gpu, self.ram, self.monitor, self.board)
        self.assertEqual(self.found(min_price="0"), everything)
        self.assertEqual(self.found(min_price="", max_price=""), everything)

    # ---------- combinação ----------

    def test_busca_e_filtros_se_combinam(self):  # critério de aceite
        self.assertEqual(self.found(q="placa", condition="B"), self.ids_of(self.board))
        self.assertEqual(self.found(q="placa", max_price="200"), self.ids_of(self.board))
        self.assertEqual(
            self.found(q="placa", condition="B", category="placa-mae", min_price="100", max_price="200"),
            self.ids_of(self.board),
        )

    def test_combinacao_sem_intersecao_nao_retorna_nada(self):
        self.assertEqual(self.found(q="gtx", condition="B"), [])
        self.assertEqual(self.found(category="monitor", min_price="200"), [])

    def test_filtros_nao_revelam_itens_fora_do_catalogo(self):
        reserved = self.listed_as("monitor", "A", "100.00", "Monitor reservado")
        reserved.change_status(ItemStatus.RESERVED, by=self.buyer)
        in_stock = self.in_stock()

        self.assertEqual(self.found(q="reservado"), [])
        self.assertEqual(self.found(category="monitor"), self.ids_of(self.monitor))
        self.assertNotIn(in_stock.pk, self.found(max_price="100000"))

    def test_proxima_pagina_preserva_a_busca_e_os_filtros(self):
        for index in range(13):
            self.listed_as("monitor", "A", "90.00", f"Monitor extra {index}")

        first = self.client.get(self.list_url(), {"q": "monitor", "condition": "A"}).json()
        second = self.client.get(first["next"]).json()

        self.assertEqual(first["count"], 13)
        self.assertEqual(len(first["results"]), 12)
        self.assertEqual(len(second["results"]), 1)
        self.assertIn("q=monitor", first["next"])
        self.assertIn("condition=A", first["next"])

    def test_numero_de_consultas_nao_muda_com_filtros(self):
        with CaptureQueriesContext(connection) as plain:
            self.search()
        with CaptureQueriesContext(connection) as filtered:
            self.search(q="placa gtx", condition="A", category="placa-de-video", max_price="500")

        self.assertEqual(len(filtered), len(plain))

    # ---------- validação ----------

    def test_parametros_invalidos_respondem_400_com_mensagem(self):
        cases = {
            "min_price": [{"min_price": "abc"}, {"min_price": "-1"}, {"min_price": "10.999"}],
            "max_price": [{"max_price": "abc"}, {"max_price": "-5"}, {"max_price": "1e9"}],
            "condition": [{"condition": "D"}, {"condition": "Z"}],
            "category": [{"category": "com espaço"}],
            "q": [{"q": "x" * 101}],
        }
        for field, variants in cases.items():
            for params in variants:
                with self.subTest(params=params):
                    response = self.search(**params)
                    self.assertEqual(response.status_code, 400)
                    self.assertIn(field, response.json())

    def test_preco_minimo_maior_que_o_maximo_responde_400(self):
        response = self.search(min_price="200", max_price="100")

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.json()["min_price"], ["O preço mínimo não pode ser maior que o máximo."]
        )


class CatalogCategoryTests(CatalogApiTestCase):
    def url(self):
        return reverse("public_catalog:category-list")

    def test_lista_so_categorias_com_itens_disponiveis_e_a_quantidade(self):
        self.listed_as("monitor", "A", "100.00", "Monitor 1")
        self.listed_as("monitor", "B", "90.00", "Monitor 2")
        self.listed_as("memoria-ram", "A", "50.00", "RAM")
        reserved = self.listed_as("processador", "A", "100.00", "CPU")
        reserved.change_status(ItemStatus.RESERVED, by=self.buyer)
        self.in_stock()

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), [
            {"slug": "memoria-ram", "name": "Memória RAM", "count": 1},
            {"slug": "monitor", "name": "Monitor", "count": 2},
        ])

    def test_catalogo_vazio_responde_lista_vazia(self):
        self.assertEqual(self.client.get(self.url()).json(), [])


class CatalogDetailTests(CatalogApiTestCase):
    def detail_url(self, item):
        return reverse("public_catalog:item-detail", kwargs={"pk": item.pk})

    def test_visitante_ve_laudo_conservacao_e_informacoes_do_produto(self):  # critério de aceite
        item = self.listed(Decimal("350.00"))
        item.description = "Placa de vídeo GTX 1060\nVentoinha trocada."
        item.save(update_fields=["description"])
        TechnicalReport.objects.filter(donation=item.donation).update(
            description="Testada por 2 h sem artefatos."
        )
        first = ItemPhoto.objects.create(item=item, image=photo("a.jpg"))
        second = ItemPhoto.objects.create(item=item, image=photo("b.jpg"))

        response = self.client.get(self.detail_url(item))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {
            "id": item.pk,
            "name": "Placa de vídeo GTX 1060",
            "category": "Placa de vídeo",
            "category_slug": "placa-de-video",
            "price": "350.00",
            "condition_level": "A",
            "condition_level_label": "A: funcionando, pouco uso",
            "photo_url": f"/api/catalog/items/{item.pk}/photos/{first.pk}/",
            "description": "Placa de vídeo GTX 1060\nVentoinha trocada.",
            "report": "Testada por 2 h sem artefatos.",
            "photos": [
                f"/api/catalog/items/{item.pk}/photos/{first.pk}/",
                f"/api/catalog/items/{item.pk}/photos/{second.pk}/",
            ],
            "available": True,
            "requires_data_wipe": False,
            "data_wiped": False,
        })

    def test_item_reservado_aparece_como_indisponivel(self):
        item = self.listed()
        item.change_status(ItemStatus.RESERVED, by=self.buyer)

        response = self.client.get(self.detail_url(item))

        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()["available"])

    def test_item_fora_do_catalogo_responde_404(self):
        sold = self.listed()
        sold.change_status(ItemStatus.RESERVED, by=self.buyer)
        sold.change_status(ItemStatus.SOLD, by=self.buyer)
        for item in (sold, self.in_stock()):
            with self.subTest(status=item.status):
                self.assertEqual(self.client.get(self.detail_url(item)).status_code, 404)

    def test_item_inexistente_responde_404(self):
        self.assertEqual(self.client.get(reverse(
            "public_catalog:item-detail", kwargs={"pk": 999999}
        )).status_code, 404)

    def test_nao_expoe_dados_internos(self):
        item = self.listed()

        data = self.client.get(self.detail_url(item)).json()

        for private_field in (
            "suggested_price", "sale_price", "donation", "status", "data_wiped_at",
            "data_wipe_notes", "registered_by", "status_history", "technician",
            "recycled_parts_notes",
        ):
            with self.subTest(field=private_field):
                self.assertNotIn(private_field, data)

    def test_apagamento_de_dados_so_conta_quando_registrado(self):
        item = self.listed()
        Item.objects.filter(pk=item.pk).update(data_wiped_at=timezone.now())

        data = self.client.get(self.detail_url(item)).json()

        self.assertTrue(data["data_wiped"])

    def test_numero_de_consultas_e_fixo(self):
        item = self.listed()
        for name in ("a.jpg", "b.jpg", "c.jpg"):
            ItemPhoto.objects.create(item=item, image=photo(name))

        with self.assertNumQueries(2):
            self.assertEqual(self.client.get(self.detail_url(item)).status_code, 200)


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
