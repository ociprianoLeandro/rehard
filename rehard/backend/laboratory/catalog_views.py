"""API pública do catálogo (RF17, RF18).

Qualquer visitante pode consultar, sem login. Só itens `No catálogo`
(`LISTED`) aparecem como disponíveis: reservados, vendidos, reciclados e
ainda não publicados ficam de fora. As fotos de itens ficam em
armazenamento privado e só são entregues por esta API, para itens publicados.
"""

from pathlib import Path

from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from rest_framework.generics import ListAPIView
from rest_framework.permissions import AllowAny
from rest_framework.views import APIView

from donations.registration import PHOTO_TYPES
from donations.views import DonationPagination

from .catalog_serializers import CatalogItemSerializer
from .models import Item, ItemPhoto, ItemStatus

# Itens à venda. É a única regra de "disponível para compra" do catálogo.
AVAILABLE_STATUSES = (ItemStatus.LISTED,)
# Fotos seguem visíveis enquanto a reserva (30 min) não vira venda ou expira.
PHOTO_VISIBLE_STATUSES = (ItemStatus.LISTED, ItemStatus.RESERVED)

PHOTO_CACHE_SECONDS = 300


class CatalogPagination(DonationPagination):
    page_size = 12
    page_size_query_param = "page_size"
    max_page_size = 48


def available_items():
    """Itens que o visitante pode comprar agora."""
    return (
        Item.objects.filter(status__in=AVAILABLE_STATUSES)
        .select_related("category")
        .prefetch_related("photos")
        .order_by("-created_at", "-id")
    )


class CatalogItemListView(ListAPIView):
    """GET /api/catalog/items/: itens disponíveis, mais recentes primeiro."""

    # Sem autenticação: a resposta não depende de sessão e não exige CSRF.
    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = CatalogItemSerializer
    pagination_class = CatalogPagination

    def get_queryset(self):
        return available_items()


class CatalogItemPhotoView(APIView):
    """GET /api/catalog/items/<item>/photos/<foto>/: foto de item publicado."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, item_id, photo_id):
        photo = get_object_or_404(
            ItemPhoto,
            pk=photo_id,
            item_id=item_id,
            item__status__in=PHOTO_VISIBLE_STATUSES,
        )
        try:
            file = photo.image.storage.open(photo.image.name, "rb")
        except FileNotFoundError as exc:
            raise Http404 from exc

        suffix = Path(photo.image.name).suffix.lower()
        _, content_type = PHOTO_TYPES.get(suffix, (None, "application/octet-stream"))
        download_suffix = suffix if suffix in PHOTO_TYPES else ""
        response = FileResponse(
            file,
            as_attachment=False,
            filename=f"item-{item_id}-foto-{photo_id}{download_suffix}",
            content_type=content_type,
        )
        response["X-Content-Type-Options"] = "nosniff"
        response["Cache-Control"] = f"public, max-age={PHOTO_CACHE_SECONDS}"
        return response
