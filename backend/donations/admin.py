from django.contrib import admin

from core.admin_mixins import ReadOnlyInline

from .models import Donation, DonationPhoto, DonationStatusHistory


class DonationPhotoInline(admin.TabularInline):
    model = DonationPhoto
    extra = 0


class DonationStatusHistoryInline(ReadOnlyInline):
    model = DonationStatusHistory
    fields = ("created_at", "from_status", "to_status", "changed_by", "note")
    readonly_fields = fields


@admin.register(Donation)
class DonationAdmin(admin.ModelAdmin):
    list_display = ("id", "donor", "category", "status", "estimated_points", "created_at")
    list_filter = ("status", "category")
    search_fields = ("id", "donor__email", "donor__name", "description")
    raw_id_fields = ("donor",)
    # Status e recebimento mudam apenas por Donation.change_status(), que grava o histórico.
    readonly_fields = ("status", "received_at", "received_by", "created_at", "updated_at")
    inlines = [DonationPhotoInline, DonationStatusHistoryInline]
