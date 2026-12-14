"""Popula o catálogo com muitos itens publicados, só para medir desempenho.

Uso: docker compose exec api python manage.py seed_catalog_perf [--items 1000]

Serve à homologação da RH-13 (p95 do catálogo <= 2 s, ver docs/homologacao.md).
Só roda com DJANGO_DEBUG=1 e nunca em banco de produção: cria itens com texto
fictício, todos ligados a uma única doação de uma conta técnica de teste.

- Idempotente: completa até `--items` itens; se já existirem, não cria mais.
- Usa `bulk_create` para ser rápido. Por isso **não** grava o histórico de
  status de cada item (o catálogo não lê o histórico, então a medição não muda).
- Remover os itens de teste: `--reset`.
"""

import io
import random
import secrets

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone
from PIL import Image

from accounts.models import Role, User
from catalog.models import Category, ConditionLevel, PointsPolicy
from donations.models import Donation
from laboratory.models import Item, ItemPhoto, ItemStatus
from laboratory.storage import ItemPhotoStorage

PERF_EMAIL = "perf-catalogo@example.com"
PERF_DONATION_DESCRIPTION = "[teste de desempenho] doação-âncora dos itens fictícios"
PERF_PHOTO_NAME = "perf/foto-teste.jpg"

MODELS = ["Dell", "Lenovo", "Asus", "Acer", "HP", "Kingston", "Corsair", "Samsung", "Gigabyte"]
DETAILS = [
    "pouco uso, testado em bancada",
    "com marcas leves de uso",
    "funcionando, sem caixa",
    "revisado pelo laboratório",
    "limpeza interna e pasta térmica nova",
]
LEVELS = [ConditionLevel.A, ConditionLevel.B, ConditionLevel.C]


class Command(BaseCommand):
    help = "Cria itens fictícios no catálogo para o teste de desempenho (somente com DEBUG=1)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--items",
            type=int,
            default=1000,
            help="Quantidade de itens de teste que devem existir no catálogo (padrão: 1000).",
        )
        parser.add_argument(
            "--no-photos",
            action="store_true",
            help="Não cria foto para os itens (por padrão, cada item recebe uma foto).",
        )
        parser.add_argument(
            "--reset",
            action="store_true",
            help="Apaga os itens de teste criados por este comando e encerra.",
        )

    def handle(self, *args, items, no_photos, reset, **options):
        if not settings.DEBUG:
            raise CommandError("seed_catalog_perf só pode ser executado com DJANGO_DEBUG=1.")
        if items < 1:
            raise CommandError("--items precisa ser maior que zero.")

        with transaction.atomic():
            donation = self._anchor_donation()
            existing = Item.objects.filter(donation=donation)

            if reset:
                removed = existing.count()
                existing.delete()  # as fotos saem em cascata
                self.stdout.write(self.style.SUCCESS(f"{removed} itens de teste removidos."))
                return

            missing = items - existing.count()
            if missing <= 0:
                self.stdout.write(f"Já existem {existing.count()} itens de teste; nada foi criado.")
                return
            self._create_items(donation, missing, with_photos=not no_photos)

        listed = Item.objects.filter(status=ItemStatus.LISTED).count()
        self.stdout.write(self.style.SUCCESS(f"{missing} itens criados. No catálogo agora: {listed}."))

    def _anchor_donation(self):
        technician = User.objects.filter(email=PERF_EMAIL).first()
        if technician is None:
            # Senha aleatória e descartada: a conta existe só para ser dona dos itens.
            technician = User.objects.create_user(
                PERF_EMAIL, secrets.token_urlsafe(32), name="Teste de desempenho", role=Role.TECHNICIAN
            )
        donation = Donation.objects.filter(donor=technician).first()
        if donation is None:
            category = Category.objects.get(slug="notebook")
            donation = Donation.objects.create(
                donor=technician,
                category=category,
                description=PERF_DONATION_DESCRIPTION,
                reported_defect="Sem defeito aparente.",
                terms_accepted_at=timezone.now(),
                terms_version="1.0",
                estimated_points=PointsPolicy.current().estimate_donation_points(
                    category.current_reference_value().value
                ),
            )
        return donation

    def _create_items(self, donation, count, *, with_photos):
        rng = random.Random(42)  # mesma carga a cada execução: resultados comparáveis
        technician = donation.donor
        categories = list(Category.objects.order_by("slug"))
        first_number = Item.objects.filter(donation=donation).count() + 1
        now = timezone.now()

        new_items = []
        for number in range(first_number, first_number + count):
            category = rng.choice(categories)
            level = rng.choice(LEVELS)
            price = rng.randrange(2000, 250000) / 100  # R$ 20,00 a R$ 2.500,00
            name = f"{category.name} {rng.choice(MODELS)} #{number}"
            new_items.append(
                Item(
                    donation=donation,
                    category=category,
                    description=f"{name}\n{rng.choice(DETAILS).capitalize()}.",
                    condition_level=level,
                    status=ItemStatus.LISTED,
                    suggested_price=price,
                    sale_price=price,
                    data_wiped_at=now if category.requires_data_wipe else None,
                    data_wipe_notes="Sobrescrita completa." if category.requires_data_wipe else "",
                    registered_by=technician,
                )
            )

        for start in range(0, len(new_items), 500):
            created = Item.objects.bulk_create(new_items[start : start + 500])
            if with_photos:
                photo_name = self._photo_file()
                ItemPhoto.objects.bulk_create(
                    [ItemPhoto(item=item, image=photo_name) for item in created]
                )

    @staticmethod
    def _photo_file():
        """Grava (uma vez) uma foto pequena na área privada e devolve o nome."""
        storage = ItemPhotoStorage()
        if storage.exists(PERF_PHOTO_NAME):
            return PERF_PHOTO_NAME
        buffer = io.BytesIO()
        Image.new("RGB", (800, 600), (164, 200, 58)).save(buffer, "JPEG", quality=70)
        buffer.seek(0)
        return storage.save(PERF_PHOTO_NAME, buffer)
