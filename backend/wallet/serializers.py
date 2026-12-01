from rest_framework import serializers

from .models import PointTransaction


class PointTransactionSerializer(serializers.ModelSerializer):
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)

    class Meta:
        model = PointTransaction
        fields = (
            "id", "kind", "kind_label", "points", "balance_after",
            "description", "created_at", "donation_id", "order_id",
        )
        read_only_fields = fields
