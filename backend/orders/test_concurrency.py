"""Disputas simultâneas na reserva (RH-13; RN11, RN18, "compra concorrente").

`ConcurrentReservationTests` (em `test_checkout.py`) já cobre dois compradores
disputando o mesmo item. Aqui ficam as outras duas corridas que poderiam
prometer os mesmos pontos ou o mesmo item duas vezes:

- o mesmo comprador, em duas abas, reservando itens diferentes;
- o duplo clique do mesmo comprador no mesmo item.

Rodam em `TransactionTestCase` com conexões reais e por isso são mais lentos.
"""

from django.core.exceptions import ValidationError
from django.test import TransactionTestCase

from core.concurrency import ERROR, OK, errors, kinds, run_concurrently, values
from core.factories import make_admin, make_listed_item, make_technician, make_user
from laboratory.models import Item, ItemStatus

from . import services
from .models import Order, OrderStatus


class SameBuyerConcurrencyTests(TransactionTestCase):
    # Restaura as categorias e a política de pontos (data migrations) após o flush.
    serialized_rollback = True

    def setUp(self):
        technician = make_technician()
        admin = make_admin()
        self.donor = make_user("doador@example.com")
        self.buyer = make_user("comprador@example.com")
        self.items = [make_listed_item(self.donor, technician, admin) for _ in range(2)]

    def test_mesmo_comprador_nao_reserva_dois_itens_ao_mesmo_tempo(self):
        # Um pedido pendente por comprador impede prometer os mesmos pontos duas vezes (RN11).
        outcomes = run_concurrently(
            *[lambda item=item: services.create_order(self.buyer, item.pk) for item in self.items]
        )

        self.assertEqual(kinds(outcomes), [ERROR, OK])
        (refused,) = errors(outcomes)
        self.assertIsInstance(refused, ValidationError)
        self.assertEqual(
            Order.objects.filter(buyer=self.buyer, status=OrderStatus.AWAITING_PAYMENT).count(), 1
        )
        statuses = sorted(
            Item.objects.filter(pk__in=[item.pk for item in self.items]).values_list(
                "status", flat=True
            )
        )
        # Quem perdeu a disputa deixa o item disponível no catálogo.
        self.assertEqual(statuses, [ItemStatus.LISTED, ItemStatus.RESERVED])

    def test_duplo_clique_no_mesmo_item_cria_um_unico_pedido(self):
        item = self.items[0]

        outcomes = run_concurrently(
            lambda: services.create_order(self.buyer, item.pk),
            lambda: services.create_order(self.buyer, item.pk),
        )

        self.assertEqual(kinds(outcomes), [OK, OK], errors(outcomes))
        orders = [order for order, _ in values(outcomes)]
        self.assertEqual(orders[0].pk, orders[1].pk)
        self.assertEqual(sorted(created for _, created in values(outcomes)), [False, True])
        self.assertEqual(Order.objects.count(), 1)
        item.refresh_from_db()
        self.assertEqual(item.status, ItemStatus.RESERVED)
