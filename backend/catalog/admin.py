from django.contrib import admin

from accounts.models import Role

from .models import Category, PointsPolicy, ReferenceValue


def _is_admin(user):
    return getattr(user, "role", None) == Role.ADMIN


class ReferenceValueInline(admin.TabularInline):
    model = ReferenceValue
    extra = 0
    fields = ("value", "valid_from", "created_by", "created_at")
    readonly_fields = ("created_by", "created_at")
    ordering = ("-valid_from",)
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return _is_admin(request.user)

    def has_change_permission(self, request, obj=None):
        return False


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "requires_data_wipe", "is_active")
    list_filter = ("requires_data_wipe", "is_active")
    search_fields = ("name",)
    prepopulated_fields = {"slug": ("name",)}
    inlines = [ReferenceValueInline]

    def has_add_permission(self, request):
        return _is_admin(request.user)

    def has_change_permission(self, request, obj=None):
        return _is_admin(request.user)

    def has_delete_permission(self, request, obj=None):
        return _is_admin(request.user)

    def save_formset(self, request, form, formset, change):
        instances = formset.save(commit=False)
        for instance in instances:
            if isinstance(instance, ReferenceValue) and not instance.created_by_id:
                instance.created_by = request.user
            instance.save()
        formset.save_m2m()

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
