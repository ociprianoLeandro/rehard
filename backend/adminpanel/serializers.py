"""Respostas da área do administrador (RH-18).

Mostram só o que a operação precisa: nome e e-mail de doadores e compradores,
nunca senha, consentimento ou dados de Pix (copia e cola, QR Code).
"""

from decimal import Decimal

from django.urls import reverse
from rest_framework import serializers

from donations.models import Donation, DonationStatusHistory
from laboratory.catalog_serializers import item_name
from laboratory.models import Item
from orders.models import Order, Payment
from wallet.models import PointTransaction, PointTransactionKind


class PersonSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    name = serializers.CharField(read_only=True)
    email = serializers.EmailField(read_only=True)


def display_name(item):
    return item_name(item.public_description or item.description) or item.category.name


class ItemBriefSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = Item
        fields = ("id", "name", "condition_level", "status", "status_label", "sale_price")
        read_only_fields = fields

    def get_name(self, item):
        return display_name(item)


# Doações


class AdminDonationSummarySerializer(serializers.ModelSerializer):
    donor = PersonSerializer(read_only=True)
    category_name = serializers.CharField(source="category.name", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = Donation
        fields = (
            "id", "donor", "category_name", "description", "status", "status_label",
            "created_at", "received_at",
        )
        read_only_fields = fields


class AdminDonationHistorySerializer(serializers.ModelSerializer):
    status = serializers.CharField(source="to_status", read_only=True)
    status_label = serializers.CharField(source="get_to_status_display", read_only=True)
    changed_by = serializers.SerializerMethodField()

    class Meta:
        model = DonationStatusHistory
        fields = ("id", "status", "status_label", "changed_by", "note", "created_at")
        read_only_fields = fields

    def get_changed_by(self, entry):
        return entry.changed_by.name if entry.changed_by else None


class AdminDonationDetailSerializer(AdminDonationSummarySerializer):
    photos = serializers.SerializerMethodField()
    status_history = AdminDonationHistorySerializer(many=True, read_only=True)
    technical_report = serializers.SerializerMethodField()
    items = ItemBriefSerializer(many=True, read_only=True)
    credit = serializers.SerializerMethodField()
    donor_summary = serializers.SerializerMethodField()
    received_by = serializers.SerializerMethodField()

    class Meta(AdminDonationSummarySerializer.Meta):
        fields = AdminDonationSummarySerializer.Meta.fields + (
            "reported_defect", "declared_condition", "estimated_points", "received_by",
            "photos", "status_history", "technical_report", "items", "credit", "donor_summary",
        )
        read_only_fields = fields

    def get_photos(self, donation):
        return [
            {
                "id": photo.pk,
                "url": reverse(
                    "adminpanel:donation-photo",
                    kwargs={"donation_id": donation.pk, "photo_id": photo.pk},
                ),
            }
            for photo in donation.photos.all()
        ]

    def get_received_by(self, donation):
        return donation.received_by.name if donation.received_by else None

    def get_technical_report(self, donation):
        report = getattr(donation, "technical_report", None)
        if report is None:
            return None
        return {
            "technician": report.technician.name,
            "description": report.description,
            "recycled_parts_notes": report.recycled_parts_notes,
            "created_at": report.created_at,
            "completed_at": report.completed_at,
        }

    def get_credit(self, donation):
        credit = next(
            (
                movement for movement in donation.point_transactions.all()
                if movement.kind == PointTransactionKind.DONATION_CREDIT
            ),
            None,
        )
        if credit is None:
            return None
        return {"points": credit.points, "created_at": credit.created_at}

    def get_donor_summary(self, donation):
        return self.context["donor_summary"]


# Pedidos


class AdminOrderSummarySerializer(serializers.ModelSerializer):
    buyer = PersonSerializer(read_only=True)
    item = ItemBriefSerializer(read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    needs_check = serializers.BooleanField(read_only=True, default=False)

    class Meta:
        model = Order
        fields = (
            "id", "buyer", "item", "total", "status", "status_label",
            "created_at", "expires_at", "paid_at", "needs_check",
        )
        read_only_fields = fields


class AdminPaymentSerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = Payment
        fields = (
            "id", "provider", "external_id", "status", "status_label", "amount",
            "created_at", "expires_at", "confirmed_at",
        )
        read_only_fields = fields


class AdminOrderDetailSerializer(AdminOrderSummarySerializer):
    payments = AdminPaymentSerializer(many=True, read_only=True)
    timeline = serializers.SerializerMethodField()

    class Meta(AdminOrderSummarySerializer.Meta):
        fields = AdminOrderSummarySerializer.Meta.fields + (
            "item_price", "points_used", "discount_amount", "pix_creation_started_at",
            "payments", "timeline",
        )
        read_only_fields = fields

    def get_timeline(self, order):
        events = [(order.created_at, "Reserva criada")]
        if order.pix_creation_started_at:
            events.append((order.pix_creation_started_at, "Criação da cobrança Pix iniciada"))
        for payment in order.payments.all():
            events.append((payment.created_at, f"Cobrança Pix registrada ({payment.provider})"))
            if payment.confirmed_at:
                events.append((payment.confirmed_at, "Pagamento confirmado pelo provedor"))
        if order.paid_at:
            events.append((order.paid_at, "Pedido pago"))
        events.sort(key=lambda event: event[0])
        return [{"at": at, "label": label} for at, label in events]


# Pontos


class AdminPointTransactionSerializer(serializers.ModelSerializer):
    user = PersonSerializer(source="wallet.user", read_only=True)
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)

    class Meta:
        model = PointTransaction
        fields = (
            "id", "created_at", "user", "kind", "kind_label", "points", "balance_after",
            "donation", "order", "description",
        )
        read_only_fields = fields


# Estoque e publicação


def item_photo_urls(item):
    return [
        {
            "id": photo.pk,
            "url": reverse("triage:item-photo", kwargs={"item_id": item.pk, "photo_id": photo.pk}),
        }
        for photo in item.photos.all()
    ]


class AdminItemSummarySerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    category_name = serializers.CharField(source="category.name", read_only=True)
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = Item
        fields = (
            "id", "name", "category_name", "condition_level", "status", "status_label",
            "suggested_price", "sale_price", "donation", "created_at", "updated_at",
        )
        read_only_fields = fields

    def get_name(self, item):
        return display_name(item)


class AdminItemDetailSerializer(AdminItemSummarySerializer):
    photos = serializers.SerializerMethodField()
    technical_report = serializers.SerializerMethodField()
    status_history = serializers.SerializerMethodField()
    repair_updates = serializers.SerializerMethodField()
    requires_data_wipe = serializers.BooleanField(source="category.requires_data_wipe", read_only=True)
    registered_by = serializers.CharField(source="registered_by.name", read_only=True)

    class Meta(AdminItemSummarySerializer.Meta):
        fields = AdminItemSummarySerializer.Meta.fields + (
            "description", "public_description", "public_report", "registered_by",
            "requires_data_wipe", "data_wiped_at", "data_wipe_notes", "photos",
            "technical_report", "status_history", "repair_updates",
        )
        read_only_fields = fields

    def get_photos(self, item):
        return item_photo_urls(item)

    def get_technical_report(self, item):
        report = getattr(item.donation, "technical_report", None)
        if report is None:
            return None
        return {
            "technician": report.technician.name,
            "description": report.description,
            "completed_at": report.completed_at,
        }

    def get_status_history(self, item):
        return [
            {
                "id": entry.pk,
                "status": entry.to_status,
                "status_label": entry.get_to_status_display(),
                "changed_by": entry.changed_by.name if entry.changed_by else None,
                "note": entry.note,
                "created_at": entry.created_at,
            }
            for entry in item.status_history.all()
        ]

    def get_repair_updates(self, item):
        return [
            {"id": update.pk, "technician": update.technician.name, "note": update.note,
             "created_at": update.created_at}
            for update in item.repair_updates.all()
        ]


class PublishItemSerializer(serializers.Serializer):
    """Mesmos campos e limites do formulário de publicação do Django Admin (UC03)."""

    public_description = serializers.CharField(max_length=2000)
    public_report = serializers.CharField(max_length=5000)
    sale_price = serializers.DecimalField(
        max_digits=10, decimal_places=2, min_value=Decimal("0.01"),
        error_messages={"min_value": "Informe um preço maior que zero."},
    )
    justification = serializers.CharField(required=False, allow_blank=True, max_length=2000)


class EditListingSerializer(PublishItemSerializer):
    """Alteração de item já publicado: mesmos campos e limites da publicação."""


class UnpublishItemSerializer(serializers.Serializer):
    reason = serializers.CharField(
        max_length=2000,
        error_messages={"blank": "Informe o motivo da retirada do catálogo."},
    )
