from django.contrib import admin

from .models import Category, PointsPolicy, ReferenceValue


class ReferenceValueInline(admin.TabularInline):
    model = ReferenceValue
    extra = 0
    fields = ("value", "valid_from", "created_by", "created_at")
    readonly_fields = ("created_by", "created_at")
    ordering = ("-valid_from",)


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "requires_data_wipe", "is_active")
    list_filter = ("requires_data_wipe", "is_active")
    search_fields = ("name",)
    prepopulated_fields = {"slug": ("name",)}
    inlines = [ReferenceValueInline]


@admin.register(PointsPolicy)
class PointsPolicyAdmin(admin.ModelAdmin):
    list_display = (
        "valid_from",
        "base_points",
        "point_value",
        "max_discount_rate",
        "rate_a",
        "rate_b",
        "rate_c",
        "rate_d",
        "reservation_minutes",
    )
    readonly_fields = ("created_by", "created_at")
