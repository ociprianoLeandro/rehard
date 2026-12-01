"""Serialização pública do catálogo de itens (RF17).

Expõe só o que o visitante precisa para escolher um produto. Dados internos
(preço sugerido, doação, apagamento de dados, histórico) nunca saem daqui.
"""

from django.urls import reverse
from rest_framework import serializers

from .models import Item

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
        return item_name(item.description)

    def get_photo_url(self, item):
        # `photos` vem de prefetch_related: `.all()` não gera nova consulta.
        photos = item.photos.all()
        if not photos:
            return None
        return reverse(
            "public_catalog:item-photo",
            kwargs={"item_id": item.pk, "photo_id": photos[0].pk},
        )
