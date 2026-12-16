"""Regressão de autorização da API inteira (RH-13; RNF06, RN15, RNF09).

Os testes de cada app já validam as regras de negócio. Aqui a checagem é
transversal e descobre as rotas pelo resolver de URLs: uma rota nova entra
automaticamente na varredura e só fica aberta a visitantes se alguém a
incluir de propósito em `PUBLIC_ROUTES`, o que obriga a revisão.
"""

import re
from pathlib import Path

from django.conf import settings
from django.test import SimpleTestCase, TestCase
from django.urls import URLPattern, URLResolver, get_resolver
from rest_framework.test import APIClient

from core.factories import PASSWORD, make_admin, make_technician, make_user
from donations.storage import DonationPhotoStorage
from laboratory.storage import ItemPhotoStorage

METHODS = ("get", "post", "put", "patch", "delete")

# Rotas intencionalmente públicas: saúde/prontidão, cadastro/login e catálogo (RF17).
# O webhook não usa sessão: sua autenticação por token é testada separadamente.
PUBLIC_ROUTES = frozenset({
    "api/health/",
    "api/ready/",
    "api/auth/csrf/",
    "api/auth/register/",
    "api/auth/login/",
    "api/catalog/items/",
    "api/catalog/categories/",
    "api/catalog/items/<int:pk>/",
    "api/catalog/items/<int:item_id>/photos/<int:photo_id>/",
})

WEBHOOK_ROUTE = "api/orders/webhooks/asaas/"

# O administrador só vê a foto de item no laboratório (IsTechnicianOrAdmin);
# todo o resto de /api/laboratory/ é exclusivo do técnico (RN15).
ADMIN_ALLOWED_ROUTES = frozenset({
    "api/laboratory/items/<int:item_id>/photos/<int:photo_id>/",
})


def api_routes():
    """Modelos de todas as rotas `api/...` registradas, sem repetição."""
    found = set()

    def walk(patterns, prefix):
        for pattern in patterns:
            route = prefix + str(pattern.pattern)
            if not route.startswith("api/"):
                # Admin e demais rotas fora da API não entram na varredura.
                continue
            if isinstance(pattern, URLResolver):
                walk(pattern.url_patterns, route)
            elif isinstance(pattern, URLPattern):
                found.add(route)

    walk(get_resolver().url_patterns, "")
    return sorted(found)


def sample_path(route):
    """Caminho concreto de uma rota: `<int:pk>` vira 1."""
    return "/" + re.sub(r"<[^>]+>", "1", route)


class RouteDiscoveryTests(SimpleTestCase):
    """Garante que a varredura não passa em branco por falha na descoberta."""

    def test_descoberta_encontra_as_rotas_conhecidas(self):
        routes = api_routes()

        for expected in (
            "api/health/",
            "api/auth/me/",
            "api/donations/",
            "api/wallet/",
            "api/orders/",
            "api/orders/<int:pk>/cancel/",
            "api/catalog/items/",
            "api/laboratory/donations/",
            "api/laboratory/items/",
        ):
            with self.subTest(route=expected):
                self.assertIn(expected, routes)

    def test_rotas_publicas_listadas_ainda_existem(self):
        self.assertEqual((PUBLIC_ROUTES | {WEBHOOK_ROUTE}) - set(api_routes()), set())


class AnonymousAccessTests(TestCase):
    def test_visitante_e_negado_em_toda_rota_que_nao_e_publica(self):
        client = APIClient()
        protected = [route for route in api_routes() if route not in PUBLIC_ROUTES and route != WEBHOOK_ROUTE]
        self.assertGreater(len(protected), 20)  # evita varredura vazia

        for route in protected:
            for method in METHODS:
                with self.subTest(route=route, method=method.upper()):
                    response = getattr(client, method)(sample_path(route))

                    self.assertIn(
                        response.status_code,
                        (401, 403),
                        f"{method.upper()} /{route} respondeu {response.status_code} a um visitante.",
                    )

    def test_rotas_publicas_respondem_sem_login(self):
        client = APIClient()

        for path in ("/api/health/", "/api/ready/", "/api/auth/csrf/", "/api/catalog/items/", "/api/catalog/categories/"):
            with self.subTest(path=path):
                self.assertIn(client.get(path).status_code, (200, 204))


    def test_webhook_exige_token_e_rejeita_metodos_nao_suportados(self):
        client = APIClient()
        path = sample_path(WEBHOOK_ROUTE)
        self.assertEqual(client.post(path, {}, format="json").status_code, 403)
        self.assertEqual(client.post(
            path, {}, format="json", HTTP_ASAAS_ACCESS_TOKEN="token-invalido-de-teste"
        ).status_code, 403)
        for method in ("get", "put", "patch", "delete"):
            with self.subTest(method=method):
                self.assertEqual(getattr(client, method)(path).status_code, 405)


class LaboratoryRoleTests(TestCase):
    """Só o técnico opera o laboratório (RN15); o resto da plataforma é negado."""

    @classmethod
    def setUpTestData(cls):
        cls.common = make_user("comum@example.com")
        cls.technician = make_technician()
        cls.admin = make_admin()

    def laboratory_routes(self, *, excluding=()):
        return [
            route
            for route in api_routes()
            if route.startswith("api/laboratory/") and route not in excluding
        ]

    def assert_forbidden(self, user, routes):
        self.assertGreater(len(routes), 10)  # evita varredura vazia
        client = APIClient()
        client.force_login(user)

        for route in routes:
            for method in METHODS:
                with self.subTest(user=user.role, route=route, method=method.upper()):
                    response = getattr(client, method)(sample_path(route))

                    self.assertEqual(
                        response.status_code,
                        403,
                        f"{method.upper()} /{route} respondeu {response.status_code} a {user.role}.",
                    )

    def test_usuario_comum_e_negado_em_todo_o_laboratorio(self):
        self.assert_forbidden(self.common, self.laboratory_routes())

    def test_administrador_so_acessa_a_foto_de_item_no_laboratorio(self):
        self.assert_forbidden(
            self.admin, self.laboratory_routes(excluding=ADMIN_ALLOWED_ROUTES)
        )

    def test_tecnico_acessa_o_laboratorio(self):  # controle: a negação acima não é cega
        client = APIClient()
        client.force_login(self.technician)

        for path in ("/api/laboratory/donations/", "/api/laboratory/categories/"):
            with self.subTest(path=path):
                self.assertEqual(client.get(path).status_code, 200)


class AdminAreaRoleTests(TestCase):
    """Só o administrador consulta a operação inteira em /api/admin/ (RH-18)."""

    @classmethod
    def setUpTestData(cls):
        cls.common = make_user("comum@example.com")
        cls.technician = make_technician()
        cls.admin = make_admin()

    def admin_routes(self):
        routes = [route for route in api_routes() if route.startswith("api/admin/")]
        self.assertGreaterEqual(len(routes), 7)  # evita varredura vazia
        return routes

    def test_usuario_comum_e_tecnico_sao_negados_em_toda_a_area(self):
        for user in (self.common, self.technician):
            client = APIClient()
            client.force_login(user)
            for route in self.admin_routes():
                for method in METHODS:
                    with self.subTest(user=user.role, route=route, method=method.upper()):
                        self.assertEqual(getattr(client, method)(sample_path(route)).status_code, 403)

    def test_administrador_le_e_nao_altera(self):
        client = APIClient()
        client.force_login(self.admin)
        for path in ("/api/admin/overview/", "/api/admin/donations/", "/api/admin/orders/", "/api/admin/points/"):
            with self.subTest(path=path):
                self.assertEqual(client.get(path).status_code, 200)
                for method in ("post", "put", "patch", "delete"):
                    self.assertEqual(getattr(client, method)(path).status_code, 405)


class NoSecretsInResponsesTests(TestCase):
    """RNF05, RNF09: nenhuma resposta de conta carrega senha ou hash."""

    PUBLIC_FIELDS = {"id", "email", "name", "role"}

    def setUp(self):
        self.user = make_user("pessoa@example.com")

    def assert_no_secrets(self, response):
        self.assertEqual(set(response.json()), self.PUBLIC_FIELDS)
        body = response.content.decode()
        self.assertNotIn(self.user.password, body)  # hash armazenado
        self.assertNotIn(PASSWORD, body)

    def test_login_expoe_apenas_campos_publicos(self):
        response = APIClient().post(
            "/api/auth/login/",
            {"email": self.user.email, "password": PASSWORD},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assert_no_secrets(response)

    def test_me_expoe_apenas_campos_publicos(self):
        client = APIClient()
        client.force_login(self.user)

        response = client.get("/api/auth/me/")

        self.assertEqual(response.status_code, 200)
        self.assert_no_secrets(response)


class PrivateFilesTests(TestCase):
    """RNF09: fotos de doações e itens nunca saem por URL pública."""

    def test_api_nega_por_padrao(self):
        self.assertEqual(
            settings.REST_FRAMEWORK["DEFAULT_PERMISSION_CLASSES"],
            ["rest_framework.permissions.IsAuthenticated"],
        )

    def test_armazenamento_privado_nao_gera_url_publica(self):
        for storage in (DonationPhotoStorage(), ItemPhotoStorage()):
            with self.subTest(storage=type(storage).__name__):
                with self.assertRaises(ValueError):
                    storage.url("donations/1/foto.jpg")

    def test_area_privada_fica_fora_da_pasta_de_media(self):
        private = Path(settings.DONATION_PHOTO_ROOT).resolve()
        media = Path(settings.MEDIA_ROOT).resolve()

        self.assertFalse(private == media or private.is_relative_to(media))
        self.assertFalse(media.is_relative_to(private))

    def test_servidor_nao_publica_pastas_de_arquivos(self):
        for path in ("/media/donations/1/foto.jpg", "/private_media/donations/1/foto.jpg"):
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 404)
