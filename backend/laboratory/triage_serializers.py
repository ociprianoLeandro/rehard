from django.urls import reverse
from rest_framework import serializers

from catalog.models import Category, ConditionLevel
from donations.models import Donation, DonationStatusHistory
from donations.registration import MAX_PHOTO_COUNT, validate_photo

from .models import Item, TechnicalReport


def photo_links(photos, url_name, **kwargs):
    return [
        {"id": photo.pk, "url": reverse(url_name, kwargs={**kwargs, "photo_id": photo.pk})}
        for photo in photos
    ]


# ---------- leitura ----------


class QueueDonationSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    donor_name = serializers.CharField(source="donor.name", read_only=True)
    items_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Donation
        fields = (
            "id", "category", "category_name", "description", "status", "status_label",
            "donor_name", "estimated_points", "created_at", "received_at", "items_count",
        )
        read_only_fields = fields


class TriageReportSerializer(serializers.ModelSerializer):
    technician_name = serializers.CharField(source="technician.name", read_only=True)

    class Meta:
        model = TechnicalReport
        fields = (
            "id", "description", "recycled_parts_notes", "technician_name",
            "created_at", "completed_at",
        )
        read_only_fields = fields


class TriageItemSerializer(serializers.ModelSerializer):
    """Item na triagem. Não expõe preço de venda, que é do administrador (RN15)."""

    category_name = serializers.CharField(source="category.name", read_only=True)
    condition_level_label = serializers.CharField(
        source="get_condition_level_display", read_only=True
    )
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    requires_data_wipe = serializers.BooleanField(
        source="category.requires_data_wipe", read_only=True
    )
    photos = serializers.SerializerMethodField()

    class Meta:
        model = Item
        fields = (
            "id", "category", "category_name", "description", "condition_level",
            "condition_level_label", "status", "status_label", "suggested_price",
            "requires_data_wipe", "data_wiped_at", "data_wipe_notes", "photos", "created_at",
        )
        read_only_fields = fields

    def get_photos(self, item):
        return photo_links(item.photos.all(), "triage:item-photo", item_id=item.pk)


class TriageHistorySerializer(serializers.ModelSerializer):
    status = serializers.CharField(source="to_status", read_only=True)
    status_label = serializers.CharField(source="get_to_status_display", read_only=True)
    changed_by_name = serializers.CharField(
        source="changed_by.name", read_only=True, default=None
    )

    class Meta:
        model = DonationStatusHistory
        fields = ("id", "status", "status_label", "changed_by_name", "note", "created_at")
        read_only_fields = fields


class TriageDonationSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    donor_name = serializers.CharField(source="donor.name", read_only=True)
    declared_condition = serializers.CharField(read_only=True)
    photos = serializers.SerializerMethodField()
    status_history = TriageHistorySerializer(many=True, read_only=True)
    technical_report = serializers.SerializerMethodField()
    items = TriageItemSerializer(many=True, read_only=True)

    class Meta:
        model = Donation
        fields = (
            "id", "category", "category_name", "description", "reported_defect",
            "declared_condition", "status", "status_label", "donor_name",
            "estimated_points", "created_at", "received_at", "photos", "status_history",
            "technical_report", "items",
        )
        read_only_fields = fields

    def get_photos(self, donation):
        return photo_links(donation.photos.all(), "triage:donation-photo", pk=donation.pk)

    def get_technical_report(self, donation):
        report = TechnicalReport.objects.filter(donation=donation).select_related("technician").first()
        return TriageReportSerializer(report).data if report else None


# ---------- escrita ----------


class ReportInputSerializer(serializers.Serializer):
    description = serializers.CharField(max_length=5000)
    recycled_parts_notes = serializers.CharField(
        max_length=5000, required=False, allow_blank=True, default=""
    )


class ItemFieldsMixin(serializers.Serializer):
    category = serializers.PrimaryKeyRelatedField(
        queryset=Category.objects.filter(is_active=True),
        error_messages={
            "does_not_exist": "Selecione uma categoria ativa.",
            "incorrect_type": "Selecione uma categoria válida.",
        },
    )
    description = serializers.CharField(max_length=2000)
    # O nível é sempre informado pelo técnico; a condição declarada pelo doador
    # nunca é usada como padrão (RN05).
    condition_level = serializers.ChoiceField(
        choices=ConditionLevel.choices,
        error_messages={"invalid_choice": "Escolha um nível de conservação entre A e D."},
    )
    data_wipe_notes = serializers.CharField(max_length=255, required=False, allow_blank=True)

    def validate(self, attrs):
        category = attrs.get("category") or getattr(self.instance, "category", None)
        if attrs.get("data_wipe_notes") and category and not category.requires_data_wipe:
            raise serializers.ValidationError(
                {"data_wipe_notes": "Esta categoria não exige apagamento seguro de dados."}
            )
        return attrs


class ItemCreateSerializer(ItemFieldsMixin):
    photos = serializers.ListField(
        allow_empty=False,
        max_length=MAX_PHOTO_COUNT,
        error_messages={
            "required": "Envie pelo menos uma foto do item.",
            "empty": "Envie pelo menos uma foto do item.",
            "max_length": "Envie no máximo {max_length} fotos.",
        },
    )

    def validate_photos(self, photos):
        for index, photo in enumerate(photos, start=1):
            validate_photo(photo, index)
        return photos


class ItemUpdateSerializer(ItemFieldsMixin):
    """Correção de um item ainda identificado. Todos os campos são opcionais."""

    def __init__(self, *args, **kwargs):
        kwargs.setdefault("partial", True)
        super().__init__(*args, **kwargs)
