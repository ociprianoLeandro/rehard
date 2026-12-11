"""Impede alterar entidades auditadas diretamente pelo Django Admin."""
from django.test import TestCase
from django.urls import reverse

from core.factories import make_admin, make_donation_in_triage, make_item, make_technician
from laboratory.models import TechnicalReport


class AdminIntegrityTests(TestCase):
    def setUp(self):
        self.admin = make_admin("admin-integridade@example.com")
        self.admin.is_staff = True
        self.admin.is_superuser = True
        self.admin.save(update_fields=["is_staff", "is_superuser"])
        self.tech = make_technician()
        self.donation = make_donation_in_triage(self.admin, self.tech)
        self.report = TechnicalReport.objects.create(
            donation=self.donation, technician=self.tech, description="Laudo original."
        )
        self.item = make_item(self.donation, self.tech)
        self.client.force_login(self.admin)

    def test_impede_editar_laudo_no_admin(self):
        url = reverse("admin:laboratory_technicalreport_change", args=[self.report.pk])
        self.assertEqual(self.client.post(url, {"description": "Mudança indevida"}).status_code, 403)
        self.report.refresh_from_db()
        self.assertEqual(self.report.description, "Laudo original.")

    def test_impede_editar_item_no_admin(self):
        url = reverse("admin:laboratory_item_change", args=[self.item.pk])
        self.assertEqual(self.client.post(url, {"condition_level": "D"}).status_code, 403)
        self.item.refresh_from_db()
        self.assertEqual(self.item.condition_level, "A")

    def test_impede_editar_doacao_no_admin(self):
        url = reverse("admin:donations_donation_change", args=[self.donation.pk])
        self.assertEqual(self.client.post(url, {"description": "Mudança indevida"}).status_code, 403)
        self.donation.refresh_from_db()
        self.assertNotEqual(self.donation.description, "Mudança indevida")

    def test_admin_continua_com_permissao_geral_de_publicacao(self):
        from django.contrib.admin.sites import AdminSite
        from laboratory.admin import ItemAdmin
        view = ItemAdmin(self.item.__class__, AdminSite())
        request = type("Request", (), {"user": self.admin})()
        self.assertTrue(view.has_change_permission(request))
        self.assertFalse(view.has_change_permission(request, self.item))
