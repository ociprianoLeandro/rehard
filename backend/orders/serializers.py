from django.utils import timezone
from rest_framework import serializers

from laboratory.models import Item

from .models import Order, OrderStatus


class CheckoutItemSerializer(serializers.ModelSerializer):
    # Nunca expor a descrição livre e interna da triagem ao comprador (RNF09).
    description = serializers.SerializerMethodField()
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

    def get_description(self, item):
        return item.public_description or f"{item.category.name} recondicionado."

    def get_available(self, item):
        return item.status == "LISTED"


class PaymentPublicSerializer(serializers.Serializer):
    status = serializers.CharField(read_only=True)
    pix_copy_paste = serializers.CharField(read_only=True)
    pix_qr_code = serializers.CharField(read_only=True)
    expires_at = serializers.DateTimeField(read_only=True)


class OrderSerializer(serializers.ModelSerializer):
    payment = serializers.SerializerMethodField()

    def get_payment(self, order):
        payment = order.payments.order_by("-created_at").first()
        if payment is None:
            return None
        data = PaymentPublicSerializer(payment).data
        # Um QR Pix do provedor pode continuar válido mesmo depois que a
        # reserva local termina: não reexibir código pagável em pedido inativo.
        if order.status != OrderStatus.AWAITING_PAYMENT or order.expires_at <= timezone.now():
            data["pix_copy_paste"] = ""
            data["pix_qr_code"] = ""
        return data

    status_label = serializers.CharField(source="get_status_display", read_only=True)
    item = CheckoutItemSerializer(read_only=True)

    class Meta:
        model = Order
        fields = (
            "id", "item", "payment", "status", "status_label", "item_price", "points_used",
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
