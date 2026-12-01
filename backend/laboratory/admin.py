from pathlib import Path

from django import forms
from django.contrib import admin
from django.db import models

from core.admin_mixins import ReadOnlyInline

from .models import (
    Item,
    ItemPhoto,
    ItemStatusHistory,
    RecyclingRecord,
    RepairUpdate,
    TechnicalReport,
)


@admin.register(TechnicalReport)
class TechnicalReportAdmin(admin.ModelAdmin):
    list_display = ("donation", "technician", "created_at", "completed_at")
    search_fields = ("donation__id", "description")
    raw_id_fields = ("donation", "technician")


class ItemPhotoInline(admin.TabularInline):
    model = ItemPhoto
    extra = 0
    # O widget padrão tenta obter uma URL pública, que não existe para fotos privadas.
    formfield_overrides = {models.ImageField: {"widget": forms.FileInput}}
    readonly_fields = ("stored_file",)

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


@admin.register(Item)
class ItemAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "category",
        "condition_level",
        "status",
        "suggested_price",
        "sale_price",
        "donation",
    )
    list_filter = ("status", "condition_level", "category")
    search_fields = ("id", "description", "donation__id")
    raw_id_fields = ("donation", "registered_by")
    # Status e preço de venda mudam apenas por Item.change_status(), que valida as regras.
    readonly_fields = ("status", "sale_price", "created_at", "updated_at")
    inlines = [ItemPhotoInline, RepairUpdateInline, ItemStatusHistoryInline]


@admin.register(RecyclingRecord)
class RecyclingRecordAdmin(admin.ModelAdmin):
    list_display = ("donation", "item", "technician", "recycled_at")
    raw_id_fields = ("donation", "item", "technician")
