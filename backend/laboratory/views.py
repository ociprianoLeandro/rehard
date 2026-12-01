"""API do laboratório: reparo, reciclagem e apagamento seguro (RF12, RF13, RN12–RN14).

Todas as rotas são exclusivas do técnico (`IsTechnician`). As regras de negócio
ficam em `Item.change_status()`; aqui só validamos a entrada, travamos o item e
traduzimos `ValidationError` do domínio em resposta 400.
"""

from django.core.exceptions import ValidationError as DomainValidationError
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsTechnician
from donations.models import Donation, DonationStatus

from .models import Item, ItemStatus, ItemStatusHistory, RecyclingRecord, RepairUpdate
from .serializers import (
    DataWipeInputSerializer,
    ItemDetailSerializer,
    ItemSerializer,
    NoteInputSerializer,
    RecyclingInputSerializer,
    RecyclingRecordSerializer,
)

WIPE_ALLOWED_STATUSES = {ItemStatus.IDENTIFIED, ItemStatus.IN_REPAIR, ItemStatus.IN_STOCK}


def _items():
    return Item.objects.select_related("category")


def _detail(item_id):
    item = (
        _items()
        .prefetch_related("repair_updates__technician", "status_history__changed_by")
        .get(pk=item_id)
    )
    return ItemDetailSerializer(item).data


def _locked_item(pk):
    return get_object_or_404(_items().select_for_update(of=("self",)), pk=pk)


def _require_status(item, *allowed, message):
    if item.status not in allowed:
        raise ValidationError({"detail": message})


class ItemListView(generics.ListAPIView):
    """Itens do laboratório; `?status=IN_REPAIR` filtra pelo andamento."""

    permission_classes = [IsTechnician]
    serializer_class = ItemSerializer

    def get_queryset(self):
        queryset = _items()
        wanted = self.request.query_params.get("status")
        if wanted:
            if wanted not in ItemStatus.values:
                raise ValidationError({"status": "Selecione um status de item válido."})
            queryset = queryset.filter(status=wanted)
        return queryset


class ItemDetailView(generics.RetrieveAPIView):
    permission_classes = [IsTechnician]
    serializer_class = ItemDetailSerializer
    queryset = _items().prefetch_related(
        "repair_updates__technician", "status_history__changed_by"
    )


class RepairUpdateCreateView(APIView):
    """Registra andamento de um item em reparo (RF12)."""

    permission_classes = [IsTechnician]

    def post(self, request, pk):
        data = NoteInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        with transaction.atomic():
            item = _locked_item(pk)
            _require_status(
                item,
                ItemStatus.IN_REPAIR,
                message="Só é possível registrar andamento de item em reparo.",
            )
            RepairUpdate.objects.create(
                item=item, technician=request.user, note=data.validated_data["note"]
            )
        return Response(_detail(pk), status=status.HTTP_201_CREATED)


class CompleteRepairView(APIView):
    """Reparo concluído: o item C segue para o estoque (RN12)."""

    permission_classes = [IsTechnician]

    def post(self, request, pk):
        data = NoteInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        note = f"Reparo concluído: {data.validated_data['note']}"
        try:
            with transaction.atomic():
                item = _locked_item(pk)
                _require_status(
                    item, ItemStatus.IN_REPAIR, message="O item não está em reparo."
                )
                item.change_status(ItemStatus.IN_STOCK, by=request.user, note=note)
                RepairUpdate.objects.create(item=item, technician=request.user, note=note)
        except DomainValidationError as exc:
            raise ValidationError({"detail": exc.messages})
        return Response(_detail(pk))


def _recycle_item(item, user, description, recycled_at, *, repair_note=None):
    """Move o item para Reciclado e grava o registro rastreável (RF13).

    `change_status` roda primeiro: se faltar o apagamento seguro (RN13) ou a
    transição for inválida, nada é gravado.
    """
    item.change_status(ItemStatus.RECYCLED, by=user, note=description)
    if repair_note:
        RepairUpdate.objects.create(item=item, technician=user, note=repair_note)
    RecyclingRecord.objects.create(
        donation=item.donation,
        item=item,
        technician=user,
        description=description,
        recycled_at=recycled_at or timezone.now(),
    )


class UnviableRepairView(APIView):
    """Reparo inviável: o item C vai à reciclagem (decisão 4 da seção 9)."""

    permission_classes = [IsTechnician]

    def post(self, request, pk):
        data = NoteInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        note = f"Reparo inviável: {data.validated_data['note']}"
        try:
            with transaction.atomic():
                item = _locked_item(pk)
                _require_status(
                    item, ItemStatus.IN_REPAIR, message="O item não está em reparo."
                )
                _recycle_item(item, request.user, note, None, repair_note=note)
        except DomainValidationError as exc:
            raise ValidationError({"detail": exc.messages})
        return Response(_detail(pk))


class RecycleItemView(APIView):
    """Envia à reciclagem um item D (ou C em reparo) com observação e data."""

    permission_classes = [IsTechnician]

    def post(self, request, pk):
        data = RecyclingInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                item = _locked_item(pk)
                _recycle_item(
                    item,
                    request.user,
                    data.validated_data["description"],
                    data.validated_data.get("recycled_at"),
                )
        except DomainValidationError as exc:
            raise ValidationError({"detail": exc.messages})
        return Response(_detail(pk))


class DataWipeView(APIView):
    """Registra o apagamento seguro de dispositivo de armazenamento (RN13).

    O sistema guarda a evidência (data, método e autor); a execução física do
    procedimento acontece no laboratório. O registro vale uma única vez.
    """

    permission_classes = [IsTechnician]

    def post(self, request, pk):
        data = DataWipeInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        with transaction.atomic():
            item = _locked_item(pk)
            if not item.category.requires_data_wipe:
                raise ValidationError({"detail": "Esta categoria não exige apagamento seguro."})
            _require_status(
                item,
                *WIPE_ALLOWED_STATUSES,
                message="Não é possível registrar apagamento neste status.",
            )
            if item.data_wiped_at is not None:
                raise ValidationError({"detail": "O apagamento seguro já foi registrado."})
            item.data_wiped_at = timezone.now()
            item.data_wipe_notes = data.validated_data["notes"]
            item.save(update_fields=["data_wiped_at", "data_wipe_notes", "updated_at"])
            ItemStatusHistory.objects.create(
                item=item,
                from_status=item.status,
                to_status=item.status,
                changed_by=request.user,
                note=f"Apagamento seguro registrado: {item.data_wipe_notes}",
            )
        return Response(_detail(pk))


class DonationRecyclingView(APIView):
    """Envio à reciclagem de equipamento ou partes que não viraram item (UC02)."""

    permission_classes = [IsTechnician]

    def post(self, request, pk):
        data = RecyclingInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        with transaction.atomic():
            donation = get_object_or_404(
                Donation.objects.select_for_update(of=("self",)), pk=pk
            )
            if donation.status != DonationStatus.IN_TRIAGE:
                raise ValidationError({"detail": "A doação precisa estar em triagem."})
            record = RecyclingRecord.objects.create(
                donation=donation,
                technician=request.user,
                description=data.validated_data["description"],
                recycled_at=data.validated_data.get("recycled_at") or timezone.now(),
            )
        return Response(RecyclingRecordSerializer(record).data, status=status.HTTP_201_CREATED)
