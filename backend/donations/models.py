from django.conf import settings
from django.db import models, transaction
from django.db.models import Q
from django.utils import timezone

from core.models import TimeStampedModel
from core.status import ensure_transition

from .storage import DonationPhotoStorage


class DonationStatus(models.TextChoices):
    """Ciclo de vida da doação (seção 6.3.1)."""

    REGISTERED = "REGISTERED", "Cadastrada"
    RECEIVED = "RECEIVED", "Recebida"
    IN_TRIAGE = "IN_TRIAGE", "Em triagem"
    COMPLETED = "COMPLETED", "Concluída"
    RECYCLED = "RECYCLED", "Reciclada"
    CANCELLED = "CANCELLED", "Cancelada"


# Próximos status permitidos; status ausentes são finais.
DONATION_TRANSITIONS = {
    DonationStatus.REGISTERED: {DonationStatus.RECEIVED, DonationStatus.CANCELLED},
    DonationStatus.RECEIVED: {DonationStatus.IN_TRIAGE},
    DonationStatus.IN_TRIAGE: {DonationStatus.COMPLETED, DonationStatus.RECYCLED},
}

# A partir do recebimento físico a propriedade passa ao reHard (RN03).
RECEIVED_STATUSES = [
    DonationStatus.RECEIVED,
    DonationStatus.IN_TRIAGE,
    DonationStatus.COMPLETED,
    DonationStatus.RECYCLED,
]


class Donation(TimeStampedModel):
    """Equipamento doado por um usuário (RF04–RF09)."""

    donor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="donations",
        verbose_name="doador",
    )
    category = models.ForeignKey(
        "catalog.Category",
        on_delete=models.PROTECT,
        related_name="donations",
        verbose_name="categoria",
    )
    description = models.TextField("descrição")
    reported_defect = models.TextField("defeito relatado")
    declared_condition = models.CharField(
        "condição declarada",
        max_length=255,
        blank=True,
        help_text="Informada pelo doador; apenas informativa (RN05).",
    )
    status = models.CharField(
        "status",
        max_length=20,
        choices=DonationStatus.choices,
        default=DonationStatus.REGISTERED,
    )
    terms_accepted_at = models.DateTimeField("termo de doação aceito em")
    terms_version = models.CharField("versão do termo de doação", max_length=20)
    estimated_points = models.PositiveIntegerField(
        "pontos estimados", default=0, help_text="Estimativa exibida no cadastro (RF06)."
    )
    received_at = models.DateTimeField("recebida em", null=True, blank=True)
    received_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="received_donations",
        verbose_name="recebida por",
    )

    class Meta:
        verbose_name = "doação"
        verbose_name_plural = "doações"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["donor", "status"], name="donation_donor_status_idx"),
            models.Index(fields=["status"], name="donation_status_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=DonationStatus.values),
                name="donations_donation_status_valid",
            ),
            # Recebimento registrado se, e somente se, a doação já foi recebida.
            models.CheckConstraint(
                condition=(
                    Q(
                        status__in=[DonationStatus.REGISTERED, DonationStatus.CANCELLED],
                        received_at__isnull=True,
                        received_by__isnull=True,
                    )
                    | Q(
                        status__in=RECEIVED_STATUSES,
                        received_at__isnull=False,
                        received_by__isnull=False,
                    )
                ),
                name="donations_donation_receipt_matches_status",
            ),
        ]

    def __str__(self):
        return f"Doação #{self.pk}: {self.category}"

    def save(self, *args, **kwargs):
        adding = self._state.adding
        with transaction.atomic():
            super().save(*args, **kwargs)
            if adding:
                DonationStatusHistory.objects.create(
                    donation=self,
                    from_status="",
                    to_status=self.status,
                    changed_by=self.donor,
                    note="Doação cadastrada.",
                )

    @transaction.atomic
    def change_status(self, new_status, *, by, note=""):
        """Único caminho para mudar o status: valida a transição e grava o histórico.

        A linha é bloqueada (`SELECT ... FOR UPDATE`) para que duas mudanças
        simultâneas não partam do mesmo status.
        """
        donation = Donation.objects.select_for_update().get(pk=self.pk)
        previous = donation.status
        ensure_transition(DONATION_TRANSITIONS, DonationStatus, previous, new_status, "doação")

        fields = ["status", "updated_at"]
        if new_status == DonationStatus.RECEIVED:
            donation.received_at = timezone.now()
            donation.received_by = by
            fields += ["received_at", "received_by"]

        donation.status = new_status
        donation.save(update_fields=fields)
        DonationStatusHistory.objects.create(
            donation=donation,
            from_status=previous,
            to_status=new_status,
            changed_by=by,
            note=note,
        )
        self.refresh_from_db()


class DonationPhoto(models.Model):
    donation = models.ForeignKey(
        Donation, on_delete=models.CASCADE, related_name="photos", verbose_name="doação"
    )
    image = models.ImageField(
        "foto", upload_to="donations/%Y/%m/", storage=DonationPhotoStorage()
    )
    created_at = models.DateTimeField("enviada em", auto_now_add=True)

    class Meta:
        verbose_name = "foto da doação"
        verbose_name_plural = "fotos da doação"
        ordering = ["created_at", "id"]


class DonationStatusHistory(models.Model):
    """Registro de cada mudança de status da doação (RF08). Somente inserção."""

    donation = models.ForeignKey(
        Donation,
        on_delete=models.PROTECT,
        related_name="status_history",
        verbose_name="doação",
    )
    from_status = models.CharField(
        "status anterior", max_length=20, choices=DonationStatus.choices, blank=True
    )
    to_status = models.CharField("novo status", max_length=20, choices=DonationStatus.choices)
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
        verbose_name="alterado por",
    )
    note = models.TextField("observação", blank=True)
    created_at = models.DateTimeField("data", auto_now_add=True)

    class Meta:
        verbose_name = "histórico de status da doação"
        verbose_name_plural = "históricos de status das doações"
        ordering = ["created_at", "id"]

    def __str__(self):
        return f"{self.donation}: {self.from_status or '—'} → {self.to_status}"
