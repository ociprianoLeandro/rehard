import logging
from pathlib import Path
from urllib.parse import urlsplit

from django.conf import settings
from django.core.exceptions import ValidationError as DomainValidationError
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.generics import ListAPIView, RetrieveAPIView
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsOwner
from catalog.models import Category, PointsPolicy

from .models import Donation, DonationPhoto, DonationStatus
from .registration import (
    DONATION_TERMS_TEXT,
    MAX_PHOTO_COUNT,
    MAX_PHOTO_SIZE,
    PHOTO_TYPES,
    estimate_points,
)
from .serializers import (
    DonationDetailSerializer,
    DonationRegistrationSerializer,
    DonationSummarySerializer,
    RegisteredDonationSerializer,
)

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


class DonationPagination(PageNumberPagination):
    page_size = 10

    def get_next_link(self):
        return self._relative_link(super().get_next_link())

    def get_previous_link(self):
        return self._relative_link(super().get_previous_link())

    @staticmethod
    def _relative_link(link):
        if link is not None:
            return urlsplit(link)._replace(scheme="", netloc="").geturl()
        return None


@method_decorator(never_cache, name="dispatch")
class DonationCollectionView(ListAPIView):
    parser_classes = [MultiPartParser]
    serializer_class = DonationSummarySerializer
    pagination_class = DonationPagination

    def get_queryset(self):
        donations = Donation.objects.filter(donor=self.request.user).select_related("category")
        selected_status = self.request.query_params.get("status")
        if selected_status:
            if selected_status not in DonationStatus.values:
                raise ValidationError({"status": "Selecione um status de doação válido."})
            donations = donations.filter(status=selected_status)
        return donations.order_by("-created_at", "-id")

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
class DonationDetailView(RetrieveAPIView):
    permission_classes = [IsOwner]
    owner_field = "donor"
    lookup_url_kwarg = "donation_id"
    serializer_class = DonationDetailSerializer

    def get_queryset(self):
        return (
            Donation.objects.filter(donor=self.request.user)
            .select_related("category")
            .prefetch_related("photos", "status_history")
        )


@method_decorator(never_cache, name="dispatch")
class DonationCancelView(APIView):
    """Cancelamento pelo próprio doador, só antes do recebimento físico (RF07, RN03, RN04)."""

    def post(self, request, donation_id):
        # Doação de outra conta responde 404, como no detalhe.
        donation = get_object_or_404(Donation, pk=donation_id, donor=request.user)
        try:
            # change_status trava a linha: um recebimento simultâneo não é sobrescrito.
            donation.change_status(
                DonationStatus.CANCELLED, by=request.user, note="Cancelada pelo doador."
            )
        except DomainValidationError:
            donation.refresh_from_db()
            if donation.status == DonationStatus.CANCELLED:
                message = "Esta doação já foi cancelada."
            else:
                message = "A doação já foi recebida pelo laboratório e não pode mais ser cancelada."
            raise ValidationError({"detail": message})

        donation = (
            Donation.objects.select_related("category")
            .prefetch_related("photos", "status_history")
            .get(pk=donation.pk)
        )
        return Response(DonationDetailSerializer(donation).data)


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
