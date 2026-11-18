from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models, transaction
from django.db.models import Q


class Wallet(models.Model):
    """Carteira de pontos do usuário (RF15).

    `balance` é um cache da soma do extrato, atualizado na mesma transação
    de cada movimentação. Pontos não são transferíveis nem convertíveis em
    dinheiro (RN09); por isso não existe operação de transferência.
    """

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="wallet",
        verbose_name="usuário",
    )
    balance = models.IntegerField("saldo (pontos)", default=0)
    updated_at = models.DateTimeField("atualizada em", auto_now=True)

    class Meta:
        verbose_name = "carteira"
        verbose_name_plural = "carteiras"
        constraints = [
            # RN11: o saldo nunca fica negativo.
            models.CheckConstraint(
                condition=Q(balance__gte=0), name="wallet_wallet_balance_non_negative"
            ),
        ]

    def __str__(self):
        return f"Carteira de {self.user}"

    @classmethod
    def for_user(cls, user):
        wallet, _ = cls.objects.get_or_create(user=user)
        return wallet

    def credit_donation(self, donation, points, description=""):
        """Crédito da triagem concluída (RF14). Um por doação."""
        return self._apply(
            PointTransactionKind.DONATION_CREDIT, points, description, donation=donation
        )

    def debit_order(self, order, points, description=""):
        """Débito dos pontos usados em uma compra confirmada (RF20, RN18)."""
        return self._apply(PointTransactionKind.PURCHASE_DEBIT, points, description, order=order)

    @transaction.atomic
    def _apply(self, kind, points, description, **source):
        if points <= 0:
            raise ValidationError("A movimentação deve ter ao menos 1 ponto.", code="invalid_points")

        # Bloqueia a carteira para que movimentações simultâneas não leiam o mesmo saldo.
        wallet = Wallet.objects.select_for_update().get(pk=self.pk)
        delta = points if kind == PointTransactionKind.DONATION_CREDIT else -points
        new_balance = wallet.balance + delta
        if new_balance < 0:
            raise ValidationError("Saldo de pontos insuficiente.", code="insufficient_balance")

        wallet.balance = new_balance
        wallet.save(update_fields=["balance", "updated_at"])
        movement = PointTransaction.objects.create(
            wallet=wallet,
            kind=kind,
            points=points,
            balance_after=new_balance,
            description=description,
            **source,
        )
        self.balance = new_balance
        return movement


class PointTransactionKind(models.TextChoices):
    DONATION_CREDIT = "DONATION_CREDIT", "Crédito por doação"
    PURCHASE_DEBIT = "PURCHASE_DEBIT", "Débito em compra"


class PointTransaction(models.Model):
    """Movimentação do extrato de pontos (RF16).

    Imutável (RN16, RNF08): o model recusa alterações e um trigger no
    PostgreSQL bloqueia UPDATE e DELETE, inclusive por SQL direto.
    """

    wallet = models.ForeignKey(
        Wallet, on_delete=models.PROTECT, related_name="transactions", verbose_name="carteira"
    )
    kind = models.CharField("tipo", max_length=20, choices=PointTransactionKind.choices)
    points = models.PositiveIntegerField("pontos")
    balance_after = models.IntegerField("saldo após a movimentação")
    donation = models.ForeignKey(
        "donations.Donation",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="point_transactions",
        verbose_name="doação",
    )
    order = models.ForeignKey(
        "orders.Order",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="point_transactions",
        verbose_name="pedido",
    )
    description = models.CharField("descrição", max_length=255, blank=True)
    created_at = models.DateTimeField("data", auto_now_add=True)

    class Meta:
        verbose_name = "movimentação de pontos"
        verbose_name_plural = "movimentações de pontos"
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(kind__in=PointTransactionKind.values),
                name="wallet_pointtransaction_kind_valid",
            ),
            models.CheckConstraint(
                condition=Q(points__gt=0), name="wallet_pointtransaction_points_positive"
            ),
            models.CheckConstraint(
                condition=Q(balance_after__gte=0),
                name="wallet_pointtransaction_balance_non_negative",
            ),
            # Crédito vem de uma doação; débito, de um pedido.
            models.CheckConstraint(
                condition=Q(
                    kind=PointTransactionKind.DONATION_CREDIT,
                    donation__isnull=False,
                    order__isnull=True,
                )
                | Q(
                    kind=PointTransactionKind.PURCHASE_DEBIT,
                    order__isnull=False,
                    donation__isnull=True,
                ),
                name="wallet_pointtransaction_source_matches_kind",
            ),
            # RN07/RN08: uma doação gera um único crédito.
            models.UniqueConstraint(
                fields=["donation"],
                condition=Q(kind=PointTransactionKind.DONATION_CREDIT),
                name="wallet_pointtransaction_one_credit_per_donation",
            ),
            models.UniqueConstraint(
                fields=["order"],
                condition=Q(kind=PointTransactionKind.PURCHASE_DEBIT),
                name="wallet_pointtransaction_one_debit_per_order",
            ),
        ]

    def __str__(self):
        sign = "+" if self.kind == PointTransactionKind.DONATION_CREDIT else "−"
        return f"{sign}{self.points} pontos ({self.get_kind_display()})"

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValidationError("Movimentações de pontos não podem ser alteradas (RN16).")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError("Movimentações de pontos não podem ser removidas (RN16).")
