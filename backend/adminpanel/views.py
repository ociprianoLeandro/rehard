"""Consultas da área do administrador (RH-18).

Rotas exclusivas da função ADMIN (`IsPlatformAdmin`). Leem dados de todos os
usuários, sem afrouxar as rotas de cada dono (`IsOwner`), que seguem iguais.
As escritas são só as do catálogo: publicar, alterar e retirar itens (UC03).
"""

from datetime import timedelta
from pathlib import Path

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Count, Exists, OuterRef, Q, Sum
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework.exceptions import ValidationError
from rest_framework.generics import ListAPIView, RetrieveAPIView
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsPlatformAdmin
from donations.models import Donation, DonationPhoto, DonationStatus
from donations.registration import PHOTO_TYPES
from donations.views import DonationPagination
from laboratory.models import Item, ItemStatus, ItemStatusHistory
from orders.models import Order, OrderStatus
from wallet.models import PointTransaction, PointTransactionKind, Wallet

from .overview import DEFAULT_PERIOD, LATEST_ORDERS, PERIOD_CHOICES, build_overview, orders_to_check
from .serializers import (
    AdminDonationDetailSerializer,
    AdminDonationSummarySerializer,
    AdminItemDetailSerializer,
    AdminItemSummarySerializer,
    AdminOrderDetailSerializer,
    AdminOrderSummarySerializer,
    AdminPointTransactionSerializer,
    EditListingSerializer,
    PublishItemSerializer,
    UnpublishItemSerializer,
)


class AdminPagination(DonationPagination):
    page_size = 20


def choice_param(request, name, choices, message):
    value = request.query_params.get(name, "")
    if value and value not in choices:
        raise ValidationError({name: message})
    return value


def period_param(request):
    raw = request.query_params.get("days", str(DEFAULT_PERIOD))
    if not raw.isdigit() or int(raw) not in PERIOD_CHOICES:
        options = ", ".join(str(days) for days in PERIOD_CHOICES)
        raise ValidationError({"days": f"Escolha um período de {options} dias."})
    return int(raw)


def search_filter(term, *, id_field, text_fields):
    """Número procura pelo identificador; texto procura nos campos informados."""
    term = term.strip()
    if not term:
        return Q()
    query = Q()
    for field in text_fields:
        query |= Q(**{f"{field}__icontains": term})
    digits = term.lstrip("#")
    if digits.isdigit():
        query |= Q(**{id_field: int(digits)})
    return query


def with_check_flag(orders):
    return orders.annotate(
        needs_check=Exists(orders_to_check().filter(pk=OuterRef("pk")))
    )


class AdminView(APIView):
    permission_classes = [IsPlatformAdmin]


@method_decorator(never_cache, name="dispatch")
class OverviewView(AdminView):
    def get(self, request):
        days = period_param(request)
        data = build_overview(days)
        latest = with_check_flag(
            Order.objects.select_related("buyer", "item", "item__category")
        ).order_by("-created_at", "-id")[:LATEST_ORDERS]
        data["latest_orders"] = AdminOrderSummarySerializer(latest, many=True).data
        return Response(data)


@method_decorator(never_cache, name="dispatch")
class DonationListView(ListAPIView):
    permission_classes = [IsPlatformAdmin]
    serializer_class = AdminDonationSummarySerializer
    pagination_class = AdminPagination

    def get_queryset(self):
        params = self.request.query_params
        status = choice_param(
            self.request, "status", DonationStatus.values, "Selecione um status de doação válido."
        )
        donations = Donation.objects.select_related("donor", "category")
        if status:
            donations = donations.filter(status=status)
        donations = donations.filter(search_filter(
            params.get("search", ""),
            id_field="pk",
            text_fields=("donor__name", "donor__email", "category__name", "description"),
        ))
        return donations.order_by("-created_at", "-id")

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        counts = dict(
            Donation.objects.values_list("status").annotate(total=Count("id")).values_list(
                "status", "total"
            )
        )
        response.data["status_counts"] = {
            "ALL": sum(counts.values()),
            **{value: counts.get(value, 0) for value in DonationStatus.values},
        }
        return response


@method_decorator(never_cache, name="dispatch")
class DonationDetailView(RetrieveAPIView):
    permission_classes = [IsPlatformAdmin]
    serializer_class = AdminDonationDetailSerializer
    lookup_url_kwarg = "donation_id"
    queryset = Donation.objects.select_related(
        "donor", "category", "received_by", "technical_report__technician"
    ).prefetch_related(
        "photos", "status_history__changed_by", "items__category", "point_transactions"
    )

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if "donation_id" in self.kwargs:
            donor_id = get_object_or_404(
                Donation.objects.only("donor_id"), pk=self.kwargs["donation_id"]
            ).donor_id
            wallet = Wallet.objects.filter(user_id=donor_id).only("balance").first()
            context["donor_summary"] = {
                "donations": Donation.objects.filter(donor_id=donor_id).count(),
                "completed": Donation.objects.filter(
                    donor_id=donor_id, status=DonationStatus.COMPLETED
                ).count(),
                "balance": wallet.balance if wallet else 0,
            }
        return context


@method_decorator(never_cache, name="dispatch")
class DonationPhotoView(AdminView):
    def get(self, request, donation_id, photo_id):
        photo = get_object_or_404(DonationPhoto, pk=photo_id, donation_id=donation_id)
        try:
            file = photo.image.storage.open(photo.image.name, "rb")
        except FileNotFoundError as exc:
            raise Http404 from exc
        suffix = Path(photo.image.name).suffix.lower()
        _, content_type = PHOTO_TYPES.get(suffix, (None, "application/octet-stream"))
        response = FileResponse(file, content_type=content_type)
        response["X-Content-Type-Options"] = "nosniff"
        return response


@method_decorator(never_cache, name="dispatch")
class OrderListView(ListAPIView):
    permission_classes = [IsPlatformAdmin]
    serializer_class = AdminOrderSummarySerializer
    pagination_class = AdminPagination

    def get_queryset(self):
        params = self.request.query_params
        status = choice_param(
            self.request, "status", OrderStatus.values, "Selecione um status de pedido válido."
        )
        orders = with_check_flag(Order.objects.select_related("buyer", "item", "item__category"))
        if status:
            orders = orders.filter(status=status)
        if params.get("check") == "1":
            orders = orders.filter(needs_check=True)
        orders = orders.filter(search_filter(
            params.get("search", ""),
            id_field="pk",
            text_fields=("buyer__name", "buyer__email"),
        ))
        return orders.order_by("-created_at", "-id")

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        counts = dict(
            Order.objects.values_list("status").annotate(total=Count("id")).values_list(
                "status", "total"
            )
        )
        response.data["status_counts"] = {
            "ALL": sum(counts.values()),
            **{value: counts.get(value, 0) for value in OrderStatus.values},
            "CHECK": orders_to_check().count(),
        }
        return response


@method_decorator(never_cache, name="dispatch")
class OrderDetailView(RetrieveAPIView):
    permission_classes = [IsPlatformAdmin]
    serializer_class = AdminOrderDetailSerializer
    lookup_url_kwarg = "order_id"

    def get_queryset(self):
        return with_check_flag(
            Order.objects.select_related("buyer", "item", "item__category")
        ).prefetch_related("payments")


@method_decorator(never_cache, name="dispatch")
class PointTransactionListView(ListAPIView):
    permission_classes = [IsPlatformAdmin]
    serializer_class = AdminPointTransactionSerializer
    pagination_class = AdminPagination

    def get_queryset(self):
        params = self.request.query_params
        kind = choice_param(
            self.request, "kind", PointTransactionKind.values, "Selecione um tipo válido."
        )
        movements = PointTransaction.objects.select_related("wallet__user")
        if kind:
            movements = movements.filter(kind=kind)
        movements = movements.filter(search_filter(
            params.get("search", ""),
            id_field="wallet__user_id",
            text_fields=("wallet__user__name", "wallet__user__email"),
        ))
        return movements.order_by("-created_at", "-id")

    def list(self, request, *args, **kwargs):
        days = period_param(request)
        response = super().list(request, *args, **kwargs)
        since = timezone.now() - timedelta(days=days)
        recent = PointTransaction.objects.filter(created_at__gte=since)

        def total(queryset):
            return queryset.aggregate(total=Sum("points"))["total"] or 0

        response.data["totals"] = {
            "days": days,
            "credited": total(recent.filter(kind=PointTransactionKind.DONATION_CREDIT)),
            "used": total(recent.filter(kind=PointTransactionKind.PURCHASE_DEBIT)),
            "balance": Wallet.objects.aggregate(total=Sum("balance"))["total"] or 0,
        }
        return response


# Estoque e publicação (UC03)


ITEM_QUERYSET = Item.objects.select_related(
    "category", "registered_by", "donation__technical_report__technician"
)


@method_decorator(never_cache, name="dispatch")
class ItemListView(ListAPIView):
    permission_classes = [IsPlatformAdmin]
    serializer_class = AdminItemSummarySerializer
    pagination_class = AdminPagination

    def get_queryset(self):
        params = self.request.query_params
        status = choice_param(
            self.request, "status", ItemStatus.values, "Selecione um status de item válido."
        )
        items = ITEM_QUERYSET
        if status:
            items = items.filter(status=status)
        items = items.filter(search_filter(
            params.get("search", ""),
            id_field="pk",
            text_fields=("description", "public_description", "category__name"),
        ))
        # Para publicar: os mais antigos primeiro, como uma fila.
        if status == ItemStatus.IN_STOCK:
            return items.order_by("updated_at", "id")
        return items.order_by("-updated_at", "-id")

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        counts = dict(
            Item.objects.values_list("status").annotate(total=Count("id")).values_list(
                "status", "total"
            )
        )
        response.data["status_counts"] = {
            "ALL": sum(counts.values()),
            **{value: counts.get(value, 0) for value in ItemStatus.values},
        }
        return response


def item_detail(pk):
    item = get_object_or_404(
        ITEM_QUERYSET.prefetch_related(
            "photos", "status_history__changed_by", "repair_updates__technician"
        ),
        pk=pk,
    )
    return AdminItemDetailSerializer(item).data


@method_decorator(never_cache, name="dispatch")
class ItemDetailView(AdminView):
    def get(self, request, item_id):
        return Response(item_detail(item_id))


@method_decorator(never_cache, name="dispatch")
class PublishItemView(AdminView):
    """Publica um item em estoque com preço, como a ação do Django Admin.

    As regras ficam em `Item.change_status`: só administrador publica, exige
    laudo, apagamento de dados quando a categoria pede e justificativa se o
    preço diferir do sugerido (RN06, RN13, RN15).
    """

    def post(self, request, item_id):
        form = PublishItemSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        try:
            with transaction.atomic():
                item = get_object_or_404(Item.objects.select_for_update(), pk=item_id)
                if item.status != ItemStatus.IN_STOCK:
                    raise ValidationError({"detail": ["Somente itens em estoque podem ser publicados."]})
                item.change_status(
                    ItemStatus.LISTED,
                    by=request.user,
                    sale_price=data["sale_price"],
                    public_description=data["public_description"].strip(),
                    public_report=data["public_report"].strip(),
                    note=data.get("justification", "").strip(),
                )
        except DjangoValidationError as exc:
            raise ValidationError({"detail": exc.messages}) from exc
        return Response(item_detail(item_id))


@method_decorator(never_cache, name="dispatch")
class EditListingView(AdminView):
    """Altera preço e textos públicos de um item no catálogo (RF21–22)."""

    def post(self, request, item_id):
        item = get_object_or_404(Item, pk=item_id)
        form = EditListingSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        data = form.validated_data
        try:
            item.edit_listing(
                by=request.user,
                sale_price=data["sale_price"],
                public_description=data["public_description"].strip(),
                public_report=data["public_report"].strip(),
                note=data.get("justification", "").strip(),
            )
        except DjangoValidationError as exc:
            raise ValidationError({"detail": exc.messages}) from exc
        return Response(item_detail(item_id))


@method_decorator(never_cache, name="dispatch")
class UnpublishItemView(AdminView):
    """Retira um item do catálogo e o devolve ao estoque, com motivo no histórico.

    Preço e textos ficam guardados para uma nova publicação. Item reservado
    não sai: o pedido em aberto precisa ser pago, cancelado ou expirar antes.
    """

    def post(self, request, item_id):
        form = UnpublishItemSerializer(data=request.data)
        form.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                item = get_object_or_404(Item.objects.select_for_update(), pk=item_id)
                if item.status == ItemStatus.RESERVED:
                    raise ValidationError({"detail": [
                        "Item reservado não pode sair do catálogo. Aguarde o pedido ser pago, cancelado ou expirar."
                    ]})
                if item.status != ItemStatus.LISTED:
                    raise ValidationError({"detail": ["Somente itens no catálogo podem ser retirados."]})
                item.change_status(
                    ItemStatus.IN_STOCK, by=request.user, note=form.validated_data["reason"].strip()
                )
        except DjangoValidationError as exc:
            raise ValidationError({"detail": exc.messages}) from exc
        return Response(item_detail(item_id))


@method_decorator(never_cache, name="dispatch")
class ProfileView(AdminView):
    """Dados da conta do administrador logado, para a tela Meu perfil."""

    def get(self, request):
        user = request.user
        published = ItemStatusHistory.objects.filter(
            changed_by=user, from_status=ItemStatus.IN_STOCK, to_status=ItemStatus.LISTED
        )
        last = published.order_by("-created_at").first()
        return Response({
            "name": user.name,
            "email": user.email,
            "role": user.role,
            "role_label": user.get_role_display(),
            "date_joined": user.date_joined,
            "last_login": user.last_login,
            "published_items": published.count(),
            "last_published_at": last.created_at if last else None,
        })
