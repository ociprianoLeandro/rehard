from django.contrib import admin


class ReadOnlyInline(admin.TabularInline):
    """Inline somente leitura, para históricos e registros de auditoria."""

    extra = 0
    can_delete = False
    show_change_link = False

    def has_add_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return False


class ReadOnlyAdmin(admin.ModelAdmin):
    """Admin somente leitura, para registros que não podem ser alterados."""

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
