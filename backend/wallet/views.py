from django.db.models import OuterRef, Subquery
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import PointTransaction, PointTransactionKind, Wallet
from .serializers import PointTransactionSerializer


class WalletPagination(PageNumberPagination):
    page_size = 10


@method_decorator(never_cache, name="dispatch")
class WalletStatementView(APIView):
    def get(self, request):
        selected_kind = request.query_params.get("kind")
        if selected_kind and selected_kind not in PointTransactionKind.values:
            raise ValidationError({"kind": "Selecione um tipo de movimentação válido."})

        latest_id = PointTransaction.objects.filter(wallet_id=OuterRef("pk")).order_by("-id")
        # Limita o extrato às movimentações visíveis na mesma leitura do saldo.
        wallet = Wallet.objects.filter(user=request.user).annotate(
            last_transaction_id=Subquery(latest_id.values("id")[:1]),
        ).first()

        movements = PointTransaction.objects.none()
        if wallet and wallet.last_transaction_id is not None:
            movements = wallet.transactions.filter(pk__lte=wallet.last_transaction_id)
        if selected_kind:
            movements = movements.filter(kind=selected_kind)

        paginator = WalletPagination()
        items = paginator.paginate_queryset(movements, request)
        page = paginator.page
        return Response({
            "balance": wallet.balance if wallet else 0,
            "count": page.paginator.count,
            "next_page": page.next_page_number() if page.has_next() else None,
            "previous_page": page.previous_page_number() if page.has_previous() else None,
            "results": PointTransactionSerializer(items, many=True).data,
        })
