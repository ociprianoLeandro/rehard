"""Checkout de um item com reserva e desconto em pontos (RF20, RN09–RN11, RN18, UC04).

Regras:
- 1 ponto vale `PointsPolicy.point_value` (R$ 0,10) e o desconto não passa de
  `max_discount_rate` (30%) do preço de venda nem do saldo disponível (RN10, RN11).
- O pedido aguardando pagamento é a própria reserva do item, por
  `reservation_minutes` (30 min, RN18). Enquanto isso, os pontos do pedido ficam
  comprometidos: entram no cálculo do saldo disponível, mas não são debitados.
  O débito definitivo acontece só na confirmação do pagamento (RH-12).
- Pedido expirado ou cancelado devolve o item ao catálogo e libera os pontos.

Ordem de bloqueio: sempre o item antes do pedido, para evitar deadlock entre
criação, cancelamento e expiração.
"""

from dataclasses import dataclass
from datetime import timedelta
from decimal import ROUND_DOWN, Decimal

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import Sum
from django.utils import timezone

from catalog.models import PointsPolicy
from laboratory.models import Item, ItemStatus

from .models import Order, OrderStatus

CENT = Decimal("0.01")
PUBLIC_ITEM_STATUSES = (ItemStatus.LISTED, ItemStatus.RESERVED, ItemStatus.SOLD)


@dataclass(frozen=True)
class PointsQuote:
    balance: int
    committed: int
    available: int
    max_points: int
    point_value: Decimal
    max_discount_rate: Decimal


def current_policy():
    policy = PointsPolicy.current()
    if policy is None:
        raise ValidationError("Não há política de pontos vigente.", code="points_policy_missing")
    return policy


def wallet_balance(user):
    # O app wallet depende de orders (extrato aponta para pedido); por isso a
    # leitura do saldo é feita aqui com import tardio, sem relação entre models.
    from wallet.models import Wallet

    return Wallet.objects.filter(user=user).values_list("balance", flat=True).first() or 0


def committed_points(user):
    """Pontos prometidos a pedidos ainda válidos e não pagos."""
    total = Order.objects.filter(
        buyer=user, status=OrderStatus.AWAITING_PAYMENT, expires_at__gt=timezone.now()
    ).aggregate(total=Sum("points_used"))["total"]
    return total or 0


def points_quote(user, price, policy):
    balance = wallet_balance(user)
    committed = committed_points(user)
    available = max(balance - committed, 0)
    max_discount = (Decimal(price) * policy.max_discount_rate).quantize(CENT, rounding=ROUND_DOWN)
    by_limit = int(max_discount / policy.point_value)
    return PointsQuote(
        balance=balance,
        committed=committed,
        available=available,
        max_points=min(by_limit, available),
        point_value=policy.point_value,
        max_discount_rate=policy.max_discount_rate,
    )


def discount_for(points, policy):
    return (Decimal(points) * policy.point_value).quantize(CENT)


def _release(order, status, *, by, note):
    """Fecha um pedido não pago e devolve o item ao catálogo. Chamar com item e pedido bloqueados."""
    order.status = status
    order.save(update_fields=["status", "updated_at"])
    item = order.item
    if item.status == ItemStatus.RESERVED:
        item.change_status(ItemStatus.LISTED, by=by, note=note)


def _lock(order_id):
    """Bloqueia item e pedido, nessa ordem. Devolve o pedido atualizado."""
    item_id = Order.objects.values_list("item_id", flat=True).get(pk=order_id)
    Item.objects.select_for_update(of=("self",)).get(pk=item_id)
    return Order.objects.select_for_update(of=("self",)).select_related("item").get(pk=order_id)


def expire_stale_orders(queryset=None):
    """Expira pedidos cujo prazo de reserva acabou (RN18). Devolve quantos foram expirados.

    É chamada antes de cada operação de pedido e pelo comando `expire_orders`.
    """
    orders = queryset if queryset is not None else Order.objects.all()
    stale = orders.filter(
        status=OrderStatus.AWAITING_PAYMENT, expires_at__lte=timezone.now()
    ).values_list("pk", flat=True)
    expired = 0
    for order_id in list(stale):
        with transaction.atomic():
            order = _lock(order_id)
            if order.status == OrderStatus.AWAITING_PAYMENT and order.expires_at <= timezone.now():
                _release(
                    order,
                    OrderStatus.EXPIRED,
                    by=None,
                    note=f"Reserva do pedido #{order.pk} expirada sem pagamento.",
                )
                expired += 1
    return expired


def create_order(buyer, item_id, points=0):
    """Reserva o item para o comprador e cria o pedido. Devolve (pedido, criado).

    Repetir o pedido do mesmo item enquanto ele aguarda pagamento devolve o
    pedido existente, sem criar outra reserva.
    """
    if points < 0:
        raise ValidationError({"points": "Informe uma quantidade de pontos válida."})

    expire_stale_orders(Order.objects.filter(item_id=item_id) | Order.objects.filter(buyer=buyer))
    try:
        with transaction.atomic():
            item = Item.objects.select_for_update(of=("self",)).filter(pk=item_id).first()
            if item is None or item.status not in PUBLIC_ITEM_STATUSES:
                raise ValidationError("Item não encontrado no catálogo.", code="not_found")

            pending = Order.objects.filter(
                buyer=buyer, status=OrderStatus.AWAITING_PAYMENT
            ).first()
            if pending is not None:
                if pending.item_id == item.pk:
                    return pending, False
                raise ValidationError(
                    f"Você já tem o pedido #{pending.pk} aguardando pagamento. "
                    "Pague ou cancele esse pedido antes de iniciar outra compra.",
                    code="pending_order",
                )
            if item.status != ItemStatus.LISTED:
                raise ValidationError(
                    "Este item está reservado ou já foi vendido.", code="item_unavailable"
                )

            policy = current_policy()
            quote = points_quote(buyer, item.sale_price, policy)
            if points > quote.max_points:
                limit = int(policy.max_discount_rate * 100)
                raise ValidationError({
                    "points": (
                        f"Você pode usar no máximo {quote.max_points} pontos nesta compra "
                        f"(limite de {limit}% do preço e saldo disponível de {quote.available})."
                    )
                })

            discount = discount_for(points, policy)
            order = Order.objects.create(
                buyer=buyer,
                item=item,
                item_price=item.sale_price,
                points_used=points,
                discount_amount=discount,
                total=item.sale_price - discount,
                expires_at=timezone.now() + timedelta(minutes=policy.reservation_minutes),
            )
            item.change_status(
                ItemStatus.RESERVED, by=buyer, note=f"Reservado pelo pedido #{order.pk}."
            )
            return order, True
    except IntegrityError as exc:
        # Duas requisições simultâneas passaram pela checagem; o banco barrou a segunda.
        raise ValidationError(
            "Não foi possível reservar: já existe um pedido em andamento para este item ou "
            "para a sua conta.",
            code="conflict",
        ) from exc


def cancel_order(order, *, by):
    """Cancela um pedido aguardando pagamento e libera item e pontos."""
    with transaction.atomic():
        order = _lock(order.pk)
        if order.status != OrderStatus.AWAITING_PAYMENT:
            raise ValidationError(
                "Somente pedidos aguardando pagamento podem ser cancelados.", code="not_pending"
            )
        _release(order, OrderStatus.CANCELLED, by=by, note=f"Pedido #{order.pk} cancelado pelo comprador.")
    return order
