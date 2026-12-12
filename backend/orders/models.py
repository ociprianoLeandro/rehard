from django.conf import settings
from django.db import models
from django.db.models import F, Q

from core.models import TimeStampedModel


class OrderStatus(models.TextChoices):
    AWAITING_PAYMENT = "AWAITING_PAYMENT", "Aguardando pagamento"
    PAID = "PAID", "Pago"
    EXPIRED = "EXPIRED", "Expirado"
    CANCELLED = "CANCELLED", "Cancelado"


class Order(TimeStampedModel):
    """Compra de um item do catálogo (RF19, RF20, UC04).

    Enquanto aguarda o Pix, o pedido é a própria reserva do item (RN18):
    `expires_at` marca o fim do prazo. Os pontos só são debitados quando o
    pagamento é confirmado.
    """

    buyer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="orders",
        verbose_name="comprador",
    )
    item = models.ForeignKey(
        "laboratory.Item",
        on_delete=models.PROTECT,
        related_name="orders",
        verbose_name="item",
    )
    status = models.CharField(
        "status",
        max_length=20,
        choices=OrderStatus.choices,
        default=OrderStatus.AWAITING_PAYMENT,
    )
    item_price = models.DecimalField(
        "preço do item (R$)",
        max_digits=10,
        decimal_places=2,
        help_text="Preço de venda no momento da compra.",
    )
    points_used = models.PositiveIntegerField("pontos usados", default=0)
    discount_amount = models.DecimalField(
        "desconto em pontos (R$)", max_digits=10, decimal_places=2, default=0
    )
    total = models.DecimalField("total a pagar (R$)", max_digits=10, decimal_places=2)
    expires_at = models.DateTimeField("reserva expira em")
    paid_at = models.DateTimeField("pago em", null=True, blank=True)
    pix_creation_started_at = models.DateTimeField(
        "tentativa de criação Pix iniciada em", null=True, blank=True, editable=False
    )

    class Meta:
        verbose_name = "pedido"
        verbose_name_plural = "pedidos"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "expires_at"], name="order_status_expires_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=OrderStatus.values), name="orders_order_status_valid"
            ),
            models.CheckConstraint(
                condition=Q(item_price__gt=0), name="orders_order_item_price_positive"
            ),
            models.CheckConstraint(
                condition=Q(discount_amount__gte=0) & Q(discount_amount__lte=F("item_price")),
                name="orders_order_discount_within_price",
            ),
            models.CheckConstraint(
                condition=Q(total=F("item_price") - F("discount_amount")),
                name="orders_order_total_consistent",
            ),
            # Desconto existe se, e somente se, pontos foram usados.
            models.CheckConstraint(
                condition=Q(points_used=0, discount_amount=0)
                | Q(points_used__gt=0, discount_amount__gt=0),
                name="orders_order_points_match_discount",
            ),
            models.CheckConstraint(
                condition=~Q(status=OrderStatus.PAID) | Q(paid_at__isnull=False),
                name="orders_order_paid_has_date",
            ),
            # Uma reserva ativa por item (RN18).
            models.UniqueConstraint(
                fields=["item"],
                condition=Q(status=OrderStatus.AWAITING_PAYMENT),
                name="orders_order_one_pending_per_item",
            ),
            # Um item físico só pode ser vendido uma vez.
            models.UniqueConstraint(
                fields=["item"],
                condition=Q(status=OrderStatus.PAID),
                name="orders_order_one_paid_per_item",
            ),
            # Decisão da equipe: um pedido pendente por comprador, para que os
            # mesmos pontos não sejam prometidos a duas compras (RN11, RN18).
            models.UniqueConstraint(
                fields=["buyer"],
                condition=Q(status=OrderStatus.AWAITING_PAYMENT),
                name="orders_order_one_pending_per_buyer",
            ),
        ]

    def __str__(self):
        return f"Pedido #{self.pk}: {self.item}"


class PaymentStatus(models.TextChoices):
    PENDING = "PENDING", "Pendente"
    CONFIRMED = "CONFIRMED", "Confirmado"
    EXPIRED = "EXPIRED", "Expirado"
    CANCELLED = "CANCELLED", "Cancelado"


class Payment(TimeStampedModel):
    """Cobrança Pix de um pedido, processada pelo provedor (RN17, RNF07).

    Nenhum dado bancário do comprador é armazenado.
    """

    order = models.ForeignKey(
        Order, on_delete=models.PROTECT, related_name="payments", verbose_name="pedido"
    )
    provider = models.CharField("provedor", max_length=30, default="asaas")
    external_id = models.CharField("identificador no provedor", max_length=100)
    status = models.CharField(
        "status", max_length=20, choices=PaymentStatus.choices, default=PaymentStatus.PENDING
    )
    amount = models.DecimalField("valor (R$)", max_digits=10, decimal_places=2)
    pix_copy_paste = models.TextField("Pix copia e cola", blank=True)
    pix_qr_code = models.TextField("QR Code (base64)", blank=True)
    expires_at = models.DateTimeField("cobrança expira em", null=True, blank=True)
    confirmed_at = models.DateTimeField("confirmado em", null=True, blank=True)

    class Meta:
        verbose_name = "pagamento"
        verbose_name_plural = "pagamentos"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=PaymentStatus.values), name="orders_payment_status_valid"
            ),
            models.CheckConstraint(
                condition=Q(amount__gt=0), name="orders_payment_amount_positive"
            ),
            models.CheckConstraint(
                condition=~Q(status=PaymentStatus.CONFIRMED) | Q(confirmed_at__isnull=False),
                name="orders_payment_confirmed_has_date",
            ),
            # A mesma cobrança (ou o mesmo webhook) não é registrada duas vezes.
            models.UniqueConstraint(
                fields=["provider", "external_id"],
                name="orders_payment_unique_external_id",
            ),
            models.UniqueConstraint(
                fields=["order"],
                condition=Q(status=PaymentStatus.CONFIRMED),
                name="orders_payment_one_confirmed_per_order",
            ),
        ]

    def __str__(self):
        return f"Pagamento {self.provider}:{self.external_id}"
