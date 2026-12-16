from django.contrib import admin

from core.admin_mixins import ReadOnlyAdmin, ReadOnlyInline

from .models import PointTransaction, Wallet


class PointTransactionInline(ReadOnlyInline):
    model = PointTransaction
    fields = ("created_at", "kind", "points", "balance_after", "donation", "order", "description")
    readonly_fields = fields


@admin.register(Wallet)
class WalletAdmin(ReadOnlyAdmin):
    """Saldo e extrato mudam apenas por Wallet.credit_donation() e debit_order()."""

    list_display = ("user", "balance", "updated_at")
    search_fields = ("user__email", "user__name")
    inlines = [PointTransactionInline]


@admin.register(PointTransaction)
class PointTransactionAdmin(ReadOnlyAdmin):
    list_display = ("created_at", "wallet", "kind", "points", "balance_after")
    list_filter = ("kind",)
    search_fields = ("wallet__user__email",)
