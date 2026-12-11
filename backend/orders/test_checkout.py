import threading
from datetime import timedelta
from decimal import Decimal
from io import StringIO

from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.db import connection
from django.test import TestCase, TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from core.factories import make_admin, make_donation, make_listed_item, make_technician, make_user
from laboratory.models import ItemStatus
from wallet.models import PointTransaction, Wallet

from . import services
from .models import Order, OrderStatus


def give_points(user, points):
    Wallet.for_user(user).credit_donation(make_donation(user), points, "Crédito de teste")


class CheckoutTestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.technician = make_technician()
        cls.admin = make_admin()
        cls.donor = make_user("doador@example.com")
        cls.buyer = make_user("comprador@example.com")
        cls.other = make_user("outro@example.com")

    def setUp(self):
        # Placa de vídeo nível A publicada por R$ 350,00: 30% = R$ 105,00 = 1050 pontos.
        self.item = make_listed_item(self.donor, self.technician, self.admin, Decimal("350.00"))
        self.client = APIClient()
        self.client.force_login(self.buyer)

    def order(self, points=0, item=None, client=None):
        return (client or self.client).post(
            reverse("orders:list"), {"item": (item or self.item).pk, "points": points}, format="json"
        )

    def refresh_item(self):
        self.item.refresh_from_db()
        return self.item

    def expire(self, order):
        Order.objects.filter(pk=order.pk).update(expires_at=timezone.now() - timedelta(seconds=1))


class CheckoutPreviewTests(CheckoutTestCase):
    def test_resumo_limita_pontos_a_30_por_cento(self):  # RN10
        give_points(self.buyer, 5000)

        data = self.client.get(reverse("orders:checkout", args=[self.item.pk])).json()

        self.assertEqual(data["item"]["sale_price"], "350.00")
        self.assertTrue(data["item"]["available"])
        self.assertEqual(data["points"]["balance"], 5000)
        self.assertEqual(data["points"]["max_points"], 1050)
        self.assertEqual(data["points"]["point_value"], "0.10")
        self.assertEqual(data["reservation_minutes"], 30)

    def test_resumo_limita_pontos_ao_saldo(self):  # RN11
        give_points(self.buyer, 300)

        data = self.client.get(reverse("orders:checkout", args=[self.item.pk])).json()

        self.assertEqual(data["points"]["max_points"], 300)

    def test_item_fora_do_catalogo_nao_aparece(self):
        donation_item = make_listed_item(self.donor, self.technician, self.admin)
        donation_item.change_status(ItemStatus.RESERVED, by=None)
        in_stock = donation_item.__class__.objects.create(
            donation=donation_item.donation,
            category=donation_item.category,
            description="Ainda em estoque",
            condition_level="A",
            suggested_price=Decimal("10.00"),
            registered_by=self.technician,
        )

        reserved = self.client.get(reverse("orders:checkout", args=[donation_item.pk])).json()
        self.assertFalse(reserved["item"]["available"])
        missing = self.client.get(reverse("orders:checkout", args=[in_stock.pk]))
        self.assertEqual(missing.status_code, 404)

    def test_checkout_e_pedidos_nao_expõem_descricao_interna(self):
        # A descrição interna pode conter informações do laboratório/doação.
        private_note = "CONTATO-INTERNO-83999998888"
        public_note = "Placa de vídeo revisada e aprovada."
        self.item.description = private_note
        self.item.public_description = public_note
        self.item.save(update_fields=["description", "public_description", "updated_at"])

        urls = [reverse("orders:checkout", args=[self.item.pk])]
        for url in urls:
            response = self.client.get(url)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.data["item"]["description"], public_note)
            self.assertNotIn(private_note, str(response.data))

        created = self.order()
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual(created.data["item"]["description"], public_note)
        self.assertNotIn(private_note, str(created.data))
        order_id = created.data["id"]

        for url in (reverse("orders:list"), reverse("orders:detail", args=[order_id])):
            response = self.client.get(url)
            self.assertEqual(response.status_code, 200)
            self.assertIn(public_note, str(response.data))
            self.assertNotIn(private_note, str(response.data))

    def test_checkout_legado_sem_resumo_publico_tem_fallback_neutro(self):
        self.item.description = "DADO INTERNO: ana@example.com"
        self.item.public_description = ""
        self.item.save(update_fields=["description", "public_description", "updated_at"])
        response = self.client.get(reverse("orders:checkout", args=[self.item.pk]))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data["item"]["description"],
            f"{self.item.category.name} recondicionado.",
        )
        self.assertNotIn("ana@example.com", str(response.data))

    def test_exige_login(self):
        response = APIClient().get(reverse("orders:checkout", args=[self.item.pk]))
        self.assertEqual(response.status_code, 403)


class CreateOrderTests(CheckoutTestCase):
    def test_reserva_item_e_calcula_desconto_sem_debitar(self):  # RF20, RN18
        give_points(self.buyer, 2000)

        response = self.order(points=1000)

        self.assertEqual(response.status_code, 201, response.data)
        data = response.json()
        self.assertEqual(data["status"], OrderStatus.AWAITING_PAYMENT)
        self.assertEqual(data["item_price"], "350.00")
        self.assertEqual(data["discount_amount"], "100.00")
        self.assertEqual(data["total"], "250.00")
        self.assertEqual(self.refresh_item().status, ItemStatus.RESERVED)
        order = Order.objects.get()
        self.assertAlmostEqual(
            order.expires_at, timezone.now() + timedelta(minutes=30), delta=timedelta(seconds=10)
        )
        # Pontos comprometidos, mas não debitados (RN18).
        self.assertEqual(Wallet.objects.get(user=self.buyer).balance, 2000)
        self.assertEqual(PointTransaction.objects.filter(kind="PURCHASE_DEBIT").count(), 0)
        preview = self.client.get(reverse("orders:checkout", args=[self.item.pk])).json()
        self.assertEqual(preview["points"]["committed"], 1000)
        self.assertEqual(preview["points"]["available"], 1000)

    def test_compra_sem_pontos(self):
        response = self.order()

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["total"], "350.00")

    def test_desconto_nunca_passa_de_30_por_cento(self):  # RN10
        give_points(self.buyer, 5000)

        response = self.order(points=1051)

        self.assertEqual(response.status_code, 400)
        self.assertIn("points", response.json())
        self.assertFalse(Order.objects.exists())
        self.assertEqual(self.refresh_item().status, ItemStatus.LISTED)

    def test_pontos_alem_do_saldo_sao_recusados(self):  # RN11
        give_points(self.buyer, 100)

        response = self.order(points=101)

        self.assertEqual(response.status_code, 400)
        self.assertFalse(Order.objects.exists())

    def test_pontos_invalidos(self):
        for value in (-1, "abc"):
            with self.subTest(points=value):
                self.assertEqual(self.order(points=value).status_code, 400)

    def test_dois_compradores_nao_reservam_o_mesmo_item(self):
        self.assertEqual(self.order().status_code, 201)
        other = APIClient()
        other.force_login(self.other)

        response = self.order(client=other)

        self.assertEqual(response.status_code, 400)
        self.assertEqual(Order.objects.count(), 1)

    def test_requisicao_repetida_devolve_o_mesmo_pedido(self):
        first = self.order()
        second = self.order()

        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(first.json()["id"], second.json()["id"])
        self.assertEqual(Order.objects.count(), 1)

    def test_um_pedido_pendente_por_comprador(self):
        self.order()
        another = make_listed_item(self.donor, self.technician, self.admin)

        response = self.order(item=another)

        self.assertEqual(response.status_code, 400)
        another.refresh_from_db()
        self.assertEqual(another.status, ItemStatus.LISTED)

    def test_item_inexistente(self):
        response = self.client.post(reverse("orders:list"), {"item": 999999}, format="json")
        self.assertEqual(response.status_code, 404)


class ExpirationAndCancelTests(CheckoutTestCase):
    def test_reserva_expirada_devolve_item_e_libera_pontos(self):  # RN18
        give_points(self.buyer, 1000)
        self.order(points=500)
        order = Order.objects.get()
        self.expire(order)

        output = StringIO()
        call_command("expire_orders", stdout=output)

        order.refresh_from_db()
        self.assertEqual(order.status, OrderStatus.EXPIRED)
        self.assertIn("1 pedido(s) expirado(s)", output.getvalue())
        item = self.refresh_item()
        self.assertEqual(item.status, ItemStatus.LISTED)
        self.assertIn("expirada", item.status_history.last().note)
        preview = self.client.get(reverse("orders:checkout", args=[self.item.pk])).json()
        self.assertEqual(preview["points"]["committed"], 0)
        self.assertEqual(Wallet.objects.get(user=self.buyer).balance, 1000)

    def test_reserva_vencida_e_liberada_quando_outro_comprador_tenta(self):
        self.order()
        self.expire(Order.objects.get())
        other = APIClient()
        other.force_login(self.other)

        response = self.order(client=other)

        self.assertEqual(response.status_code, 201)
        statuses = set(Order.objects.values_list("status", flat=True))
        self.assertEqual(statuses, {OrderStatus.EXPIRED, OrderStatus.AWAITING_PAYMENT})

    def test_comprador_cancela_pedido_nao_pago(self):
        order_id = self.order().json()["id"]

        response = self.client.post(reverse("orders:cancel", args=[order_id]))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], OrderStatus.CANCELLED)
        self.assertEqual(self.refresh_item().status, ItemStatus.LISTED)
        self.assertEqual(self.client.post(reverse("orders:cancel", args=[order_id])).status_code, 400)
        self.assertEqual(self.order().status_code, 201)  # pode comprar de novo

    def test_pedido_pago_nao_e_cancelado(self):
        order_id = self.order().json()["id"]
        Order.objects.filter(pk=order_id).update(status=OrderStatus.PAID, paid_at=timezone.now())

        response = self.client.post(reverse("orders:cancel", args=[order_id]))

        self.assertEqual(response.status_code, 400)


class OwnershipTests(CheckoutTestCase):
    def test_cada_comprador_ve_so_os_proprios_pedidos(self):
        order_id = self.order().json()["id"]
        other = APIClient()
        other.force_login(self.other)

        self.assertEqual(other.get(reverse("orders:list")).json()["count"], 0)
        self.assertEqual(other.get(reverse("orders:detail", args=[order_id])).status_code, 404)
        self.assertEqual(other.post(reverse("orders:cancel", args=[order_id])).status_code, 404)
        self.assertEqual(self.client.get(reverse("orders:list")).json()["count"], 1)
        self.assertEqual(self.client.get(reverse("orders:detail", args=[order_id])).status_code, 200)

    def test_criacao_exige_csrf(self):
        client = APIClient(enforce_csrf_checks=True)
        client.force_login(self.buyer)

        response = client.post(reverse("orders:list"), {"item": self.item.pk}, format="json")

        self.assertEqual(response.status_code, 403)
        self.assertFalse(Order.objects.exists())


class ConcurrentReservationTests(TransactionTestCase):
    """Duas conexões reais disputando o mesmo item ao mesmo tempo."""

    serialized_rollback = True

    def test_apenas_um_comprador_reserva(self):
        technician = make_technician()
        item = make_listed_item(make_user("doador@example.com"), technician, make_admin())
        buyers = [make_user("a@example.com"), make_user("b@example.com")]
        barrier = threading.Barrier(len(buyers))
        results = []

        def attempt(buyer):
            try:
                barrier.wait()
                services.create_order(buyer, item.pk)
                results.append("reservou")
            except ValidationError:
                results.append("recusado")
            finally:
                connection.close()

        threads = [threading.Thread(target=attempt, args=(buyer,)) for buyer in buyers]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()

        self.assertEqual(sorted(results), ["recusado", "reservou"])
        self.assertEqual(Order.objects.count(), 1)
        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.RESERVED)
