from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models, transaction
from django.db.models import Q
from django.utils import timezone

from accounts.models import Role
from catalog.models import ConditionLevel
from core.models import TimeStampedModel
from core.status import ensure_transition

from .storage import ItemPhotoStorage


class TechnicalReport(models.Model):
    """Laudo técnico do equipamento doado (RF10). Um por doação."""

    donation = models.OneToOneField(
        "donations.Donation",
        on_delete=models.PROTECT,
        related_name="technical_report",
        verbose_name="doação",
    )
    technician = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="technical_reports",
        verbose_name="técnico",
    )
    description = models.TextField("laudo")
    recycled_parts_notes = models.TextField(
        "partes enviadas à reciclagem",
        blank=True,
        help_text="Partes sem aproveitamento que não viraram itens (UC02, passo 6).",
    )
    created_at = models.DateTimeField("criado em", auto_now_add=True)
    completed_at = models.DateTimeField("concluído em", null=True, blank=True)

    class Meta:
        verbose_name = "laudo técnico"
        verbose_name_plural = "laudos técnicos"

    def __str__(self):
        return f"Laudo da {self.donation}"


class ItemStatus(models.TextChoices):
    """Ciclo de vida do item (seção 6.3.2)."""

    IDENTIFIED = "IDENTIFIED", "Identificado"
    IN_REPAIR = "IN_REPAIR", "Em reparo"
    IN_STOCK = "IN_STOCK", "Em estoque"
    LISTED = "LISTED", "No catálogo"
    RESERVED = "RESERVED", "Reservado"
    SOLD = "SOLD", "Vendido"
    RECYCLED = "RECYCLED", "Reciclado"


# Próximos status permitidos; status ausentes são finais.
ITEM_TRANSITIONS = {
    ItemStatus.IDENTIFIED: {ItemStatus.IN_STOCK, ItemStatus.IN_REPAIR, ItemStatus.RECYCLED},
    ItemStatus.IN_REPAIR: {ItemStatus.IN_STOCK, ItemStatus.RECYCLED},
    ItemStatus.IN_STOCK: {ItemStatus.LISTED},
    # Voltar ao estoque é a retirada do catálogo pelo administrador (RF21–22).
    ItemStatus.LISTED: {ItemStatus.RESERVED, ItemStatus.IN_STOCK},
    ItemStatus.RESERVED: {ItemStatus.SOLD, ItemStatus.LISTED},
}

# Destino obrigatório ao sair de "Identificado", conforme o nível (6.3.2, RN14).
FIRST_DESTINATION = {
    ConditionLevel.A: ItemStatus.IN_STOCK,
    ConditionLevel.B: ItemStatus.IN_STOCK,
    ConditionLevel.C: ItemStatus.IN_REPAIR,
    ConditionLevel.D: ItemStatus.RECYCLED,
}

PRICED_STATUSES = [ItemStatus.LISTED, ItemStatus.RESERVED, ItemStatus.SOLD]
DATA_WIPE_REQUIRED_FOR = {ItemStatus.LISTED, ItemStatus.RECYCLED}


class Item(TimeStampedModel):
    """Peça, componente ou equipamento aproveitado de uma doação (RF11)."""

    donation = models.ForeignKey(
        "donations.Donation",
        on_delete=models.PROTECT,
        related_name="items",
        verbose_name="doação",
    )
    category = models.ForeignKey(
        "catalog.Category",
        on_delete=models.PROTECT,
        related_name="items",
        verbose_name="categoria",
    )
    description = models.TextField("descrição")
    public_description = models.TextField(
        "descrição pública revisada", blank=True,
        help_text="Texto aprovado pelo administrador, separado da descrição interna.",
    )
    public_report = models.TextField(
        "resumo técnico público revisado", blank=True,
        help_text="Não incluir nome, contato ou dados pessoais do doador.",
    )
    condition_level = models.CharField(
        "nível de conservação", max_length=1, choices=ConditionLevel.choices
    )
    status = models.CharField(
        "status", max_length=20, choices=ItemStatus.choices, default=ItemStatus.IDENTIFIED
    )
    suggested_price = models.DecimalField(
        "preço sugerido (R$)",
        max_digits=10,
        decimal_places=2,
        help_text="Referência da categoria × percentual do nível, gravado na triagem (RN06).",
    )
    sale_price = models.DecimalField(
        "preço de venda (R$)",
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        help_text="Definido pelo administrador (RN15).",
    )
    data_wiped_at = models.DateTimeField("dados apagados em", null=True, blank=True)
    data_wipe_notes = models.CharField(
        "método de apagamento", max_length=255, blank=True, help_text="RN13."
    )
    registered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="registered_items",
        verbose_name="registrado por",
    )

    class Meta:
        verbose_name = "item"
        verbose_name_plural = "itens"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "category"], name="item_status_category_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(status__in=ItemStatus.values), name="laboratory_item_status_valid"
            ),
            models.CheckConstraint(
                condition=Q(condition_level__in=ConditionLevel.values),
                name="laboratory_item_condition_level_valid",
            ),
            models.CheckConstraint(
                condition=Q(suggested_price__gte=0),
                name="laboratory_item_suggested_price_non_negative",
            ),
            models.CheckConstraint(
                condition=Q(sale_price__isnull=True) | Q(sale_price__gt=0),
                name="laboratory_item_sale_price_positive",
            ),
            # Item no catálogo, reservado ou vendido sempre tem preço de venda.
            models.CheckConstraint(
                condition=~Q(status__in=PRICED_STATUSES) | Q(sale_price__isnull=False),
                name="laboratory_item_priced_when_listed",
            ),
            # Nível D só pode estar identificado ou reciclado (RN12, RN14).
            models.CheckConstraint(
                condition=~Q(condition_level=ConditionLevel.D)
                | Q(status__in=[ItemStatus.IDENTIFIED, ItemStatus.RECYCLED]),
                name="laboratory_item_level_d_not_sellable",
            ),
        ]

    def __str__(self):
        return f"Item #{self.pk}: {self.category} ({self.condition_level})"

    def save(self, *args, **kwargs):
        adding = self._state.adding
        with transaction.atomic():
            super().save(*args, **kwargs)
            if adding:
                ItemStatusHistory.objects.create(
                    item=self,
                    from_status="",
                    to_status=self.status,
                    changed_by=self.registered_by,
                    note="Item registrado na triagem.",
                )

    @transaction.atomic
    def change_status(self, new_status, *, by, note="", **updates):
        """Único caminho para mudar o status: valida as regras e grava o histórico.

        `updates` permite gravar junto campos da mesma operação, por exemplo
        `sale_price` ao publicar ou `data_wiped_at` antes da reciclagem.
        """
        item = Item.objects.select_for_update().select_related("category").get(pk=self.pk)
        previous = item.status
        for field, value in updates.items():
            setattr(item, field, value)

        ensure_transition(ITEM_TRANSITIONS, ItemStatus, previous, new_status, "item")
        item._check_business_rules(previous, new_status, note, by=by)

        item.status = new_status
        item.save(update_fields=["status", "updated_at", *updates])
        ItemStatusHistory.objects.create(
            item=item,
            from_status=previous,
            to_status=new_status,
            changed_by=by,
            note=note,
        )
        self.refresh_from_db()

    def _check_business_rules(self, previous, new_status, note="", *, by=None):
        if previous == ItemStatus.IDENTIFIED:
            expected = FIRST_DESTINATION[ConditionLevel(self.condition_level)]
            if new_status != expected:
                raise ValidationError(
                    f"Item de nível {self.condition_level} deve ir para "
                    f"{ItemStatus(expected).label} após a triagem.",
                    code="invalid_destination",
                )
        if (
            new_status in DATA_WIPE_REQUIRED_FOR
            and self.category.requires_data_wipe
            and self.data_wiped_at is None
        ):
            raise ValidationError(
                "Registre o apagamento seguro dos dados antes de publicar ou reciclar (RN13).",
                code="data_wipe_required",
            )
        if new_status == ItemStatus.LISTED and self.sale_price is None:
            raise ValidationError(
                "Defina o preço de venda antes de publicar o item.",
                code="sale_price_required",
            )
        if previous == ItemStatus.IN_STOCK and new_status == ItemStatus.LISTED:
            if getattr(by, "role", None) != Role.ADMIN:
                raise ValidationError(
                    "Somente administradores podem publicar itens no catálogo.",
                    code="admin_required",
                )
            if not TechnicalReport.objects.filter(donation_id=self.donation_id).exists():
                raise ValidationError(
                    "O item só pode ser publicado com o laudo técnico registrado.",
                    code="report_required",
                )
            if self.sale_price != self.suggested_price and not note.strip():
                raise ValidationError(
                    "Informe a justificativa ao definir um preço diferente do sugerido.",
                    code="price_justification_required",
                )
        if previous == ItemStatus.LISTED and new_status == ItemStatus.IN_STOCK:
            if getattr(by, "role", None) != Role.ADMIN:
                raise ValidationError(
                    "Somente administradores podem retirar itens do catálogo.",
                    code="admin_required",
                )
            if not note.strip():
                raise ValidationError(
                    "Informe o motivo da retirada do catálogo.",
                    code="unpublish_reason_required",
                )

    @transaction.atomic
    def edit_listing(self, *, by, sale_price, public_description, public_report, note=""):
        """Altera preço e textos públicos de um item no catálogo (RF21–22).

        Só vale para item "No catálogo": reservado tem pedido com o preço já
        fixado, e vendido é final. A alteração entra no histórico sem mudar o
        status, com o que mudou e a justificativa.
        """
        item = Item.objects.select_for_update().get(pk=self.pk)
        if getattr(by, "role", None) != Role.ADMIN:
            raise ValidationError(
                "Somente administradores podem alterar itens do catálogo.",
                code="admin_required",
            )
        if item.status != ItemStatus.LISTED:
            raise ValidationError(
                "Só é possível alterar um item que está no catálogo. "
                "Item reservado volta a ser editável se o pedido for cancelado ou expirar.",
                code="not_listed",
            )

        changes = []
        if sale_price != item.sale_price:
            changes.append(f"preço {_money(item.sale_price)} → {_money(sale_price)}")
            if sale_price != item.suggested_price and not note.strip():
                raise ValidationError(
                    "Informe a justificativa ao definir um preço diferente do sugerido.",
                    code="price_justification_required",
                )
        if public_description != item.public_description:
            changes.append("descrição pública")
        if public_report != item.public_report:
            changes.append("resumo técnico público")
        if not changes:
            raise ValidationError("Nenhuma alteração para salvar.", code="no_changes")

        item.sale_price = sale_price
        item.public_description = public_description
        item.public_report = public_report
        item.save(update_fields=["sale_price", "public_description", "public_report", "updated_at"])
        summary = "Anúncio alterado: " + "; ".join(changes) + "."
        if note.strip():
            summary += f" Justificativa: {note.strip()}"
        ItemStatusHistory.objects.create(
            item=item,
            from_status=item.status,
            to_status=item.status,
            changed_by=by,
            note=summary,
        )
        self.refresh_from_db()


def _money(value):
    """R$ 1.234,56, para o texto do histórico."""
    text = f"{value:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return f"R$ {text}"


class ItemPhoto(models.Model):
    item = models.ForeignKey(
        Item, on_delete=models.CASCADE, related_name="photos", verbose_name="item"
    )
    image = models.ImageField("foto", upload_to="items/%Y/%m/", storage=ItemPhotoStorage())
    created_at = models.DateTimeField("enviada em", auto_now_add=True)

    class Meta:
        verbose_name = "foto do item"
        verbose_name_plural = "fotos do item"
        ordering = ["created_at", "id"]


class ItemStatusHistory(models.Model):
    """Registro de cada mudança de status do item. Somente inserção.

    `note` também guarda a justificativa quando o administrador altera o
    preço sugerido ao publicar (UC03).
    """

    item = models.ForeignKey(
        Item, on_delete=models.PROTECT, related_name="status_history", verbose_name="item"
    )
    from_status = models.CharField(
        "status anterior", max_length=20, choices=ItemStatus.choices, blank=True
    )
    to_status = models.CharField("novo status", max_length=20, choices=ItemStatus.choices)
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
        verbose_name = "histórico de status do item"
        verbose_name_plural = "históricos de status dos itens"
        ordering = ["created_at", "id"]

    def __str__(self):
        return f"{self.item}: {self.from_status or '—'} → {self.to_status}"


class RepairUpdate(models.Model):
    """Andamento do reparo de um item (RF12)."""

    item = models.ForeignKey(
        Item, on_delete=models.PROTECT, related_name="repair_updates", verbose_name="item"
    )
    technician = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="repair_updates",
        verbose_name="técnico",
    )
    note = models.TextField("andamento")
    created_at = models.DateTimeField("data", auto_now_add=True)

    class Meta:
        verbose_name = "andamento de reparo"
        verbose_name_plural = "andamentos de reparo"
        ordering = ["created_at", "id"]


class RecyclingRecord(models.Model):
    """Envio à reciclagem de um equipamento, parte ou item (RF13)."""

    donation = models.ForeignKey(
        "donations.Donation",
        on_delete=models.PROTECT,
        related_name="recycling_records",
        verbose_name="doação",
    )
    item = models.OneToOneField(
        Item,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="recycling_record",
        verbose_name="item",
        help_text="Vazio quando o registro se refere ao equipamento ou a partes que não viraram item.",
    )
    technician = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="recycling_records",
        verbose_name="técnico",
    )
    description = models.TextField("descrição")
    recycled_at = models.DateTimeField("enviado em", default=timezone.now)
    created_at = models.DateTimeField("registrado em", auto_now_add=True)

    class Meta:
        verbose_name = "registro de reciclagem"
        verbose_name_plural = "registros de reciclagem"
        ordering = ["-recycled_at"]
