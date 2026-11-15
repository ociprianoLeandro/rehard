from django.contrib.auth import authenticate
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.urls import reverse
from rest_framework.test import APIRequestFactory

from .models import Role, User
from .permissions import IsPlatformAdmin, IsTechnician

PASSWORD = "s3nha-forte-reHard!"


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
