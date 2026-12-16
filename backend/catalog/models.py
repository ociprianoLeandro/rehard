from decimal import ROUND_HALF_UP, Decimal

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower
from django.utils import timezone

CENT = Decimal("0.01")


class ConditionLevel(models.TextChoices):
    """Nível de conservação atribuído pelo técnico (seção 6.1)."""

    A = "A", "A: funcionando, pouco uso"
    B = "B", "B: funcionando, com marcas de uso"
    C = "C", "C: defeito com reparo viável"
    D = "D", "D: irrecuperável"


class Category(models.Model):
    """Categoria de equipamento doado e de item aproveitado (RF04, RF11, RF21)."""

    name = models.CharField("nome", max_length=80)
    slug = models.SlugField("identificador", max_length=80, unique=True)
    description = models.TextField("descrição", blank=True)
    requires_data_wipe = models.BooleanField(
        "exige apagamento seguro de dados",
        default=False,
        help_text="Dispositivos que podem conter dados pessoais (RN13).",
    )
    is_active = models.BooleanField("ativa", default=True)

    class Meta:
        verbose_name = "categoria"
        verbose_name_plural = "categorias"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                Lower("name"), name="catalog_category_name_ci_unique"
            ),
        ]

    def __str__(self):
        return self.name

    def current_reference_value(self, at=None):
        """Valor de referência vigente na data informada (padrão: agora)."""
        at = at or timezone.now()
        return (
            self.reference_values.filter(valid_from__lte=at)
            .order_by("-valid_from")
            .first()
        )


class ReferenceValue(models.Model):
    """Valor de referência em R$ de uma categoria (RF21).

    Cada alteração cria um novo registro com `valid_from`; os anteriores
    ficam como histórico. O preço sugerido de um item é gravado no próprio
    item, então mudar a referência não altera itens já triados.
    """

    category = models.ForeignKey(
        Category,
        on_delete=models.PROTECT,
        related_name="reference_values",
        verbose_name="categoria",
    )
    value = models.DecimalField("valor de referência (R$)", max_digits=10, decimal_places=2)
    valid_from = models.DateTimeField("vigente a partir de", default=timezone.now)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
        verbose_name="cadastrado por",
    )
    created_at = models.DateTimeField("criado em", auto_now_add=True)

    class Meta:
        verbose_name = "valor de referência"
        verbose_name_plural = "valores de referência"
        ordering = ["category__name", "-valid_from"]
        constraints = [
            models.CheckConstraint(
                condition=Q(value__gt=0), name="catalog_referencevalue_value_positive"
            ),
            models.UniqueConstraint(
                fields=["category", "valid_from"],
                name="catalog_referencevalue_unique_valid_from",
            ),
        ]

    def __str__(self):
        return f"{self.category}: R$ {self.value}"


class PointsPolicy(models.Model):
    """Parâmetros de preço e pontos da seção 6.1.

    Os valores iniciais ainda serão validados com o laboratório; por isso
    ficam no banco, versionados por `valid_from`, e não fixos no código.
    """

    base_points = models.PositiveIntegerField("pontos base por doação", default=50)
    point_value = models.DecimalField(
        "valor de 1 ponto (R$)", max_digits=6, decimal_places=2, default=Decimal("0.10")
    )
    max_discount_rate = models.DecimalField(
        "desconto máximo em pontos",
        max_digits=4,
        decimal_places=3,
        default=Decimal("0.300"),
        help_text="Fração do valor da compra (0,300 = 30%).",
    )
    rate_a = models.DecimalField("percentual nível A", max_digits=4, decimal_places=3, default=Decimal("0.700"))
    rate_b = models.DecimalField("percentual nível B", max_digits=4, decimal_places=3, default=Decimal("0.500"))
    rate_c = models.DecimalField("percentual nível C", max_digits=4, decimal_places=3, default=Decimal("0.250"))
    rate_d = models.DecimalField("percentual nível D", max_digits=4, decimal_places=3, default=Decimal("0.000"))
    reservation_minutes = models.PositiveIntegerField(
        "prazo da reserva (minutos)", default=30, help_text="RN18."
    )
    valid_from = models.DateTimeField("vigente a partir de", default=timezone.now, unique=True)
    notes = models.TextField("observações", blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
        verbose_name="cadastrado por",
    )
    created_at = models.DateTimeField("criado em", auto_now_add=True)

    class Meta:
        verbose_name = "política de pontos"
        verbose_name_plural = "políticas de pontos"
        ordering = ["-valid_from"]
        constraints = [
            models.CheckConstraint(
                condition=Q(point_value__gt=0), name="catalog_pointspolicy_point_value_positive"
            ),
            models.CheckConstraint(
                condition=Q(reservation_minutes__gt=0),
                name="catalog_pointspolicy_reservation_positive",
            ),
            *[
                models.CheckConstraint(
                    condition=Q(**{f"{field}__gte": 0, f"{field}__lte": 1}),
                    name=f"catalog_pointspolicy_{field}_between_0_and_1",
                )
                for field in ("max_discount_rate", "rate_a", "rate_b", "rate_c", "rate_d")
            ],
        ]

    def __str__(self):
        return f"Política de pontos vigente desde {self.valid_from:%d/%m/%Y}"

    @classmethod
    def current(cls, at=None):
        """Política vigente na data informada (padrão: agora)."""
        at = at or timezone.now()
        return cls.objects.filter(valid_from__lte=at).order_by("-valid_from").first()

    def rate_for(self, level):
        return {
            ConditionLevel.A: self.rate_a,
            ConditionLevel.B: self.rate_b,
            ConditionLevel.C: self.rate_c,
            ConditionLevel.D: self.rate_d,
        }[ConditionLevel(level)]

    def suggested_price(self, reference_value, level):
        """Preço sugerido = referência da categoria × percentual do nível (RN06)."""
        return (Decimal(reference_value) * self.rate_for(level)).quantize(CENT)

    def donation_points(self, suggested_prices):
        """Pontos = base + 1 ponto por R$ 1,00 da soma dos preços sugeridos (RN07).

        Decisão da equipe: a soma é arredondada para o real mais próximo, com
        meio real para cima (R$ 199,90 e R$ 199,50 rendem 200; R$ 199,49 rende 199).
        """
        total = sum((Decimal(p) for p in suggested_prices), Decimal("0"))
        return self.base_points + int(total.to_integral_value(rounding=ROUND_HALF_UP))

    def estimate_donation_points(self, reference_value):
        """Estimativa exibida antes da entrega (RF06).

        Decisão da equipe para a versão 1.0: considera o equipamento inteiro
        aproveitado no nível B.
        """
        return self.donation_points([self.suggested_price(reference_value, ConditionLevel.B)])
