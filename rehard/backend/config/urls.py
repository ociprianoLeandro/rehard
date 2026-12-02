from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path


def health_check(request):
    return JsonResponse({
        "status": "ok",
        "service": "rehard-api"
    })


urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/", health_check),
    path("api/auth/", include("accounts.urls")),
    path("api/donations/", include("donations.urls")),
    path("api/wallet/", include("wallet.urls")),
    path("api/orders/", include("orders.urls")),
    path("api/catalog/", include("laboratory.catalog_urls")),
    path("api/laboratory/", include("laboratory.triage_urls")),
    path("api/laboratory/", include("laboratory.urls")),
]
