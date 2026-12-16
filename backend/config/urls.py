from django.contrib import admin
from django.http import JsonResponse
from django.db import DatabaseError, connections
from django.urls import include, path


def health_check(request):
    return JsonResponse({
        "status": "ok",
        "service": "rehard-api"
    })


def readiness_check(request):
    """Prontidão: aplicação e conexão PostgreSQL disponíveis, sem expor detalhes."""
    try:
        with connections["default"].cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
    except (DatabaseError, OSError):
        return JsonResponse({"status": "unavailable", "service": "rehard-api"}, status=503)
    return JsonResponse({"status": "ok", "service": "rehard-api"})


admin.site.site_header = "reHard · Administração"
admin.site.site_title = "reHard Lab"
admin.site.index_title = "Gestão de equipamentos e operações"
admin.site.site_url = "/"

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/", health_check),
    path("api/ready/", readiness_check),
    path("api/auth/", include("accounts.urls")),
    path("api/admin/", include("adminpanel.urls")),
    path("api/donations/", include("donations.urls")),
    path("api/wallet/", include("wallet.urls")),
    path("api/orders/", include("orders.urls")),
    path("api/catalog/", include("laboratory.catalog_urls")),
    path("api/laboratory/", include("laboratory.triage_urls")),
    path("api/laboratory/", include("laboratory.urls")),
]
