from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework import generics
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import PointTransaction, PointTransactionKind, Wallet
from .serializers import PointTransactionSerializer, WalletSerializer

# Somente leitura de propósito: saldo e extrato mudam apenas por
# Wallet.credit_donation() e debit_order(); não há transferência nem
# conversão em dinheiro (RN09). Ambas as views usam o padrão do settings
# (IsAuthenticated) e filtram sempre pelo usuário logado: ninguém vê a
# carteira de outra pessoa (RNF06).


class StatementPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


@method_decorator(never_cache, name="dispatch")
class WalletView(APIView):
    """GET /api/wallet/: saldo de pontos do usuário logado (RF15)."""

    def get(self, request):
        # Sem criar a carteira em uma requisição GET: quem ainda não tem tem saldo 0.
        wallet = Wallet.objects.filter(user=request.user).first() or Wallet(user=request.user)
        # Reserva compromete pontos sem debitá-los do saldo total.
        from orders.services import committed_points
        total = wallet.balance
        committed = committed_points(request.user)
        return Response({
            **WalletSerializer(wallet).data,
            "committed": committed,
            "available": max(total - committed, 0),
        })


@method_decorator(never_cache, name="dispatch")
class StatementView(generics.ListAPIView):
    """GET /api/wallet/transactions/: extrato do usuário logado, do mais recente ao mais antigo (RF16)."""

    serializer_class = PointTransactionSerializer
    pagination_class = StatementPagination

    def get_queryset(self):
        movements = PointTransaction.objects.filter(wallet__user=self.request.user)
        selected_kind = self.request.query_params.get("kind")
        if selected_kind:
            if selected_kind not in PointTransactionKind.values:
                raise ValidationError({"kind": "Selecione um tipo de movimentação válido."})
            movements = movements.filter(kind=selected_kind)
        return movements
