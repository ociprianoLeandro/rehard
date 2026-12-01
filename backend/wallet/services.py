"""Conclusão da triagem e crédito de pontos (RF14, RN07, RN08).

Fica no app `wallet` (o último da cadeia `... ← laboratory ← orders ← wallet`)
porque precisa de `laboratory` e de `donations`, e os apps à esquerda não
podem importar os da direita. A API do laboratório (RH-06) chama
`complete_triage()` ao final do UC02.
"""

from dataclasses import dataclass

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from catalog.models import ConditionLevel, PointsPolicy
from donations.models import Donation, DonationStatus
from laboratory.models import TechnicalReport

from .models import PointTransaction, PointTransactionKind, Wallet

FINAL_STATUSES = (DonationStatus.COMPLETED, DonationStatus.RECYCLED)


@dataclass(frozen=True)
class TriageResult:
    donation: Donation
    # None apenas se a política vigente tiver 0 ponto base e nenhum item aproveitado.
    movement: PointTransaction | None
    points: int
    # False quando a triagem já estava concluída: nada foi creditado agora.
    created: bool


def usable_items(donation):
    """Itens aproveitados: níveis A, B e C. O nível D vai à reciclagem (6.1)."""
    return [i for i in donation.items.all() if i.condition_level != ConditionLevel.D]


@transaction.atomic
def complete_triage(donation, *, by):
    """Conclui a triagem da doação e credita os pontos ao doador, uma única vez.

    - Doação com ao menos um item aproveitado vira Concluída; sem nenhum, vira
      Reciclada e rende só os pontos base (RN07, UC02 fluxo alternativo).
    - Chamar de novo para uma doação já concluída não credita nada: devolve o
      crédito existente com `created=False` (idempotência).
    - Triagem inconclusa (doação fora de "Em triagem" ou sem laudo) levanta
      ValidationError e não altera nada (RN08).

    A linha da doação fica bloqueada até o fim da transação, então duas
    conclusões simultâneas não creditam duas vezes. O banco ainda barra o
    segundo crédito pela constraint `one_credit_per_donation`.
    """
    locked = Donation.objects.select_for_update().get(pk=donation.pk)

    if locked.status in FINAL_STATUSES:
        movement = PointTransaction.objects.filter(
            donation=locked, kind=PointTransactionKind.DONATION_CREDIT
        ).first()
        if movement is None:
            raise ValidationError(
                "Doação concluída sem crédito de pontos registrado.", code="credit_missing"
            )
        donation.refresh_from_db()
        return TriageResult(donation, movement, movement.points, created=False)

    if locked.status != DonationStatus.IN_TRIAGE:
        raise ValidationError(
            "A triagem só pode ser concluída para doações em triagem.",
            code="triage_not_in_progress",
        )

    report = TechnicalReport.objects.filter(donation=locked).first()
    if report is None:
        raise ValidationError(
            "Registre o laudo técnico antes de concluir a triagem.", code="report_required"
        )

    policy = PointsPolicy.current()
    if policy is None:
        raise ValidationError(
            "Não há política de pontos vigente.", code="points_policy_missing"
        )

    items = usable_items(locked)
    points = policy.donation_points([i.suggested_price for i in items])
    new_status = DonationStatus.COMPLETED if items else DonationStatus.RECYCLED

    locked.change_status(
        new_status,
        by=by,
        note="Triagem concluída." if items else "Triagem concluída sem itens aproveitáveis.",
    )
    if report.completed_at is None:
        report.completed_at = timezone.now()
        report.save(update_fields=["completed_at"])

    movement = None
    if points > 0:
        description = (
            f"Triagem da doação #{locked.pk} concluída: "
            f"{policy.base_points} pontos base + {points - policy.base_points} pelos itens aproveitados"
            if items
            else f"Triagem da doação #{locked.pk} concluída sem itens aproveitáveis: pontos base"
        )
        movement = Wallet.for_user(locked.donor).credit_donation(locked, points, description)

    donation.refresh_from_db()
    return TriageResult(donation, movement, points, created=True)
