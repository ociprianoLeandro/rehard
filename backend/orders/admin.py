from django.contrib import admin

from core.admin_mixins import ReadOnlyAdmin, ReadOnlyInline

from .models import Order, OrderStatus, Payment, PaymentStatus


class ReconciliationFilter(admin.SimpleListFilter):
    title = "conciliação Pix"
    parameter_name = "reconciliation"

    def lookups(self, request, model_admin):
        return (("required", "Recebido após liberação da reserva"),)

    def queryset(self, request, queryset):
        if self.value() == "required":
            return queryset.filter(status=PaymentStatus.CONFIRMED,
                                   order__status__in=[OrderStatus.EXPIRED, OrderStatus.CANCELLED])
        return queryset


class UncertainPixFilter(admin.SimpleListFilter):
    title = "criação Pix"
    parameter_name = "pix_creation"

    def lookups(self, request, model_admin):
        return (("uncertain", "Tentativa iniciada sem cobrança local"),)

    def queryset(self, request, queryset):
        if self.value() == "uncertain":
            return queryset.filter(pix_creation_started_at__isnull=False, payments__isnull=True)
        return queryset


class PaymentInline(ReadOnlyInline):
    model = Payment
    fields = ("provider", "external_id", "status", "amount", "created_at", "confirmed_at")
    readonly_fields = fields


@admin.register(Order)
class OrderAdmin(ReadOnlyAdmin):
    """Pedidos são criados e atualizados pelo fluxo de compra, não pelo painel."""

    list_display = ("id", "buyer", "item", "status", "total", "points_used", "pix_creation_started_at", "created_at")
    list_filter = ("status", UncertainPixFilter)
    readonly_fields = ("pix_creation_started_at",)
    search_fields = ("id", "buyer__email")
    inlines = [PaymentInline]


@admin.register(Payment)
class PaymentAdmin(ReadOnlyAdmin):
    list_display = ("id", "order", "provider", "external_id", "status", "amount", "requires_reconciliation", "created_at")
    list_filter = ("status", "provider", ReconciliationFilter)
    list_select_related = ("order",)

    @admin.display(boolean=True, description="Requer conciliação")
    def requires_reconciliation(self, obj):
        return (obj.status == PaymentStatus.CONFIRMED
                and obj.order.status in (OrderStatus.EXPIRED, OrderStatus.CANCELLED))
    search_fields = ("external_id", "order__id")
