from django.contrib import admin

from core.admin_mixins import ReadOnlyAdmin, ReadOnlyInline

from .models import Order, Payment


class PaymentInline(ReadOnlyInline):
    model = Payment
    fields = ("provider", "external_id", "status", "amount", "created_at", "confirmed_at")
    readonly_fields = fields


@admin.register(Order)
class OrderAdmin(ReadOnlyAdmin):
    """Pedidos são criados e atualizados pelo fluxo de compra, não pelo painel."""

    list_display = ("id", "buyer", "item", "status", "total", "points_used", "pix_creation_started_at", "created_at")
    readonly_fields = ("pix_creation_started_at",)
    list_filter = ("status",)
    search_fields = ("id", "buyer__email")
    inlines = [PaymentInline]


@admin.register(Payment)
class PaymentAdmin(ReadOnlyAdmin):
    list_display = ("id", "order", "provider", "external_id", "status", "amount", "created_at")
    list_filter = ("status", "provider")
    search_fields = ("external_id", "order__id")
