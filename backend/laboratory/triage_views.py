"""API de triagem do laboratório (RF09, RF10, RF11, UC02).

Todas as rotas são exclusivas do técnico (RN15, RNF06), exceto o download de
foto de item, liberado também ao administrador para a precificação (RH-09).
As regras ficam em `Donation.change_status()`, `Item.change_status()`,
`laboratory.triage` e `wallet.services.complete_triage()`; aqui só validamos a
entrada, travamos a doação e traduzimos erros do domínio em resposta 400.
"""

import logging
from pathlib import Path

from django.core.exceptions import ValidationError as DomainValidationError
from django.db import transaction
from django.db.models import Count
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.generics import ListAPIView
from rest_framework.parsers import JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Role
from accounts.permissions import HasRole, IsTechnician
from catalog.models import Category
from donations.models import Donation, DonationPhoto, DonationStatus
from donations.registration import PHOTO_TYPES
from donations.views import DonationPagination
# A conclusão credita pontos; o serviço fica no app wallet por causa da ordem
# de dependência entre os models (seção 1 de docs/modelo-dados.md).
from wallet.services import complete_triage

from .models import Item, ItemPhoto, ItemStatus, ItemStatusHistory, TechnicalReport
from .triage import route_items, store_item_photos, suggested_price_for, triage_problems
from .triage_serializers import (
    ItemCreateSerializer,
    ItemUpdateSerializer,
    QueueDonationSerializer,
    ReportInputSerializer,
    TriageDonationSerializer,
    TriageItemSerializer,
)

logger = logging.getLogger(__name__)

ACTIVE_STATUSES = (DonationStatus.REGISTERED, DonationStatus.RECEIVED, DonationStatus.IN_TRIAGE)
FINAL_STATUSES = (DonationStatus.COMPLETED, DonationStatus.RECYCLED, DonationStatus.CANCELLED)


class IsTechnicianOrAdmin(HasRole):
    allowed_roles = (Role.TECHNICIAN, Role.ADMIN)


def domain_error(exc):
    """Converte ValidationError do Django em erro 400 do DRF."""
    if hasattr(exc, "message_dict"):
        return ValidationError(exc.message_dict)
    return ValidationError({"detail": exc.messages})


def donation_detail(pk):
    donation = (
        Donation.objects.select_related("category", "donor")
        .prefetch_related(
            "photos",
            "status_history__changed_by",
            "items__category",
            "items__photos",
        )
        .get(pk=pk)
    )
    return TriageDonationSerializer(donation).data


def locked_donation(pk):
    return get_object_or_404(Donation.objects.select_for_update(of=("self",)), pk=pk)


def require_triage(donation):
    if donation.status != DonationStatus.IN_TRIAGE:
        raise ValidationError({"detail": "A doação precisa estar em triagem."})


def private_photo_response(field_file, filename):
    try:
        file = field_file.storage.open(field_file.name, "rb")
    except FileNotFoundError as exc:
        raise Http404 from exc
    suffix = Path(field_file.name).suffix.lower()
    _, content_type = PHOTO_TYPES.get(suffix, (None, "application/octet-stream"))
    response = FileResponse(
        file,
        as_attachment=True,
        filename=f"{filename}{suffix if suffix in PHOTO_TYPES else ''}",
        content_type=content_type,
    )
    response["X-Content-Type-Options"] = "nosniff"
    return response


class TechnicianView(APIView):
    permission_classes = [IsTechnician]


@method_decorator(never_cache, name="dispatch")
class TriageQueueView(ListAPIView):
    """Fila do laboratório. Sem filtro, mostra as doações ainda não finalizadas."""

    permission_classes = [IsTechnician]
    serializer_class = QueueDonationSerializer
    pagination_class = DonationPagination

    def get_queryset(self):
        donations = Donation.objects.select_related("category", "donor").annotate(
            items_count=Count("items")
        )
        wanted = self.request.query_params.get("status")
        if wanted:
            if wanted not in DonationStatus.values:
                raise ValidationError({"status": "Selecione um status de doação válido."})
            donations = donations.filter(status=wanted)
        else:
            donations = donations.filter(status__in=ACTIVE_STATUSES)
        # Ordem de chegada: a doação mais antiga é atendida primeiro.
        return donations.order_by("created_at", "id")


class TriageCategoriesView(TechnicianView):
    """Categorias ativas para o cadastro de itens, com a exigência de apagamento (RN13)."""

    def get(self, request):
        categories = Category.objects.filter(is_active=True).order_by("name")
        return Response([
            {"id": c.pk, "name": c.name, "requires_data_wipe": c.requires_data_wipe}
            for c in categories
        ])


@method_decorator(never_cache, name="dispatch")
class TriageDonationView(TechnicianView):
    def get(self, request, pk):
        get_object_or_404(Donation, pk=pk)
        return Response(donation_detail(pk))


@method_decorator(never_cache, name="dispatch")
class DonorPhotoView(TechnicianView):
    """Fotos enviadas pelo doador, para o técnico conferir o equipamento."""

    def get(self, request, pk, photo_id):
        photo = get_object_or_404(DonationPhoto, pk=photo_id, donation_id=pk)
        return private_photo_response(photo.image, f"doacao-{pk}-foto-{photo_id}")


@method_decorator(never_cache, name="dispatch")
class ItemPhotoView(APIView):
    permission_classes = [IsTechnicianOrAdmin]

    def get(self, request, item_id, photo_id):
        photo = get_object_or_404(ItemPhoto, pk=photo_id, item_id=item_id)
        return private_photo_response(photo.image, f"item-{item_id}-foto-{photo_id}")


class DonationTransitionView(TechnicianView):
    """Base para transições simples: Recebida e Em triagem."""

    target = None
    note = ""

    def post(self, request, pk):
        try:
            with transaction.atomic():
                donation = locked_donation(pk)
                donation.change_status(self.target, by=request.user, note=self.note)
        except DomainValidationError as exc:
            raise domain_error(exc)
        return Response(donation_detail(pk))


class ReceiveDonationView(DonationTransitionView):
    """Recebimento físico (RF09): a propriedade passa ao reHard (RN03)."""

    target = DonationStatus.RECEIVED
    note = "Equipamento recebido no laboratório."


class StartTriageView(DonationTransitionView):
    target = DonationStatus.IN_TRIAGE
    note = "Triagem iniciada."


class TechnicalReportView(TechnicianView):
    """Cria ou atualiza o laudo do equipamento (RF10) enquanto a triagem está aberta."""

    def put(self, request, pk):
        data = ReportInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        with transaction.atomic():
            donation = locked_donation(pk)
            require_triage(donation)
            report = TechnicalReport.objects.filter(donation=donation).first()
            created = report is None
            if created:
                TechnicalReport.objects.create(
                    donation=donation, technician=request.user, **data.validated_data
                )
            else:
                for field, value in data.validated_data.items():
                    setattr(report, field, value)
                report.save(update_fields=list(data.validated_data))
        return Response(
            donation_detail(pk),
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class ItemCreateView(TechnicianView):
    """Registra um item aproveitável com categoria, descrição, fotos e nível (RF11)."""

    parser_classes = [MultiPartParser]

    def post(self, request, pk):
        data = ItemCreateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        values = dict(data.validated_data)
        photos = values.pop("photos")
        wipe_notes = values.pop("data_wipe_notes", "")
        try:
            with transaction.atomic():
                donation = locked_donation(pk)
                require_triage(donation)
                item = Item.objects.create(
                    donation=donation,
                    registered_by=request.user,
                    suggested_price=suggested_price_for(
                        values["category"], values["condition_level"]
                    ),
                    data_wipe_notes=wipe_notes,
                    data_wiped_at=timezone.now() if wipe_notes else None,
                    **values,
                )
                store_item_photos(item, photos)
        except DomainValidationError as exc:
            raise domain_error(exc)
        except OSError:
            logger.exception("Falha ao gravar as fotos do item.")
            return Response(
                {"detail": "Não foi possível salvar as fotos. Tente registrar o item novamente."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response(donation_detail(pk), status=status.HTTP_201_CREATED)


class ItemUpdateView(TechnicianView):
    """Corrige ou remove um item enquanto a triagem está aberta e ele ainda está identificado."""

    parser_classes = [JSONParser]

    def patch(self, request, pk, item_id):
        try:
            with transaction.atomic():
                donation = locked_donation(pk)
                require_triage(donation)
                item = get_object_or_404(
                    Item.objects.select_for_update(of=("self",)).select_related("category"),
                    pk=item_id,
                    donation=donation,
                )
                if item.status != ItemStatus.IDENTIFIED:
                    raise ValidationError({"detail": "Este item já saiu da triagem."})
                data = ItemUpdateSerializer(item, data=request.data)
                data.is_valid(raise_exception=True)
                values = dict(data.validated_data)
                wipe_notes = values.pop("data_wipe_notes", None)
                for field, value in values.items():
                    setattr(item, field, value)
                if "category" in values or "condition_level" in values:
                    item.suggested_price = suggested_price_for(item.category, item.condition_level)
                if wipe_notes:
                    item.data_wipe_notes = wipe_notes
                    item.data_wiped_at = item.data_wiped_at or timezone.now()
                item.save()
        except DomainValidationError as exc:
            raise domain_error(exc)
        return Response(TriageItemSerializer(item).data)

    def delete(self, request, pk, item_id):
        """Apaga um item registrado por engano, com fotos e o registro de criação.

        Decisão da equipe: o item ainda é rascunho da triagem (não tem destino
        nem gerou pontos), então sai do banco sem deixar histórico. Depois de
        concluída a triagem, nada é apagado.
        """
        with transaction.atomic():
            donation = locked_donation(pk)
            require_triage(donation)
            item = get_object_or_404(
                Item.objects.select_for_update(of=("self",)),
                pk=item_id,
                donation=donation,
            )
            if item.status != ItemStatus.IDENTIFIED:
                raise ValidationError({"detail": "Este item já saiu da triagem."})
            storage = ItemPhoto._meta.get_field("image").storage
            names = list(item.photos.values_list("image", flat=True))
            ItemStatusHistory.objects.filter(item=item).delete()
            item.delete()
            # Os arquivos só saem depois que a remoção do banco for confirmada.
            transaction.on_commit(lambda: remove_photo_files(storage, names))
        return Response(donation_detail(pk))


def remove_photo_files(storage, names):
    for name in names:
        try:
            storage.delete(name)
        except OSError:
            logger.exception("Falha ao remover foto de item apagado.")


class CompleteTriageView(TechnicianView):
    """Conclui a triagem (UC02, passos 7 a 9) em uma única transação.

    Itens vão para o destino do nível, a doação vira Concluída ou Reciclada e
    os pontos são creditados. Qualquer falha desfaz tudo.
    """

    def post(self, request, pk):
        try:
            with transaction.atomic():
                donation = locked_donation(pk)
                if donation.status in FINAL_STATUSES:
                    raise ValidationError({"detail": "A triagem desta doação já foi concluída."})
                require_triage(donation)
                problems = triage_problems(donation)
                if problems:
                    raise ValidationError({"detail": problems})
                route_items(donation, by=request.user)
                result = complete_triage(donation, by=request.user)
        except DomainValidationError as exc:
            raise domain_error(exc)
        return Response({**donation_detail(pk), "credited_points": result.points})
