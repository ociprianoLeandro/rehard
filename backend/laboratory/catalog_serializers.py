"""Serialização pública do catálogo de itens (RF17).

Expõe só o que o visitante precisa para escolher um produto. Dados internos
(preço sugerido, doação, apagamento de dados, histórico) nunca saem daqui.
"""

from django.urls import reverse
from rest_framework import serializers

from .models import Item, ItemStatus

NAME_MAX_LENGTH = 80


def item_name(description):
    """Nome de exibição derivado da descrição (o modelo não tem campo `name`).

    Usa a primeira linha preenchida da descrição e, se passar do limite,
    corta na última palavra inteira e acrescenta reticências.
    """
    lines = (line.strip() for line in (description or "").splitlines())
    first = next((line for line in lines if line), "")
    if len(first) <= NAME_MAX_LENGTH:
        return first
    cut = first[: NAME_MAX_LENGTH - 1].rsplit(" ", 1)[0] or first[: NAME_MAX_LENGTH - 1]
    return f"{cut.rstrip(' ,;:.-')}…"


class CatalogCategorySerializer(serializers.Serializer):
    slug = serializers.CharField(read_only=True)
    name = serializers.CharField(read_only=True)
    count = serializers.IntegerField(source="available_count", read_only=True)


def photo_url(item, photo):
    return reverse(
        "public_catalog:item-photo", kwargs={"item_id": item.pk, "photo_id": photo.pk}
    )


class CatalogItemSerializer(serializers.ModelSerializer):
    """Cartão do produto na listagem do catálogo."""

    name = serializers.SerializerMethodField()
    category = serializers.CharField(source="category.name", read_only=True)
    category_slug = serializers.CharField(source="category.slug", read_only=True)
    price = serializers.DecimalField(
        source="sale_price", max_digits=10, decimal_places=2, read_only=True
    )
    condition_level_label = serializers.CharField(
        source="get_condition_level_display", read_only=True
    )
    photo_url = serializers.SerializerMethodField()

    class Meta:
        model = Item
        fields = [
            "id",
            "name",
            "category",
            "category_slug",
            "price",
            "condition_level",
            "condition_level_label",
            "photo_url",
        ]
        read_only_fields = fields

    def get_name(self, item):
        return item_name(item.public_description or item.category.name)

    def get_photo_url(self, item):
        # `photos` vem de prefetch_related: `.all()` não gera nova consulta.
        photos = item.photos.all()
        if not photos:
            return None
        return photo_url(item, photos[0])


class CatalogItemDetailSerializer(CatalogItemSerializer):
    """Página do produto: descrição completa, laudo técnico e todas as fotos."""

    description = serializers.SerializerMethodField()

    def get_description(self, item):
        return item.public_description or f"{item.category.name} recondicionado."
    report = serializers.SerializerMethodField()
    photos = serializers.SerializerMethodField()
    available = serializers.SerializerMethodField()
    requires_data_wipe = serializers.BooleanField(
        source="category.requires_data_wipe", read_only=True
    )
    data_wiped = serializers.SerializerMethodField()

    class Meta(CatalogItemSerializer.Meta):
        fields = [
            *CatalogItemSerializer.Meta.fields,
            "description",
            "report",
            "photos",
            "available",
            "requires_data_wipe",
            "data_wiped",
        ]
        read_only_fields = fields

    def get_report(self, item):
        # O laudo é da doação de origem (RF10). Itens publicados sempre têm um.
        return item.public_report or "Resumo técnico público ainda não disponível."

    def get_photos(self, item):
        return [photo_url(item, photo) for photo in item.photos.all()]

    def get_available(self, item):
        return item.status == ItemStatus.LISTED

    def get_data_wiped(self, item):
        return item.data_wiped_at is not None
