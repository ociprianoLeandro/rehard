"""Isolated PostgreSQL fixtures and assertions for buyer browser scenarios."""

from datetime import timedelta
from decimal import Decimal
from secrets import token_hex, token_urlsafe

from django.core.management import CommandError
from django.db import transaction
from django.utils import timezone

from accounts.models import Role, User
from core.factories import make_donation, make_listed_item, make_user
from laboratory.models import Item
from orders.models import Order, OrderStatus, Payment
from wallet.models import PointTransaction, Wallet


@transaction.atomic
def buyer_fixture(payload):
    run = token_hex(6)

    def buyer(label, points):
        email = f"{label}-{run}@example.invalid"
        password = token_urlsafe(24)
        user = make_user(email, password=password)
        Wallet.for_user(user).credit_donation(
            make_donation(user), points, "Crédito inicial para QA de compras"
        )
        return {"email": email, "password": password}

    buyer_account = buyer("comprador", 1500)
    other_account = buyer("segundo-comprador", 80)
    donor = User.objects.create_user(f"doador-{run}@example.invalid", name="Doador QA")
    technician = User.objects.create_user(
        f"tecnico-{run}@example.invalid", name="Técnico QA", role=Role.TECHNICIAN
    )
    admin = User.objects.create_user(
        f"administrador-{run}@example.invalid", name="Administrador QA", role=Role.ADMIN
    )
    item = make_listed_item(donor, technician, admin, sale_price=Decimal("350.00"))
    name = f"Placa QA {run}"
    item.public_description = f"{name}\nPlaca de vídeo revisada para teste de compra."
    item.save(update_fields=["public_description", "updated_at"])

    return {"itemId": item.pk, "name": name, "buyer": buyer_account, "other": other_account}


def buyer_state(payload):
    item = Item.objects.get(pk=payload["itemId"])
    orders = []
    for order in Order.objects.filter(item=item).select_related("buyer").order_by("pk"):
        payment = order.payments.first()
        orders.append({
            "id": order.pk,
            "buyer": order.buyer.email,
            "status": order.status,
            "points": order.points_used,
            "total": str(order.total),
            "reservedSeconds": round((order.expires_at - order.created_at).total_seconds()),
            "paid": order.paid_at is not None,
            "paymentCount": order.payments.count(),
            "payment": {
                "id": payment.external_id,
                "status": payment.status,
                "amount": str(payment.amount),
                "confirmed": payment.confirmed_at is not None,
            } if payment else None,
            "debits": list(
                PointTransaction.objects.filter(order=order).values_list("points", flat=True)
            ),
        })
    return {
        "itemStatus": item.status,
        "orders": orders,
        "wallets": dict(Wallet.objects.filter(user__email__in=payload["emails"]).values_list(
            "user__email", "balance"
        )),
    }


@transaction.atomic
def buyer_expire(payload):
    """Move the clock deadline for one reserved fixture without changing its state."""
    order = Order.objects.get(pk=payload["orderId"], item_id=payload["itemId"])
    if order.status != OrderStatus.AWAITING_PAYMENT:
        raise CommandError("Only a pending QA order can be backdated.")
    expired_at = timezone.now() - timedelta(minutes=1)
    Order.objects.filter(pk=order.pk).update(expires_at=expired_at)
    Payment.objects.filter(order=order).update(expires_at=expired_at)
    return {"orderId": order.pk}


def dispatch(operation, payload):
    actions = {"fixture": buyer_fixture, "state": buyer_state, "expire": buyer_expire}
    if operation not in actions:
        raise CommandError(f"Ação de compra para QA desconhecida: {operation}")
    return actions[operation](payload)
