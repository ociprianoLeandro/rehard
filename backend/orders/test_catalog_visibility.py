"""O catálogo público acompanha o ciclo de vida da reserva (RF17, RN18).

Fica em `orders` porque usa os serviços de pedido, que dependem de `laboratory`.
"""

from datetime import timedelta

from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from core.factories import make_admin, make_listed_item, make_technician, make_user
from laboratory.models import ItemStatus

from . import services
from .models import Order, OrderStatus


class CatalogFollowsReservationTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        technician = make_technician()
        admin = make_admin()
        donor = make_user("doador@example.com")
        cls.buyer = make_user("comprador@example.com")
        cls.item = make_listed_item(donor, technician, admin)
        cls.other = make_listed_item(donor, technician, admin)

    def setUp(self):
        self.client = APIClient()  # visitante

    def offered(self):
        response = self.client.get(reverse("public_catalog:item-list"))
        return {entry["id"] for entry in response.json()["results"]}

    def detail(self, item):
        return self.client.get(reverse("public_catalog:item-detail", kwargs={"pk": item.pk}))

    def test_reservar_tira_o_item_das_ofertas(self):
        self.assertEqual(self.offered(), {self.item.pk, self.other.pk})

        services.create_order(self.buyer, self.item.pk)

        self.assertEqual(self.offered(), {self.other.pk})
        self.assertFalse(self.detail(self.item).json()["available"])

    def test_cancelar_o_pedido_devolve_o_item(self):
        order, _ = services.create_order(self.buyer, self.item.pk)

        services.cancel_order(order, by=self.buyer)

        self.assertEqual(self.offered(), {self.item.pk, self.other.pk})
        self.assertTrue(self.detail(self.item).json()["available"])

    def test_reserva_vencida_devolve_o_item_quando_a_expiracao_roda(self):
        order, _ = services.create_order(self.buyer, self.item.pk)
        Order.objects.filter(pk=order.pk).update(expires_at=timezone.now() - timedelta(minutes=1))

        services.expire_stale_orders()

        self.assertEqual(self.offered(), {self.item.pk, self.other.pk})
        order.refresh_from_db()
        self.assertEqual(order.status, OrderStatus.EXPIRED)

    def test_item_vendido_nao_volta_e_o_detalhe_some(self):
        order, _ = services.create_order(self.buyer, self.item.pk)
        Order.objects.filter(pk=order.pk).update(status=OrderStatus.PAID, paid_at=timezone.now())
        self.item.refresh_from_db()
        self.item.change_status(ItemStatus.SOLD, by=self.buyer)

        self.assertEqual(self.offered(), {self.other.pk})
        self.assertEqual(self.detail(self.item).status_code, 404)
