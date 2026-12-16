from types import SimpleNamespace
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth import authenticate
from django.contrib.auth.models import AnonymousUser
from django.db import IntegrityError, transaction
from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse
from rest_framework.response import Response
from rest_framework.test import APIClient, APIRequestFactory, force_authenticate
from rest_framework.views import APIView

from .models import Role, User
from .permissions import IsOwner, IsPlatformAdmin, IsTechnician


PASSWORD = "s3nha-forte-reHard!"


def mock_mail_domain(test, result="ok"):
    """Troca a consulta DNS por um resultado fixo: os testes não usam a rede."""
    patcher = patch("accounts.email_domains.lookup_mail_domain", return_value=result)
    lookup = patcher.start()
    test.addCleanup(patcher.stop)
    return lookup


class UserManagerTests(TestCase):
    def test_create_user_normaliza_email_e_define_funcao_padrao(self):
        user = User.objects.create_user("  Ana@Exemplo.COM ", PASSWORD, name="Ana")

        self.assertEqual(user.email, "ana@exemplo.com")
        self.assertEqual(user.role, Role.USER)
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)

    def test_senha_armazenada_como_hash(self):  # RNF05
        user = User.objects.create_user("ana@exemplo.com", PASSWORD, name="Ana")

        self.assertNotEqual(user.password, PASSWORD)
        self.assertTrue(user.check_password(PASSWORD))

    def test_create_user_exige_email(self):
        with self.assertRaises(ValueError):
            User.objects.create_user("", PASSWORD, name="Sem e-mail")

    def test_create_superuser_e_administrador(self):
        user = User.objects.create_superuser("root@exemplo.com", PASSWORD, name="Root")

        self.assertEqual(user.role, Role.ADMIN)
        self.assertTrue(user.is_staff)
        self.assertTrue(user.is_superuser)
        self.assertTrue(user.is_platform_admin)

    def test_save_normaliza_email_fora_do_manager(self):
        user = User(email="Bia@Exemplo.com", name="Bia")
        user.save()

        self.assertEqual(user.email, "bia@exemplo.com")


class AuthenticationTests(TestCase):
    def setUp(self):
        User.objects.create_user("ana@exemplo.com", PASSWORD, name="Ana")

    def test_login_por_email_sem_diferenciar_maiusculas(self):  # RF02
        self.assertIsNotNone(authenticate(email="ANA@Exemplo.com", password=PASSWORD))

    def test_login_com_senha_errada_falha(self):
        self.assertIsNone(authenticate(email="ana@exemplo.com", password="errada"))


class UserConstraintTests(TestCase):
    def test_email_duplicado_com_maiusculas_diferentes(self):
        User.objects.create_user("ana@exemplo.com", PASSWORD, name="Ana")

        with self.assertRaises(IntegrityError), transaction.atomic():
            User.objects.create_user("ANA@exemplo.com", PASSWORD, name="Outra Ana")

    def test_unicidade_garantida_pelo_banco_mesmo_sem_save(self):
        # bulk_create não chama save(): quem barra é o índice Lower("email").
        User.objects.bulk_create([User(email="Bia@X.com", name="Bia")])

        with self.assertRaises(IntegrityError), transaction.atomic():
            User.objects.bulk_create([User(email="bia@x.com", name="Bia 2")])

    def test_funcao_invalida_rejeitada_pelo_banco(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            User.objects.bulk_create([User(email="c@x.com", name="C", role="HACKER")])

    def test_superusuario_precisa_ser_administrador(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            User.objects.create_superuser("d@x.com", PASSWORD, name="D", role=Role.USER)


class RolePermissionTests(TestCase):
    def setUp(self):
        self.factory = APIRequestFactory()
        self.user = User.objects.create_user("u@x.com", PASSWORD, name="U")
        self.technician = User.objects.create_user(
            "t@x.com", PASSWORD, name="T", role=Role.TECHNICIAN
        )
        self.admin = User.objects.create_user("a@x.com", PASSWORD, name="A", role=Role.ADMIN)

    def _allowed(self, permission, user):
        request = self.factory.get("/")
        request.user = user
        return permission().has_permission(request, None)

    def test_is_technician(self):
        self.assertTrue(self._allowed(IsTechnician, self.technician))
        self.assertFalse(self._allowed(IsTechnician, self.user))
        self.assertFalse(self._allowed(IsTechnician, self.admin))

    def test_is_platform_admin(self):
        self.assertTrue(self._allowed(IsPlatformAdmin, self.admin))
        self.assertFalse(self._allowed(IsPlatformAdmin, self.user))
        self.assertFalse(self._allowed(IsPlatformAdmin, self.technician))

    def test_anonimo_nunca_tem_acesso(self):
        from django.contrib.auth.models import AnonymousUser

        self.assertFalse(self._allowed(IsTechnician, AnonymousUser()))
        self.assertFalse(self._allowed(IsPlatformAdmin, AnonymousUser()))


class UserAdminTests(TestCase):
    def setUp(self):
        self.superuser = User.objects.create_superuser("root@x.com", PASSWORD, name="Root")
        self.client.force_login(self.superuser)
        self.lookup = mock_mail_domain(self)

    def test_paginas_do_admin_carregam(self):
        urls = [
            reverse("admin:accounts_user_changelist"),
            reverse("admin:accounts_user_add"),
            reverse("admin:accounts_user_change", args=[self.superuser.pk]),
        ]
        for url in urls:
            with self.subTest(url=url):
                self.assertEqual(self.client.get(url).status_code, 200)

    def test_criar_tecnico_pelo_admin(self):
        response = self.client.post(
            reverse("admin:accounts_user_add"),
            {
                "email": "Tec@Exemplo.com",
                "name": "Técnica",
                "role": Role.TECHNICIAN,
                "usable_password": "true",
                "password1": PASSWORD,
                "password2": PASSWORD,
            },
        )

        self.assertEqual(response.status_code, 302)
        tech = User.objects.get(email="tec@exemplo.com")
        self.assertEqual(tech.role, Role.TECHNICIAN)
        self.assertTrue(tech.check_password(PASSWORD))

    def test_email_duplicado_no_admin_gera_erro_no_campo(self):
        User.objects.create_user("dup@exemplo.com", PASSWORD, name="Dup")

        response = self.client.post(
            reverse("admin:accounts_user_add"),
            {
                "email": "DUP@Exemplo.com",
                "name": "Outro",
                "role": Role.USER,
                "usable_password": "true",
                "password1": PASSWORD,
                "password2": PASSWORD,
            },
        )

        self.assertEqual(response.status_code, 200)  # formulário reexibido, sem erro 500
        form = response.context["adminform"].form
        self.assertIn("email", form.errors)
        self.assertNotIn("__all__", form.errors)
        self.assertEqual(form.errors["email"], ["Já existe um usuário com este e-mail."])
        self.assertEqual(User.objects.filter(email="dup@exemplo.com").count(), 1)

    def test_editar_usuario_mantendo_o_proprio_email(self):
        tech = User.objects.create_user(
            "tec@exemplo.com", PASSWORD, name="Técnica", role=Role.TECHNICIAN
        )

        response = self.client.post(
            reverse("admin:accounts_user_change", args=[tech.pk]),
            {
                "email": "TEC@Exemplo.com",
                "name": "Técnica Renomeada",
                "role": Role.TECHNICIAN,
                "is_active": "on",
                "date_joined_0": "2026-11-15",
                "date_joined_1": "10:00:00",
            },
        )

        self.assertEqual(response.status_code, 302)
        tech.refresh_from_db()
        self.assertEqual(tech.email, "tec@exemplo.com")
        self.assertEqual(tech.name, "Técnica Renomeada")

    @override_settings(EMAIL_DOMAIN_CHECK=True, EMAIL_ALLOW_TEST_DOMAINS=False)
    def test_admin_recusa_email_impossivel_no_campo(self):
        response = self.client.post(
            reverse("admin:accounts_user_add"),
            {
                "email": "tec@gmial.com",
                "name": "Técnica",
                "role": Role.TECHNICIAN,
                "usable_password": "true",
                "password1": PASSWORD,
                "password2": PASSWORD,
            },
        )

        self.assertEqual(response.status_code, 200)
        form = response.context["adminform"].form
        self.assertIn("Você quis dizer tec@gmail.com?", form.errors["email"][0])
        self.assertFalse(User.objects.filter(email="tec@gmial.com").exists())

    @override_settings(EMAIL_DOMAIN_CHECK=True, EMAIL_ALLOW_TEST_DOMAINS=False)
    def test_editar_usuario_existente_nao_revalida_email_inalterado(self):
        # Cadastro antigo com domínio que hoje seria recusado
        antigo = User.objects.create_user("ana@gmial.com", PASSWORD, name="Ana")

        response = self.client.post(
            reverse("admin:accounts_user_change", args=[antigo.pk]),
            {
                "email": "ana@gmial.com",
                "name": "Ana Renomeada",
                "role": Role.USER,
                "is_active": "on",
                "date_joined_0": "2026-11-15",
                "date_joined_1": "10:00:00",
            },
        )

        self.assertEqual(response.status_code, 302)
        antigo.refresh_from_db()
        self.assertEqual(antigo.name, "Ana Renomeada")
        self.lookup.assert_not_called()


class AuthApiTests(TestCase):
    """Cadastro, login, logout e /me pelo fluxo real com cookies e CSRF (RF01, RF02)."""

    def setUp(self):
        # Com CSRF ligado, o cliente se comporta como um navegador real
        self.client = APIClient(enforce_csrf_checks=True)
        self.lookup = mock_mail_domain(self)

    def csrf(self):
        """Busca o cookie csrftoken e devolve o cabeçalho que o frontend enviaria."""
        self.client.get(reverse("accounts:csrf"))
        return {"HTTP_X_CSRFTOKEN": self.client.cookies["csrftoken"].value}

    def register(self, **overrides):
        data = {
            "email": "nova@exemplo.com",
            "name": "Nova Pessoa",
            "password": PASSWORD,
            "privacy_consent": True,
            **overrides,  # cada teste troca só o que interessa
        }
        return self.client.post(
            reverse("accounts:register"), data, format="json", **self.csrf()
        )

    def login(self, email, password):
        return self.client.post(
            reverse("accounts:login"),
            {"email": email, "password": password},
            format="json",
            **self.csrf(),
        )

    def me_status(self):
        return self.client.get(reverse("accounts:me")).status_code

    # --- cadastro ---

    @override_settings(EMAIL_DOMAIN_CHECK=True, EMAIL_ALLOW_TEST_DOMAINS=False)
    def test_cadastro_com_dominio_com_erro_de_digitacao_e_recusado(self):
        response = self.register(email="ana@gmail.co")

        self.assertEqual(response.status_code, 400)
        self.assertIn("Você quis dizer ana@gmail.com?", response.data["email"][0])
        self.assertFalse(User.objects.filter(email="ana@gmail.co").exists())

    @override_settings(EMAIL_DOMAIN_CHECK=True, EMAIL_ALLOW_TEST_DOMAINS=False)
    def test_cadastro_com_dominio_que_nao_recebe_email_e_recusado(self):
        self.lookup.return_value = "no_mail"

        response = self.register(email="ana@dominio-sem-correio.com.br")

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.data["email"],
            ["O domínio dominio-sem-correio.com.br não recebe e-mails. Confira o e-mail."],
        )
        self.assertFalse(User.objects.exists())

    def test_cadastro_cria_usuario_comum_logado_e_registra_consentimento(self):
        response = self.register()

        self.assertEqual(response.status_code, 201)
        self.assertNotIn("password", response.data)
        user = User.objects.get(email="nova@exemplo.com")
        self.assertEqual(user.role, Role.USER)
        self.assertEqual(user.privacy_consent_version, settings.PRIVACY_TERMS_VERSION)
        self.assertIsNotNone(user.privacy_consent_at)
        self.assertEqual(self.me_status(), 200)  # já sai do cadastro logado

    def test_cadastro_sem_aceitar_termo_e_recusado(self):
        response = self.register(privacy_consent=False)

        self.assertEqual(response.status_code, 400)
        self.assertIn("privacy_consent", response.data)
        self.assertFalse(User.objects.exists())

    def test_cadastro_nao_permite_escolher_funcao(self):
        response = self.register(role=Role.ADMIN)

        self.assertEqual(response.status_code, 201)
        self.assertEqual(User.objects.get(email="nova@exemplo.com").role, Role.USER)

    def test_cadastro_com_email_ja_usado_e_recusado(self):
        User.objects.create_user("nova@exemplo.com", PASSWORD, name="Antiga")

        response = self.register(email="NOVA@Exemplo.com")

        self.assertEqual(response.status_code, 400)
        self.assertIn("email", response.data)

    def test_cadastro_com_senha_fraca_e_recusado(self):
        response = self.register(password="12345678")

        self.assertEqual(response.status_code, 400)
        self.assertIn("password", response.data)

    def test_cadastro_sem_token_csrf_e_recusado(self):
        response = self.client.post(
            reverse("accounts:register"),
            {"email": "x@x.com", "name": "X", "password": PASSWORD,
             "privacy_consent": True},
            format="json",
        )

        self.assertEqual(response.status_code, 403)
        self.assertFalse(User.objects.exists())

    # --- login, logout e /me ---

    def test_login_e_logout(self):
        User.objects.create_user("ana@exemplo.com", PASSWORD, name="Ana")

        response = self.login("ANA@exemplo.com", PASSWORD)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["email"], "ana@exemplo.com")
        self.assertEqual(self.me_status(), 200)

        response = self.client.post(reverse("accounts:logout"), **self.csrf())
        self.assertEqual(response.status_code, 204)
        self.assertEqual(self.me_status(), 403)

    def test_login_anonimo_sem_token_csrf_e_recusado(self):
        """Login exige CSRF mesmo antes de existir uma sessao autenticada (RNF05)."""
        User.objects.create_user("ana@exemplo.com", PASSWORD, name="Ana")

        # Mesmo com cookie CSRF emitido, o POST sem o cabecalho deve falhar.
        self.client.get(reverse("accounts:csrf"))
        response = self.client.post(
            reverse("accounts:login"),
            {"email": "ana@exemplo.com", "password": PASSWORD},
            format="json",
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(self.me_status(), 403)
        self.assertNotIn("sessionid", self.client.cookies)

    def test_login_com_senha_errada_e_recusado(self):
        User.objects.create_user("ana@exemplo.com", PASSWORD, name="Ana")

        response = self.login("ana@exemplo.com", "senha-errada")

        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.me_status(), 403)

    def test_login_de_usuario_desativado_e_recusado(self):
        User.objects.create_user(
            "ana@exemplo.com", PASSWORD, name="Ana", is_active=False
        )

        self.assertEqual(self.login("ana@exemplo.com", PASSWORD).status_code, 400)

    def test_me_sem_login_retorna_403(self):
        self.assertEqual(self.me_status(), 403)

    def test_logout_sem_login_retorna_403(self):
        response = self.client.post(reverse("accounts:logout"), **self.csrf())

        self.assertEqual(response.status_code, 403)

    # --- versão do termo de consentimento ---

    def test_cadastro_com_versao_do_termo_desatualizada_e_recusado(self):
        response = self.register(privacy_consent_version="0.1")

        self.assertEqual(response.status_code, 400)
        self.assertIn("privacy_consent", response.data)
        self.assertFalse(User.objects.exists())

    def test_cadastro_com_versao_vigente_grava_versao_do_servidor(self):
        response = self.register(privacy_consent_version=settings.PRIVACY_TERMS_VERSION)

        self.assertEqual(response.status_code, 201)
        user = User.objects.get(email="nova@exemplo.com")
        self.assertEqual(user.privacy_consent_version, settings.PRIVACY_TERMS_VERSION)


class TechnicianOnlyView(APIView):
    permission_classes = [IsTechnician]

    def post(self, request):
        return Response(status=201)


class AdminOnlyView(APIView):
    permission_classes = [IsPlatformAdmin]

    def post(self, request):
        return Response(status=201)


class RoleProtectedEndpointTests(TestCase):
    """Permissões por função passando pelo fluxo completo do DRF (RN15, RNF06).

    Os endpoints reais de laudo (RH-06) e de preço (RH-09) ainda não existem;
    estas views de teste usam as mesmas classes de permissão que eles vão usar.
    """

    def setUp(self):
        self.factory = APIRequestFactory()
        self.user = User.objects.create_user("u@x.com", PASSWORD, name="U")
        self.technician = User.objects.create_user(
            "t@x.com", PASSWORD, name="T", role=Role.TECHNICIAN
        )
        self.admin = User.objects.create_user(
            "a@x.com", PASSWORD, name="A", role=Role.ADMIN
        )

    def call(self, view, user=None):
        request = self.factory.post("/")
        if user is not None:
            force_authenticate(request, user=user)
        return view.as_view()(request)

    def test_anonimo_recebe_403(self):
        for view in (TechnicianOnlyView, AdminOnlyView):
            with self.subTest(view=view.__name__):
                self.assertEqual(self.call(view).status_code, 403)

    def test_usuario_comum_recebe_403(self):
        for view in (TechnicianOnlyView, AdminOnlyView):
            with self.subTest(view=view.__name__):
                self.assertEqual(self.call(view, self.user).status_code, 403)

    def test_somente_tecnico_usa_endpoint_de_tecnico(self):
        self.assertEqual(self.call(TechnicianOnlyView, self.technician).status_code, 201)
        self.assertEqual(self.call(TechnicianOnlyView, self.admin).status_code, 403)

    def test_somente_admin_usa_endpoint_de_admin(self):
        self.assertEqual(self.call(AdminOnlyView, self.admin).status_code, 201)
        self.assertEqual(self.call(AdminOnlyView, self.technician).status_code, 403)


class IsOwnerTests(SimpleTestCase):
    """Usuário não acessa objeto de outra conta (RN01)."""

    def allowed(self, user_pk, obj, owner_field=None):
        request = APIRequestFactory().get("/")
        request.user = SimpleNamespace(pk=user_pk, is_authenticated=True)
        view = SimpleNamespace(owner_field=owner_field) if owner_field else SimpleNamespace()
        return IsOwner().has_object_permission(request, view, obj)

    def test_dono_acessa(self):
        self.assertTrue(self.allowed(1, SimpleNamespace(user_id=1)))

    def test_outro_usuario_nao_acessa(self):
        self.assertFalse(self.allowed(1, SimpleNamespace(user_id=2)))

    def test_campo_de_dono_definido_pela_view(self):
        donation = SimpleNamespace(donor_id=1)

        self.assertTrue(self.allowed(1, donation, owner_field="donor"))
        self.assertFalse(self.allowed(2, donation, owner_field="donor"))

    def test_campo_inexistente_nega_acesso(self):
        self.assertFalse(self.allowed(1, SimpleNamespace(user_id=1), owner_field="buyer"))

    def test_anonimo_nao_passa(self):
        request = APIRequestFactory().get("/")
        request.user = AnonymousUser()

        self.assertFalse(IsOwner().has_permission(request, None))
