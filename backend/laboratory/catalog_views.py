"""API pública do catálogo (RF17, RF18).

Qualquer visitante pode consultar, sem login. Só itens `No catálogo`
(`LISTED`) aparecem como disponíveis: reservados, vendidos, reciclados e
ainda não publicados ficam de fora. As fotos de itens ficam em
armazenamento privado e só são entregues por esta API, para itens publicados.
"""

from pathlib import Path
from io import BytesIO
from PIL import Image, ImageOps

from django.db.models import Count, Q
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from rest_framework.generics import ListAPIView, RetrieveAPIView
from rest_framework.permissions import AllowAny
from rest_framework.views import APIView

from catalog.models import Category
from donations.registration import PHOTO_TYPES
from donations.views import DonationPagination

from .catalog_filters import apply_filters, parse_filters
from .catalog_serializers import (
    CatalogCategorySerializer,
    CatalogItemDetailSerializer,
    CatalogItemSerializer,
)
from .models import Item, ItemPhoto, ItemStatus

# Itens à venda. É a única regra de "disponível para compra" do catálogo.
AVAILABLE_STATUSES = (ItemStatus.LISTED,)
# Detalhe e fotos seguem visíveis enquanto a reserva (30 min) não vira venda ou
# expira: quem abriu o produto vê que ele está reservado, e não um erro.
PHOTO_VISIBLE_STATUSES = DETAIL_VISIBLE_STATUSES = (ItemStatus.LISTED, ItemStatus.RESERVED)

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
    """GET /api/catalog/items/: itens disponíveis, mais recentes primeiro.

    Aceita `q`, `category`, `condition`, `min_price` e `max_price`, que se
    combinam (ver `catalog_filters`).
    """

    # Sem autenticação: a resposta não depende de sessão e não exige CSRF.
    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = CatalogItemSerializer
    pagination_class = CatalogPagination

    def get_queryset(self):
        return apply_filters(available_items(), parse_filters(self.request.query_params))


class CatalogCategoryListView(ListAPIView):
    """GET /api/catalog/categories/: categorias com itens disponíveis agora."""

    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = CatalogCategorySerializer
    pagination_class = None

    def get_queryset(self):
        available = Q(items__status__in=AVAILABLE_STATUSES)
        return (
            Category.objects.filter(available)
            .annotate(available_count=Count("items", filter=available))
            .order_by("name")
        )


class CatalogItemDetailView(RetrieveAPIView):
    """GET /api/catalog/items/<item>/: detalhes de um item publicado.

    Item reservado responde 200 com `available: false`; vendido, reciclado
    ou ainda não publicado responde 404.
    """

    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = CatalogItemDetailSerializer

    def get_queryset(self):
        return (
            Item.objects.filter(status__in=DETAIL_VISIBLE_STATUSES)
            .select_related("category")
            .prefetch_related("photos")
        )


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
        # Nunca devolver EXIF/metadados brutos de imagens privadas ao visitante.
        fmt = PHOTO_TYPES.get(suffix, ("JPEG", "image/jpeg"))[0]
        try:
            with file, Image.open(file) as image:
                clean = ImageOps.exif_transpose(image)
                if fmt == "JPEG" and clean.mode not in ("RGB", "L"):
                    clean = clean.convert("RGB")
                safe_file = BytesIO()
                clean.save(safe_file, format=fmt)
                safe_file.seek(0)
        except (OSError, ValueError) as exc:
            raise Http404 from exc
        response = FileResponse(
            safe_file,
            as_attachment=False,
            filename=f"item-{item_id}-foto-{photo_id}{download_suffix}",
            content_type=content_type,
        )
        response["X-Content-Type-Options"] = "nosniff"
        response["Cache-Control"] = f"public, max-age={PHOTO_CACHE_SECONDS}"
        return response
