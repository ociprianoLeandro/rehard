"""Dados de referência necessários em qualquer ambiente.

- Política de pontos com os valores iniciais da seção 6.1.
- Categorias iniciais com valores de referência PROVISÓRIOS, a validar com o
  laboratório. Para alterar um valor, cadastre um novo ReferenceValue (o
  histórico é preservado); não edite esta migration.

Idempotente: pode rodar em bancos que já tenham parte dos dados.
"""

from decimal import Decimal

from django.db import migrations

CATEGORIES = [
    # (slug, nome, exige apagamento de dados, valor de referência provisório em R$)
    ("notebook", "Notebook", True, "800.00"),
    ("computador-desktop", "Computador desktop", True, "600.00"),
    ("monitor", "Monitor", False, "250.00"),
    ("placa-de-video", "Placa de vídeo", False, "500.00"),
    ("placa-mae", "Placa-mãe", False, "200.00"),
    ("processador", "Processador", False, "250.00"),
    ("memoria-ram", "Memória RAM", False, "80.00"),
    ("hd", "HD", True, "60.00"),
    ("ssd", "SSD", True, "120.00"),
    ("fonte", "Fonte de alimentação", False, "100.00"),
    ("perifericos", "Periféricos", False, "40.00"),
]


def load_reference_data(apps, schema_editor):
    Category = apps.get_model("catalog", "Category")
    ReferenceValue = apps.get_model("catalog", "ReferenceValue")
    PointsPolicy = apps.get_model("catalog", "PointsPolicy")

    for slug, name, requires_data_wipe, value in CATEGORIES:
        category, _ = Category.objects.get_or_create(
            slug=slug,
            defaults={"name": name, "requires_data_wipe": requires_data_wipe},
        )
        if not ReferenceValue.objects.filter(category=category).exists():
            ReferenceValue.objects.create(category=category, value=Decimal(value))

    if not PointsPolicy.objects.exists():
        PointsPolicy.objects.create(
            base_points=50,
            point_value=Decimal("0.10"),
            max_discount_rate=Decimal("0.300"),
            rate_a=Decimal("0.700"),
            rate_b=Decimal("0.500"),
            rate_c=Decimal("0.250"),
            rate_d=Decimal("0.000"),
            reservation_minutes=30,
            notes="Valores iniciais da seção 6.1, a validar com o laboratório.",
        )


class Migration(migrations.Migration):

    dependencies = [
        ("catalog", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(load_reference_data, migrations.RunPython.noop),
    ]
