import logging
from pathlib import Path

from django.conf import settings
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework import status
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from catalog.models import Category, PointsPolicy

from .models import DonationPhoto
from .registration import (
    DONATION_TERMS_TEXT,
    MAX_PHOTO_COUNT,
    MAX_PHOTO_SIZE,
    PHOTO_TYPES,
    estimate_points,
)
from .serializers import DonationRegistrationSerializer, RegisteredDonationSerializer

logger = logging.getLogger(__name__)


@method_decorator(never_cache, name="dispatch")
class DonationRegistrationView(APIView):
    def get(self, request):
        at = timezone.now()
        policy = PointsPolicy.current(at)
        categories = Category.objects.filter(is_active=True)
        return Response({
            "categories": [
                {
                    "id": category.pk,
                    "name": category.name,
                    "estimated_points": estimate_points(category, policy, at),
                }
                for category in categories
            ],
            "terms": {
                "version": settings.DONATION_TERMS_VERSION,
                "text": DONATION_TERMS_TEXT,
            },
            "delivery_instructions": settings.DONATION_DELIVERY_INSTRUCTIONS,
            "photo_rules": {
                "extensions": list(PHOTO_TYPES),
                "max_size_bytes": MAX_PHOTO_SIZE,
                "max_count": MAX_PHOTO_COUNT,
            },
        })


@method_decorator(never_cache, name="dispatch")
class DonationCreateView(APIView):
    parser_classes = [MultiPartParser]

    def post(self, request):
        form = DonationRegistrationSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        try:
            donation = form.save(donor=request.user)
        except OSError:
            logger.exception("Falha ao gravar as fotos da doação.")
            return Response({
                "detail": "Não foi possível salvar as fotos. Tente cadastrar a doação novamente.",
            }, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        return Response(
            RegisteredDonationSerializer(donation).data,
            status=status.HTTP_201_CREATED,
        )


@method_decorator(never_cache, name="dispatch")
class DonationPhotoView(APIView):
    def get(self, request, donation_id, photo_id):
        photo = get_object_or_404(
            DonationPhoto, pk=photo_id, donation_id=donation_id, donation__donor=request.user
        )
        try:
            file = photo.image.storage.open(photo.image.name, "rb")
        except FileNotFoundError as exc:
            raise Http404 from exc

        suffix = Path(photo.image.name).suffix.lower()
        _, content_type = PHOTO_TYPES.get(suffix, (None, "application/octet-stream"))
        download_suffix = suffix if suffix in PHOTO_TYPES else ""
        response = FileResponse(
            file,
            as_attachment=True,
            filename=f"doacao-{donation_id}-foto-{photo_id}{download_suffix}",
            content_type=content_type,
        )
        response["X-Content-Type-Options"] = "nosniff"
        return response
