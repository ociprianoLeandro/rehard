from pathlib import Path

from django import forms
from django.contrib import admin
from django.db import models

from core.admin_mixins import ReadOnlyInline

from .models import Donation, DonationPhoto, DonationStatusHistory


class DonationPhotoInline(admin.TabularInline):
    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    model = DonationPhoto
    extra = 0
    # O widget padrão tenta obter uma URL pública para o arquivo já salvo.
    formfield_overrides = {models.ImageField: {"widget": forms.FileInput}}
    readonly_fields = ("stored_file",)

    @admin.display(description="Arquivo armazenado")
    def stored_file(self, photo):
        return Path(photo.image.name).name if photo and photo.image else None


class DonationStatusHistoryInline(ReadOnlyInline):
    model = DonationStatusHistory
    fields = ("created_at", "from_status", "to_status", "changed_by", "note")
    readonly_fields = fields


@admin.register(Donation)
class DonationAdmin(admin.ModelAdmin):
    """Doação e aceite são registrados pelo usuário; status muda pelo domínio."""

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    list_display = ("id", "donor", "category", "status", "estimated_points", "created_at")
    list_filter = ("status", "category")
    search_fields = ("id", "donor__email", "donor__name", "description")
    raw_id_fields = ("donor",)
    # Status e recebimento mudam apenas por Donation.change_status(), que grava o histórico.
    readonly_fields = ("status", "received_at", "received_by", "created_at", "updated_at")
    inlines = [DonationPhotoInline, DonationStatusHistoryInline]
