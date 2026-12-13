from decimal import Decimal
from pathlib import Path

from django import forms
from django.contrib import admin, messages
from django.contrib.admin import helpers
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.http import Http404, HttpResponseNotAllowed
from django.shortcuts import redirect
from django.template.response import TemplateResponse
from django.urls import path, reverse
from django.utils.html import format_html

from accounts.models import Role
from core.admin_mixins import ReadOnlyInline

from .models import (
    Item,
    ItemPhoto,
    ItemStatus,
    ItemStatusHistory,
    RecyclingRecord,
    RepairUpdate,
    TechnicalReport,
)


@admin.register(TechnicalReport)
class TechnicalReportAdmin(admin.ModelAdmin):
    """Laudos só podem ser modificados pelo fluxo de triagem do técnico."""

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    list_display = ("donation", "technician", "created_at", "completed_at")
    search_fields = ("donation__id", "description")
    raw_id_fields = ("donation", "technician")


class ItemPhotoInline(admin.TabularInline):
    """Fotos imutáveis no Admin; criação/correção somente pela API do laboratório."""

    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    model = ItemPhoto
    extra = 0
    # O Admin tenta abrir a URL pública de um ImageField somente leitura.
    fields = ("stored_file", "created_at")
    readonly_fields = fields

    @admin.display(description="Arquivo armazenado")
    def stored_file(self, photo):
        return Path(photo.image.name).name if photo and photo.image else None


class ItemStatusHistoryInline(ReadOnlyInline):
    model = ItemStatusHistory
    fields = ("created_at", "from_status", "to_status", "changed_by", "note")
    readonly_fields = fields


class RepairUpdateInline(ReadOnlyInline):
    model = RepairUpdate
    fields = ("created_at", "technician", "note")
    readonly_fields = fields

class PublishItemForm(forms.Form):
    public_description = forms.CharField(
        label="Descrição pública aprovada (sem dados pessoais)",
        max_length=2000,
        widget=forms.Textarea(attrs={"rows": 3}),
    )
    public_report = forms.CharField(
        label="Resumo técnico público aprovado (sem dados pessoais)",
        max_length=5000,
        widget=forms.Textarea(attrs={"rows": 3}),
    )

    sale_price = forms.DecimalField(
        label="Preço de venda (R$)",
        max_digits=10,
        decimal_places=2,
        min_value=Decimal("0.01"),
    )
    justification = forms.CharField(
        label="Justificativa (obrigatória se o preço diferir do sugerido)",
        required=False,
        widget=forms.Textarea(attrs={"rows": 3}),
    )

@admin.register(Item)
class ItemAdmin(admin.ModelAdmin):
    """Edição individual bloqueada; apenas ação de publicação auditada."""

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        # A action "publish_item" usa a permissão geral no changelist.
        # Formulário de um item existente não pode burlar change_status().
        if obj is not None:
            return False
        return super().has_change_permission(request, obj)

    def has_delete_permission(self, request, obj=None):
        return False

    list_display = (
        "id",
        "category",
        "condition_level",
        "status",
        "report_summary",
        "repair_status",
        "suggested_price",
        "sale_price",
        "donation",
    )
    list_filter = ("status", "condition_level", "category")
    search_fields = ("id", "description", "donation__id")
    raw_id_fields = ("donation", "registered_by")
    # Status e preço de venda mudam apenas por Item.change_status(), que valida as regras.
    readonly_fields = (
        "status",
        "sale_price",
        "suggested_price",
        "data_wiped_at",
        "data_wipe_notes",
        "report_summary",
        "repair_status",
        "created_at",
        "updated_at",
    )
    inlines = [ItemPhotoInline, RepairUpdateInline, ItemStatusHistoryInline]
    actions = ["publish_item"]

    def get_queryset(self, request):
        return (
            super()
            .get_queryset(request)
            .select_related("category", "donation", "donation__technical_report")
            .prefetch_related("repair_updates")
        )

    @admin.display(description="Laudo técnico")
    def report_summary(self, item):
        report = getattr(item.donation, "technical_report", None)
        if not report:
            return "Sem laudo"
        status_label = "Concluído" if report.completed_at else "Registrado"
        snippet = report.description[:60]
        if len(report.description) > 60:
            snippet += "..."
        return f"{status_label}: {snippet}"

    @admin.display(description="Situação de reparo")
    def repair_status(self, item):
        updates = list(item.repair_updates.all())
        if item.status == ItemStatus.IN_REPAIR:
            return f"Em reparo ({updates[-1].note[:50]})" if updates else "Em reparo"
        if updates:
            return f"Concluído ({updates[-1].note[:50]})"
        return "Sem reparo"

    def get_actions(self, request):
        actions = super().get_actions(request)
        if getattr(request.user, "role", None) != Role.ADMIN:
            actions.pop("publish_item", None)
        return actions

    def get_list_display(self, request):
        fields = super().get_list_display(request)
        return (*fields, "publication_link") if "publish_item" in self.get_actions(request) else fields

    @admin.display(description="Publicação")
    def publication_link(self, item):
        if item.status != ItemStatus.IN_STOCK:
            return None
        return format_html(
            '<a class="rehard-table-action" href="{}">Revisar publicação</a>',
            reverse("admin:laboratory_item_publish", args=[item.pk]),
        )

    def get_urls(self):
        return [
            path(
                "<int:object_id>/publish/", self.admin_site.admin_view(self.publish_item_view),
                name="laboratory_item_publish",
            ),
            *super().get_urls(),
        ]

    def publish_item_view(self, request, object_id):
        if "publish_item" not in self.get_actions(request):
            raise PermissionDenied
        if request.method not in {"GET", "HEAD", "POST"}:
            return HttpResponseNotAllowed(["GET", "HEAD", "POST"])
        item = self.get_object(request, str(object_id))
        if item is None:
            raise Http404
        response = self._publication_form(request, item, direct=True)
        return response if response is not None else redirect("admin:laboratory_item_changelist")

    @admin.action(permissions=["change"], description="Definir preço e publicar no catálogo")
    def publish_item(self, request, queryset):
        if request.user.role != Role.ADMIN:
            self.message_user(request, "Somente administradores publicam itens.", messages.ERROR)
            return None
        if queryset.count() != 1:
            self.message_user(request, "Selecione um único item por vez.", messages.WARNING)
            return None

        return self._publication_form(request, queryset.get())

    def _publication_form(self, request, item, *, direct=False):
        if request.method == "POST" and (direct or "apply" in request.POST):
            form = PublishItemForm(request.POST)
            if form.is_valid():
                try:
                    with transaction.atomic():
                        item.public_description = form.cleaned_data["public_description"].strip()
                        item.public_report = form.cleaned_data["public_report"].strip()
                        item.save(update_fields=["public_description", "public_report", "updated_at"])
                        item.change_status(
                            ItemStatus.LISTED,
                            by=request.user,
                            sale_price=form.cleaned_data["sale_price"],
                            note=form.cleaned_data["justification"],
                        )
                except ValidationError as error:
                    form.add_error(None, error)
                else:
                    self.message_user(
                        request, f"Item #{item.pk} publicado no catálogo.", messages.SUCCESS
                    )
                    return None
        else:
            form = PublishItemForm(initial={"sale_price": item.suggested_price})

        context = {
            **self.admin_site.each_context(request),
            "title": "Definir preço e publicar",
            "item": item,
            "direct": direct,
            "photo_urls": [
                reverse("triage:item-photo", kwargs={"item_id": item.pk, "photo_id": photo_id})
                for photo_id in item.photos.values_list("pk", flat=True)
            ],
            "form": form,
            "action_checkbox_name": helpers.ACTION_CHECKBOX_NAME,
        }
        return TemplateResponse(request, "admin/laboratory/item/publish_item.html", context)

@admin.register(RecyclingRecord)
class RecyclingRecordAdmin(admin.ModelAdmin):
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    list_display = ("donation", "item", "technician", "recycled_at")
    raw_id_fields = ("donation", "item", "technician")
