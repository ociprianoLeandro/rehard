from rest_framework import generics
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import PointTransaction, Wallet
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


class WalletView(APIView):
    """GET /api/wallet/: saldo de pontos do usuário logado (RF15)."""

    def get(self, request):
        # Sem criar a carteira em uma requisição GET: quem ainda não tem tem saldo 0.
        wallet = Wallet.objects.filter(user=request.user).first() or Wallet(user=request.user)
        return Response(WalletSerializer(wallet).data)


class StatementView(generics.ListAPIView):
    """GET /api/wallet/transactions/: extrato do usuário logado, do mais recente ao mais antigo (RF16)."""

    serializer_class = PointTransactionSerializer
    pagination_class = StatementPagination

    def get_queryset(self):
        return PointTransaction.objects.filter(wallet__user=self.request.user)
