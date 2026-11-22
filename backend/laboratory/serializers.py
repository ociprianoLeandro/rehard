from django.utils import timezone
from rest_framework import serializers

from .models import Item, ItemStatusHistory, RecyclingRecord, RepairUpdate


class RepairUpdateSerializer(serializers.ModelSerializer):
    technician_name = serializers.CharField(source="technician.name", read_only=True)

    class Meta:
        model = RepairUpdate
        fields = ["id", "technician_name", "note", "created_at"]
        read_only_fields = fields


class RecyclingRecordSerializer(serializers.ModelSerializer):
    technician_name = serializers.CharField(source="technician.name", read_only=True)

    class Meta:
        model = RecyclingRecord
        fields = [
            "id",
            "donation",
            "item",
            "technician_name",
            "description",
            "recycled_at",
            "created_at",
        ]
        read_only_fields = fields


class ItemStatusHistorySerializer(serializers.ModelSerializer):
    changed_by_name = serializers.CharField(source="changed_by.name", read_only=True, default=None)

    class Meta:
        model = ItemStatusHistory
        fields = ["id", "from_status", "to_status", "changed_by_name", "note", "created_at"]
        read_only_fields = fields


class ItemSerializer(serializers.ModelSerializer):
    """Item no painel técnico. Não expõe preço de venda (RN15)."""

    category_name = serializers.CharField(source="category.name", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    requires_data_wipe = serializers.BooleanField(
        source="category.requires_data_wipe", read_only=True
    )

    class Meta:
        model = Item
        fields = [
            "id",
            "donation",
            "category_name",
            "description",
            "condition_level",
            "status",
            "status_label",
            "requires_data_wipe",
            "data_wiped_at",
            "data_wipe_notes",
            "updated_at",
        ]
        read_only_fields = fields


class ItemDetailSerializer(ItemSerializer):
    repair_updates = RepairUpdateSerializer(many=True, read_only=True)
    status_history = ItemStatusHistorySerializer(many=True, read_only=True)
    recycling_record = RecyclingRecordSerializer(read_only=True, allow_null=True)

    class Meta(ItemSerializer.Meta):
        fields = [*ItemSerializer.Meta.fields, "repair_updates", "status_history", "recycling_record"]
        read_only_fields = fields


class NoteInputSerializer(serializers.Serializer):
    note = serializers.CharField(max_length=2000)


class DataWipeInputSerializer(serializers.Serializer):
    notes = serializers.CharField(max_length=255)


class RecyclingInputSerializer(serializers.Serializer):
    description = serializers.CharField(max_length=2000)
    recycled_at = serializers.DateTimeField(required=False)

    def validate_recycled_at(self, value):
        if value > timezone.now():
            raise serializers.ValidationError("A data de envio não pode estar no futuro.")
        return value
