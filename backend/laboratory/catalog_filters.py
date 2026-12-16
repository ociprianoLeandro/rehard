"""Busca e filtros da listagem pública do catálogo (RF18).

Todos os parâmetros são opcionais e se combinam com E: o item precisa
atender a todos os informados. Valores inválidos respondem 400 com a
mensagem do campo, sem ignorar o filtro em silêncio.

| Parâmetro               | Efeito                                                         |
| ----------------------- | -------------------------------------------------------------- |
| `q`                     | Cada palavra precisa aparecer na descrição pública aprovada ou no nome da categoria |
| `category`              | Slug da categoria; repetido, vale qualquer uma delas           |
| `condition`             | Nível A, B ou C; repetido, vale qualquer um deles              |
| `min_price`/`max_price` | Preço de venda, limites inclusivos, em reais                   |
"""

from decimal import Decimal

from django.db.models import Q
from rest_framework import serializers

from catalog.models import ConditionLevel

SEARCH_MAX_LENGTH = 100
SEARCH_MAX_TERMS = 8
MAX_PRICE = Decimal("99999999.99")  # limite da coluna (max_digits=10)

# Nível D nunca é vendido (RN12, RN14), então não é um filtro válido.
SELLABLE_LEVELS = [ConditionLevel.A, ConditionLevel.B, ConditionLevel.C]


class CatalogFilterSerializer(serializers.Serializer):
    q = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=SEARCH_MAX_LENGTH,
        error_messages={"max_length": f"A busca deve ter até {SEARCH_MAX_LENGTH} caracteres."},
    )
    category = serializers.ListField(
        child=serializers.SlugField(
            error_messages={"invalid": "Selecione uma categoria válida."}
        ),
        required=False,
    )
    condition = serializers.ListField(
        child=serializers.ChoiceField(
            choices=SELLABLE_LEVELS,
            error_messages={"invalid_choice": "Selecione um nível de conservação válido (A, B ou C)."},
        ),
        required=False,
    )
    min_price = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        min_value=Decimal("0"),
        max_value=MAX_PRICE,
        required=False,
        error_messages={
            "invalid": "Informe um preço mínimo válido.",
            "min_value": "O preço mínimo não pode ser negativo.",
            "max_value": "Informe um preço mínimo menor.",
            "max_decimal_places": "Use no máximo duas casas decimais no preço mínimo.",
            "max_digits": "Informe um preço mínimo menor.",
            "max_whole_digits": "Informe um preço mínimo menor.",
        },
    )
    max_price = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
        min_value=Decimal("0"),
        max_value=MAX_PRICE,
        required=False,
        error_messages={
            "invalid": "Informe um preço máximo válido.",
            "min_value": "O preço máximo não pode ser negativo.",
            "max_value": "Informe um preço máximo menor.",
            "max_decimal_places": "Use no máximo duas casas decimais no preço máximo.",
            "max_digits": "Informe um preço máximo menor.",
            "max_whole_digits": "Informe um preço máximo menor.",
        },
    )

    def validate(self, attrs):
        low, high = attrs.get("min_price"), attrs.get("max_price")
        if low is not None and high is not None and low > high:
            raise serializers.ValidationError(
                {"min_price": "O preço mínimo não pode ser maior que o máximo."}
            )
        return attrs


def parse_filters(query_params):
    """Valida os parâmetros da URL e devolve só os filtros informados."""
    data = {key: query_params[key] for key in ("q", "min_price", "max_price") if key in query_params}
    for key in ("min_price", "max_price"):
        if not data.get(key, "x").strip():
            del data[key]  # campo deixado em branco no formulário
    for key in ("category", "condition"):
        values = [value for value in query_params.getlist(key) if value.strip()]
        if values:
            data[key] = values
    serializer = CatalogFilterSerializer(data=data)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


def apply_filters(queryset, filters):
    terms = (filters.get("q") or "").split()[:SEARCH_MAX_TERMS]
    for term in terms:
        queryset = queryset.filter(
            Q(public_description__icontains=term) | Q(category__name__icontains=term)
        )
    if filters.get("category"):
        queryset = queryset.filter(category__slug__in=filters["category"])
    if filters.get("condition"):
        queryset = queryset.filter(condition_level__in=filters["condition"])
    if filters.get("min_price") is not None:
        queryset = queryset.filter(sale_price__gte=filters["min_price"])
    if filters.get("max_price") is not None:
        queryset = queryset.filter(sale_price__lte=filters["max_price"])
    return queryset
