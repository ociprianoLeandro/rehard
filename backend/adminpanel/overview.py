"""Números da visão geral do administrador (RH-18).

Tudo é calculado a partir dos registros que a operação já grava: doações,
itens, pedidos, pagamentos e extrato de pontos. Nenhuma tabela nova.
"""

from datetime import timedelta
from decimal import Decimal

from django.db.models import Count, Exists, OuterRef, Q, Sum
from django.db.models.functions import TruncWeek
from django.utils import timezone

from donations.models import Donation, DonationStatus
from laboratory.models import Item, ItemStatus
from orders.models import Order, OrderStatus, Payment, PaymentStatus
from wallet.models import PointTransaction, PointTransactionKind

PERIOD_CHOICES = (7, 30, 90)
DEFAULT_PERIOD = 30
WEEKS = 8
LATEST_ORDERS = 5


def orders_to_check():
    """Pedidos que pedem conferência manual, os mesmos filtros do Django Admin.

    - Pix confirmado depois que a reserva expirou ou foi cancelada.
    - Criação de Pix iniciada sem cobrança registrada (resposta perdida do provedor).
    """
    late_payment = Payment.objects.filter(
        order=OuterRef("pk"),
        status=PaymentStatus.CONFIRMED,
    )
    any_payment = Payment.objects.filter(order=OuterRef("pk"))
    return Order.objects.annotate(
        late_payment=Exists(late_payment), has_payment=Exists(any_payment)
    ).filter(
        Q(late_payment=True, status__in=[OrderStatus.EXPIRED, OrderStatus.CANCELLED])
        | Q(pix_creation_started_at__isnull=False, has_payment=False)
    )


def _change(value, previous):
    """Variação percentual inteira; nula quando não há base de comparação."""
    if not previous:
        return None
    return round((Decimal(value) - Decimal(previous)) * 100 / Decimal(previous))


def _metric(value, previous):
    return {"value": value, "previous": previous, "change": _change(value, previous)}


def _money(value):
    return f"{(value or Decimal('0')).quantize(Decimal('0.01'))}"


def _window_values(start, end):
    paid = Order.objects.filter(status=OrderStatus.PAID, paid_at__gte=start, paid_at__lt=end)
    sales = paid.aggregate(total=Sum("total"), discount=Sum("discount_amount"))
    points = PointTransaction.objects.filter(created_at__gte=start, created_at__lt=end)
    return {
        "donations_received": Donation.objects.filter(
            received_at__gte=start, received_at__lt=end
        ).count(),
        "items_sold": paid.count(),
        "sales_total": sales["total"] or Decimal("0"),
        "discount_total": sales["discount"] or Decimal("0"),
        "points_credited": points.filter(kind=PointTransactionKind.DONATION_CREDIT).aggregate(
            total=Sum("points")
        )["total"] or 0,
        "points_used": points.filter(kind=PointTransactionKind.PURCHASE_DEBIT).aggregate(
            total=Sum("points")
        )["total"] or 0,
    }


def _weekly(now):
    """Últimas oito semanas (segunda a domingo, horário local), da mais antiga à atual."""
    local_now = timezone.localtime(now)
    this_monday = (local_now - timedelta(days=local_now.weekday())).replace(
        hour=0, minute=0, second=0, microsecond=0
    )
    weeks = [this_monday - timedelta(weeks=offset) for offset in range(WEEKS - 1, -1, -1)]
    start = weeks[0]

    received = dict(
        Donation.objects.filter(received_at__gte=start)
        .annotate(week=TruncWeek("received_at"))
        .values_list("week")
        .annotate(total=Count("id"))
        .values_list("week", "total")
    )
    sold = dict(
        Order.objects.filter(status=OrderStatus.PAID, paid_at__gte=start)
        .annotate(week=TruncWeek("paid_at"))
        .values_list("week")
        .annotate(total=Count("id"))
        .values_list("week", "total")
    )

    def by_date(counts):
        return {timezone.localtime(week).date(): total for week, total in counts.items()}

    received, sold = by_date(received), by_date(sold)
    return [
        {
            "week_start": week.date().isoformat(),
            "donations_received": received.get(week.date(), 0),
            "items_sold": sold.get(week.date(), 0),
        }
        for week in weeks
    ]


def _pipeline():
    donations = dict(
        Donation.objects.values_list("status").annotate(total=Count("id")).values_list(
            "status", "total"
        )
    )
    items = dict(
        Item.objects.values_list("status").annotate(total=Count("id")).values_list(
            "status", "total"
        )
    )
    return {
        "awaiting_delivery": donations.get(DonationStatus.REGISTERED, 0),
        "in_triage": donations.get(DonationStatus.RECEIVED, 0)
        + donations.get(DonationStatus.IN_TRIAGE, 0),
        "in_repair": items.get(ItemStatus.IN_REPAIR, 0),
        "in_stock": items.get(ItemStatus.IN_STOCK, 0),
        "listed": items.get(ItemStatus.LISTED, 0),
        "reserved": items.get(ItemStatus.RESERVED, 0),
        "sold": items.get(ItemStatus.SOLD, 0),
        "recycled": items.get(ItemStatus.RECYCLED, 0),
    }


def build_overview(days, now=None):
    now = now or timezone.now()
    start = now - timedelta(days=days)
    previous_start = start - timedelta(days=days)

    current = _window_values(start, now)
    previous = _window_values(previous_start, start)
    metrics = {key: _metric(current[key], previous[key]) for key in current}
    for key in ("sales_total", "discount_total"):
        metrics[key] = {
            "value": _money(current[key]),
            "previous": _money(previous[key]),
            "change": _change(current[key], previous[key]),
        }

    return {
        "period": {"days": days, "start": start.isoformat(), "end": now.isoformat()},
        "pending": {
            "to_publish": Item.objects.filter(status=ItemStatus.IN_STOCK).count(),
            "awaiting_payment": Order.objects.filter(
                status=OrderStatus.AWAITING_PAYMENT, expires_at__gt=now
            ).count(),
            "to_check": orders_to_check().count(),
        },
        "metrics": metrics,
        "weekly": _weekly(now),
        "pipeline": _pipeline(),
    }
