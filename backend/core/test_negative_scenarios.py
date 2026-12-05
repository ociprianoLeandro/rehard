"""Cenários negativos do MVP que ainda não tinham cobertura exaustiva (RH-13).

Os testes de cada app já validam casos isolados de status inválido, usuário
sem permissão, fotos privadas, pontos insuficientes e compra concorrente
(ver `docs/cenarios-negativos.md`). Aqui ficam as verificações sistemáticas:

- toda transição de status fora da tabela é recusada e não deixa rastro
  (doação, item e cancelamento de pedido);
- a confirmação de pagamento e o pedido pago exigem data, travas do banco que
  sustentam a idempotência do webhook quando a RH-12 for integrada.
"""

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.utils import timezone

from core.factories import (
    make_admin,
    make_donation,
    make_listed_item,
    make_order,
    make_technician,
    make_user,
)
from donations.models import DONATION_TRANSITIONS, Donation, DonationStatus
from laboratory.models import ITEM_TRANSITIONS, Item, ItemStatus
from orders import services
from orders.models import Order, OrderStatus, Payment, PaymentStatus

# Caminho válido a partir de "Cadastrada" até cada status da doação.
DONATION_PATHS = {
    DonationStatus.REGISTERED: [],
    DonationStatus.RECEIVED: [DonationStatus.RECEIVED],
    DonationStatus.IN_TRIAGE: [DonationStatus.RECEIVED, DonationStatus.IN_TRIAGE],
    DonationStatus.COMPLETED: [
        DonationStatus.RECEIVED,
        DonationStatus.IN_TRIAGE,
        DonationStatus.COMPLETED,
    ],
    DonationStatus.RECYCLED: [
        DonationStatus.RECEIVED,
        DonationStatus.IN_TRIAGE,
        DonationStatus.RECYCLED,
    ],
    DonationStatus.CANCELLED: [DonationStatus.CANCELLED],
}


class DonationTransitionMatrixTests(TestCase):
    """Seção 6.3.1: só as transições da tabela são aceitas."""

    @classmethod
    def setUpTestData(cls):
        cls.technician = make_technician()
        cls.donor = make_user("doador@example.com")

    def donation_in(self, status):
        donation = make_donation(self.donor)
        for step in DONATION_PATHS[status]:
            donation.change_status(step, by=self.technician)
        self.assertEqual(donation.status, status)
        return donation

    def test_todo_status_tem_caminho_de_teste(self):
        self.assertEqual(set(DONATION_PATHS), set(DonationStatus.values))

    def test_transicoes_fora_da_tabela_sao_recusadas_sem_deixar_rastro(self):
        tested = 0
        for current in DonationStatus.values:
            allowed = DONATION_TRANSITIONS.get(current, frozenset())
            for new in DonationStatus.values:
                if new in allowed:
                    continue
                with self.subTest(de=current, para=new):
                    donation = self.donation_in(current)
                    history = donation.status_history.count()

                    with self.assertRaises(ValidationError) as raised:
                        donation.change_status(new, by=self.technician)

                    self.assertEqual(raised.exception.code, "invalid_transition")
                    donation = Donation.objects.get(pk=donation.pk)
                    self.assertEqual(donation.status, current)
                    self.assertEqual(donation.status_history.count(), history)
                tested += 1
        self.assertGreater(tested, 20)  # evita varredura vazia

    def test_transicoes_da_tabela_sao_aceitas(self):  # controle: a recusa acima não é cega
        for current, allowed in DONATION_TRANSITIONS.items():
            for new in allowed:
                with self.subTest(de=current, para=new):
                    donation = self.donation_in(current)

                    donation.change_status(new, by=self.technician)

                    self.assertEqual(Donation.objects.get(pk=donation.pk).status, new)


class ItemTransitionMatrixTests(TestCase):
    """Seção 6.3.2: só as transições da tabela são aceitas."""

    @classmethod
    def setUpTestData(cls):
        cls.technician = make_technician()
        cls.admin = make_admin()
        cls.donor = make_user("doador@example.com")

    def setUp(self):
        # Publicado (tem preço de venda), então qualquer status satisfaz as
        # constraints do banco ao ser forçado diretamente abaixo.
        self.item = make_listed_item(self.donor, self.technician, self.admin)

    def force_status(self, status):
        # `update()` pula `change_status()` de propósito: o objetivo é partir de
        # cada status, inclusive dos que exigem um caminho longo para chegar.
        Item.objects.filter(pk=self.item.pk).update(status=status)
        self.item.refresh_from_db()

    def test_transicoes_fora_da_tabela_sao_recusadas_sem_deixar_rastro(self):
        tested = 0
        for current in ItemStatus.values:
            allowed = ITEM_TRANSITIONS.get(current, frozenset())
            for new in ItemStatus.values:
                if new in allowed:
                    continue
                with self.subTest(de=current, para=new):
                    self.force_status(current)
                    history = self.item.status_history.count()

                    with self.assertRaises(ValidationError) as raised:
                        self.item.change_status(new, by=self.admin)

                    self.assertEqual(raised.exception.code, "invalid_transition")
                    self.item.refresh_from_db()
                    self.assertEqual(self.item.status, current)
                    self.assertEqual(self.item.status_history.count(), history)
                tested += 1
        self.assertGreater(tested, 30)  # evita varredura vazia

    def test_status_finais_nao_tem_saida(self):
        for final in (ItemStatus.SOLD, ItemStatus.RECYCLED):
            with self.subTest(status=final):
                self.assertNotIn(final, ITEM_TRANSITIONS)


class OrderCancelMatrixTests(TestCase):
    """Só pedido aguardando pagamento pode ser cancelado (RN18)."""

    @classmethod
    def setUpTestData(cls):
        cls.technician = make_technician()
        cls.admin = make_admin()
        cls.donor = make_user("doador@example.com")
        cls.buyer = make_user("comprador@example.com")

    def test_pedido_que_nao_aguarda_pagamento_nao_e_cancelado(self):
        closed = {
            OrderStatus.PAID: {"paid_at": timezone.now()},
            OrderStatus.EXPIRED: {},
            OrderStatus.CANCELLED: {},
        }
        self.assertEqual(
            set(closed) | {OrderStatus.AWAITING_PAYMENT}, set(OrderStatus.values)
        )

        for status, fields in closed.items():
            with self.subTest(status=status):
                item = make_listed_item(self.donor, self.technician, self.admin)
                order = make_order(self.buyer, item, status=status, **fields)

                with self.assertRaises(ValidationError) as raised:
                    services.cancel_order(order, by=self.buyer)

                self.assertEqual(raised.exception.code, "not_pending")
                order.refresh_from_db()
                item.refresh_from_db()
                self.assertEqual(order.status, status)
                self.assertEqual(item.status, ItemStatus.LISTED)

    def test_pedido_aguardando_pagamento_e_cancelado(self):  # controle
        item = make_listed_item(self.donor, self.technician, self.admin)
        order = make_order(self.buyer, item)

        services.cancel_order(order, by=self.buyer)

        self.assertEqual(Order.objects.get(pk=order.pk).status, OrderStatus.CANCELLED)


class PaidRecordsRequireDateTests(TestCase):
    """Pedido pago e pagamento confirmado sempre carregam a data da confirmação.

    O webhook do provedor (RH-12) deve gravar as duas datas ao confirmar; o
    banco recusa o registro incompleto, mesmo por SQL direto.
    """

    def setUp(self):
        item = make_listed_item(
            make_user("doador@example.com"), make_technician(), make_admin()
        )
        self.buyer = make_user("comprador@example.com")
        self.item = item

    def test_pedido_pago_sem_data_e_recusado(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            make_order(self.buyer, self.item, status=OrderStatus.PAID)

    def test_pagamento_confirmado_sem_data_e_recusado(self):
        order = make_order(self.buyer, self.item)

        with self.assertRaises(IntegrityError), transaction.atomic():
            Payment.objects.create(
                order=order,
                external_id="pay_sem_data",
                amount=order.total,
                status=PaymentStatus.CONFIRMED,
            )

    def test_pagamento_confirmado_com_data_e_aceito(self):  # controle
        order = make_order(self.buyer, self.item)

        payment = Payment.objects.create(
            order=order,
            external_id="pay_com_data",
            amount=order.total,
            status=PaymentStatus.CONFIRMED,
            confirmed_at=timezone.now(),
        )

        self.assertEqual(payment.status, PaymentStatus.CONFIRMED)
