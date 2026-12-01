from rest_framework import serializers

from .models import PointTransaction, PointTransactionKind, Wallet


class WalletSerializer(serializers.ModelSerializer):
    """Saldo da carteira do próprio usuário (RF15)."""

    class Meta:
        model = Wallet
        fields = ("balance", "updated_at")
        read_only_fields = fields


class PointTransactionSerializer(serializers.ModelSerializer):
    """Linha do extrato (RF16). `points` vem positivo; `signed_points` traz o sinal."""

    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    signed_points = serializers.SerializerMethodField()

    class Meta:
        model = PointTransaction
        fields = (
            "id",
            "kind",
            "kind_label",
            "points",
            "signed_points",
            "balance_after",
            "description",
            "donation",
            "order",
            "created_at",
        )
        read_only_fields = fields

    def get_signed_points(self, obj):
        return obj.points if obj.kind == PointTransactionKind.DONATION_CREDIT else -obj.points
