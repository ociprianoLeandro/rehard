import logging
from pathlib import Path
from uuid import uuid4

from django.conf import settings
from django.db import transaction
from django.urls import reverse
from django.utils import timezone
from rest_framework import serializers

from catalog.models import Category, PointsPolicy

from .models import Donation, DonationPhoto, DonationStatus, DonationStatusHistory
from .registration import MAX_PHOTO_COUNT, estimate_points, validate_photo

logger = logging.getLogger(__name__)


class DonationRegistrationSerializer(serializers.Serializer):
    category = serializers.PrimaryKeyRelatedField(
        queryset=Category.objects.filter(is_active=True),
        error_messages={
            "does_not_exist": "Selecione uma categoria ativa.",
            "incorrect_type": "Selecione uma categoria válida.",
        },
    )
    description = serializers.CharField(max_length=2000)
    reported_defect = serializers.CharField(max_length=2000)
    declared_condition = serializers.CharField(max_length=255, required=False, allow_blank=True)
    terms_accepted = serializers.BooleanField()
    terms_version = serializers.CharField(max_length=20)
    photos = serializers.ListField(
        allow_empty=False,
        max_length=MAX_PHOTO_COUNT,
        error_messages={
            "required": "Envie pelo menos uma foto.",
            "empty": "Envie pelo menos uma foto.",
            "max_length": "Envie no máximo {max_length} fotos.",
        },
    )

    def validate_terms_accepted(self, value):
        if value is not True:
            raise serializers.ValidationError("Aceite o termo de doação para continuar.")
        return value

    def validate_terms_version(self, value):
        if value != settings.DONATION_TERMS_VERSION:
            raise serializers.ValidationError(
                "O termo de doação foi atualizado. Leia e aceite a nova versão."
            )
        return value

    def validate_photos(self, photos):
        for index, photo in enumerate(photos, start=1):
            validate_photo(photo, index)
        return photos

    def create(self, validated_data):
        uploads = validated_data.pop("photos")
        validated_data.pop("terms_accepted")
        accepted_at = timezone.now()
        points = estimate_points(
            validated_data["category"], PointsPolicy.current(accepted_at), accepted_at
        )
        if points is None:
            raise serializers.ValidationError({
                "category": ["A estimativa de pontos desta categoria está indisponível."]
            })

        image_field = DonationPhoto._meta.get_field("image")
        storage = image_field.storage
        saved_names = []
        try:
            with transaction.atomic():
                donation = Donation.objects.create(
                    **validated_data,
                    terms_accepted_at=accepted_at,
                    estimated_points=points,
                )
                for upload in uploads:
                    photo = DonationPhoto(donation=donation)
                    suffix = Path(upload.name).suffix.lower()
                    name = image_field.generate_filename(photo, f"{uuid4().hex}{suffix}")
                    # Registra o nome antes da gravação para limpar também um arquivo parcial.
                    saved_names.append(name)
                    photo.image = storage.save(name, upload, max_length=image_field.max_length)
                    saved_names[-1] = photo.image.name
                    photo.save()
        except Exception:
            for name in saved_names:
                try:
                    storage.delete(name)
                except OSError:
                    logger.exception("Falha ao remover arquivo de doação após rollback.")
            raise
        return donation


class DonationPhotoSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = DonationPhoto
        fields = ("id", "url")

    def get_url(self, photo):
        return reverse(
            "donations:photo",
            kwargs={"donation_id": photo.donation_id, "photo_id": photo.pk},
        )


class RegisteredDonationSerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    photos = DonationPhotoSerializer(many=True, read_only=True)

    class Meta:
        model = Donation
        fields = (
            "id", "category", "description", "reported_defect", "declared_condition",
            "status", "status_label", "estimated_points", "terms_version",
            "terms_accepted_at", "photos", "created_at",
        )
        read_only_fields = fields


class DonationSummarySerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = Donation
        fields = (
            "id", "category", "category_name", "description", "status", "status_label",
            "estimated_points", "created_at", "received_at",
        )
        read_only_fields = fields


class DonationStatusHistorySerializer(serializers.ModelSerializer):
    status = serializers.CharField(source="to_status", read_only=True)
    status_label = serializers.CharField(source="get_to_status_display", read_only=True)

    class Meta:
        model = DonationStatusHistory
        fields = ("id", "status", "status_label", "created_at")
        read_only_fields = fields


class DonationDetailSerializer(RegisteredDonationSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    delivery_instructions = serializers.SerializerMethodField()
    status_history = DonationStatusHistorySerializer(many=True, read_only=True)

    class Meta(RegisteredDonationSerializer.Meta):
        fields = RegisteredDonationSerializer.Meta.fields + (
            "category_name", "received_at", "delivery_instructions", "status_history",
        )
        read_only_fields = fields

    def get_delivery_instructions(self, donation):
        if donation.status == DonationStatus.REGISTERED:
            return settings.DONATION_DELIVERY_INSTRUCTIONS
        return None
