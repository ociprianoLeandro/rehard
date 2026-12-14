"""API de pedidos: checkout, reserva, consulta e cancelamento (RH-11).

Todas as rotas exigem login (padrão do projeto) e cada usuário só vê os
próprios pedidos. A confirmação do pagamento e o débito dos pontos ficam na
RH-12. As regras estão em `orders.services`.
"""

from django.core.exceptions import ValidationError as DomainValidationError
from rest_framework.permissions import AllowAny
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.generics import ListAPIView
from rest_framework.response import Response
from rest_framework.views import APIView

from donations.views import DonationPagination
from laboratory.models import Item

from . import services, pix
from .models import Order, OrderStatus
from .serializers import CheckoutItemSerializer, OrderInputSerializer, OrderSerializer


def domain_error(exc):
    if getattr(exc, "code", None) == "not_found":
        return Http404(exc.messages[0])
    if hasattr(exc, "message_dict"):
        return ValidationError(exc.message_dict)
    return ValidationError({"detail": exc.messages})


def own_orders(user):
    return Order.objects.filter(buyer=user).select_related("item__category")


@method_decorator(never_cache, name="dispatch")
class CheckoutView(APIView):
    """GET /api/orders/checkout/<item>/: resumo antes de reservar (UC04, passo 4)."""

    def get(self, request, item_id):
        services.expire_stale_orders(
            Order.objects.filter(item_id=item_id) | Order.objects.filter(buyer=request.user)
        )
        item = get_object_or_404(
            Item.objects.select_related("category"),
            pk=item_id,
            status__in=services.PUBLIC_ITEM_STATUSES,
        )
        try:
            policy = services.current_policy()
        except DomainValidationError as exc:
            raise domain_error(exc)
        quote = services.points_quote(request.user, item.sale_price, policy)
        pending = (
            own_orders(request.user).filter(status=OrderStatus.AWAITING_PAYMENT).first()
        )
        return Response({
            "item": CheckoutItemSerializer(item).data,
            "points": {
                "balance": quote.balance,
                "committed": quote.committed,
                "available": quote.available,
                "max_points": quote.max_points,
                "point_value": str(quote.point_value),
                "max_discount_rate": str(quote.max_discount_rate),
            },
            "reservation_minutes": policy.reservation_minutes,
            "pending_order": OrderSerializer(pending).data if pending else None,
        })


@method_decorator(never_cache, name="dispatch")
class OrderCollectionView(ListAPIView):
    """GET lista os pedidos do usuário; POST reserva um item e cria o pedido."""

    serializer_class = OrderSerializer
    pagination_class = DonationPagination

    def get_queryset(self):
        services.expire_stale_orders(Order.objects.filter(buyer=self.request.user))
        return own_orders(self.request.user)

    def post(self, request):
        data = OrderInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            order, created = services.create_order(
                request.user, data.validated_data["item"], data.validated_data["points"]
            )
        except DomainValidationError as exc:
            raise domain_error(exc)
        order = own_orders(request.user).get(pk=order.pk)
        return Response(
            OrderSerializer(order).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


@method_decorator(never_cache, name="dispatch")
class OrderDetailView(APIView):
    def get(self, request, pk):
        services.expire_stale_orders(Order.objects.filter(pk=pk, buyer=request.user))
        order = get_object_or_404(own_orders(request.user), pk=pk)
        return Response(OrderSerializer(order).data)


class OrderCancelView(APIView):
    """POST /api/orders/<id>/cancel/: desiste de um pedido não pago."""

    def post(self, request, pk):
        services.expire_stale_orders(Order.objects.filter(pk=pk, buyer=request.user))
        order = get_object_or_404(own_orders(request.user), pk=pk)
        try:
            services.cancel_order(order, by=request.user)
        except DomainValidationError as exc:
            raise domain_error(exc)
        return Response(OrderSerializer(own_orders(request.user).get(pk=pk)).data)


class GeneratePixView(APIView):
    """POST: cria ou reutiliza QR Pix Sandbox do pedido autenticado."""

    def post(self, request, pk):
        order = get_object_or_404(own_orders(request.user), pk=pk)
        try:
            pix.create_pix_for_order(order.pk)
        except DomainValidationError as exc:
            raise domain_error(exc)
        except pix.AsaasUnavailable as exc:
            return Response(
                {"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE
            )
        except pix.PixReconciliationRequired as exc:
            # Não é falha temporária: repetir não resolve e criar outra cobrança duplicaria o Pix.
            return Response({"detail": str(exc)}, status=status.HTTP_409_CONFLICT)
        return Response(OrderSerializer(own_orders(request.user).get(pk=pk)).data)


class AsaasWebhookView(APIView):
    """Token em header enviado pelo Asaas; independente de sessão/cookie."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        if not pix.valid_webhook_token(request.headers.get("asaas-access-token", "")):
            return Response({"detail": "Não autorizado."}, status=status.HTTP_403_FORBIDDEN)
        try:
            outcome = pix.receive_webhook(request.data)
        except (DomainValidationError, ValueError):
            return Response({"detail": "Evento inválido."}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"result": outcome})
