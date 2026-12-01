from rest_framework import serializers

from laboratory.models import Item

from .models import Order


class CheckoutItemSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    condition_level_label = serializers.CharField(
        source="get_condition_level_display", read_only=True
    )
    available = serializers.SerializerMethodField()

    class Meta:
        model = Item
        fields = (
            "id", "category_name", "description", "condition_level",
            "condition_level_label", "sale_price", "available",
        )
        read_only_fields = fields

    def get_available(self, item):
        return item.status == "LISTED"


class OrderSerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    item = CheckoutItemSerializer(read_only=True)

    class Meta:
        model = Order
        fields = (
            "id", "item", "status", "status_label", "item_price", "points_used",
            "discount_amount", "total", "expires_at", "paid_at", "created_at",
        )
        read_only_fields = fields


class OrderInputSerializer(serializers.Serializer):
    item = serializers.IntegerField(min_value=1)
    points = serializers.IntegerField(
        min_value=0,
        default=0,
        error_messages={"min_value": "Informe uma quantidade de pontos válida."},
    )
