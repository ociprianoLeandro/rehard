"""Regras da triagem no laboratório (RF09–RF11, UC02, seção 6.3).

As views de `triage_views.py` só validam a entrada e chamam estas funções.
A conclusão completa (itens + status da doação + pontos) é montada na view,
porque o crédito de pontos fica em `wallet.services.complete_triage()`.
"""

import logging
from pathlib import Path
from uuid import uuid4

from django.core.exceptions import ValidationError
from django.db import transaction

from catalog.models import ConditionLevel, PointsPolicy

from .models import (
    FIRST_DESTINATION,
    ItemPhoto,
    ItemStatus,
    RecyclingRecord,
    TechnicalReport,
)

logger = logging.getLogger(__name__)


def suggested_price_for(category, level):
    """Preço sugerido = referência vigente da categoria × percentual do nível (RN06)."""
    policy = PointsPolicy.current()
    reference = category.current_reference_value()
    if policy is None or reference is None:
        raise ValidationError(
            {"category": "Esta categoria não tem valor de referência vigente."}
        )
    return policy.suggested_price(reference.value, level)


def store_item_photos(item, uploads):
    """Grava as fotos do item no armazenamento privado.

    Deve ser chamada dentro de uma transação: se uma gravação falhar, os
    arquivos já gravados são removidos e o erro é propagado para desfazer
    também o item.
    """
    field = ItemPhoto._meta.get_field("image")
    storage = field.storage
    saved_names = []
    try:
        for upload in uploads:
            photo = ItemPhoto(item=item)
            suffix = Path(upload.name).suffix.lower()
            name = field.generate_filename(photo, f"{uuid4().hex}{suffix}")
            # Registra o nome antes da gravação para limpar também um arquivo parcial.
            saved_names.append(name)
            photo.image = storage.save(name, upload, max_length=field.max_length)
            saved_names[-1] = photo.image.name
            photo.save()
    except Exception:
        for name in saved_names:
            try:
                storage.delete(name)
            except OSError:
                logger.exception("Falha ao remover foto de item após erro.")
        raise


def triage_problems(donation):
    """Motivos que impedem concluir a triagem. Lista vazia: resultado coerente."""
    problems = []
    report = TechnicalReport.objects.filter(donation=donation).first()
    if report is None:
        problems.append("Registre o laudo técnico antes de concluir a triagem.")

    items = list(donation.items.select_related("category"))
    if not items and not (report and report.recycled_parts_notes.strip()):
        problems.append(
            "Registre ao menos um item ou descreva no laudo as partes enviadas à reciclagem."
        )

    for item in items:
        if (
            item.status == ItemStatus.IDENTIFIED
            and item.condition_level == ConditionLevel.D
            and item.category.requires_data_wipe
            and item.data_wiped_at is None
        ):
            problems.append(
                f"Registre o apagamento seguro dos dados do item #{item.pk} "
                f"({item.category.name}) antes de enviá-lo à reciclagem (RN13)."
            )
    return problems


@transaction.atomic
def route_items(donation, *, by):
    """Move cada item identificado para o destino do seu nível (6.3.2, RN14).

    A/B → Em estoque, C → Em reparo, D → Reciclado (com registro de
    reciclagem). Também registra a reciclagem das partes descritas no laudo
    que não viraram item (RF13).
    """
    items = (
        donation.items.select_for_update(of=("self",))
        .select_related("category")
        .filter(status=ItemStatus.IDENTIFIED)
        .order_by("id")
    )
    for item in items:
        destination = FIRST_DESTINATION[ConditionLevel(item.condition_level)]
        item.change_status(destination, by=by, note="Triagem concluída.")
        if destination == ItemStatus.RECYCLED and not RecyclingRecord.objects.filter(item=item).exists():
            RecyclingRecord.objects.create(
                donation=donation,
                item=item,
                technician=by,
                description=f"Item nível D na triagem: {item.description}",
            )

    report = donation.technical_report
    parts = report.recycled_parts_notes.strip()
    if parts and not RecyclingRecord.objects.filter(donation=donation, item__isnull=True).exists():
        RecyclingRecord.objects.create(
            donation=donation, item=None, technician=by, description=parts
        )
