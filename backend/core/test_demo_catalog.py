from io import StringIO
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest.mock import patch

from django.conf import settings
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from accounts.models import User
from catalog.models import Category
from core.management.commands.seed_demo_catalog import ACTORS, EXTRA_PHOTO, PHOTOS, PREFIX, SPECS, actor
from donations.models import Donation, DonationStatus
from laboratory.models import Item, ItemStatus, RecyclingRecord
from orders.models import Order, Payment
from wallet.models import PointTransaction


class DemoCatalogTests(TestCase):
    def setUp(self):
        self.enterContext(self.settings(DEBUG=True, PRIVATE_PHOTO_STORAGE="filesystem",
            DONATION_PHOTO_ROOT=Path(self.enterContext(TemporaryDirectory()))))
        self.out = StringIO()

    def test_preview_no_writes_and_production_guard(self):
        call_command("seed_demo_catalog", stdout=self.out)
        self.assertFalse(Donation.objects.exists())
        with self.settings(DEBUG=False), patch.dict("os.environ", {"RAILWAY_ENVIRONMENT_NAME": "production"}):
            with self.assertRaises(CommandError):
                call_command("seed_demo_catalog", apply=True, homologacao=True, stdout=self.out)
        self.assertFalse(User.objects.filter(email__contains="demo-seed").exists())

    def test_seed_catalog_and_idempotence(self):
        call_command("seed_demo_catalog", apply=True, stdout=self.out)
        self.assertEqual(Donation.objects.count(), 23)
        self.assertEqual(Item.objects.filter(status=ItemStatus.LISTED).count(), 20)
        self.assertEqual(Item.objects.filter(status=ItemStatus.IN_REPAIR).count(), 1)
        self.assertEqual(Item.objects.filter(status=ItemStatus.RECYCLED).count(), 1)
        self.assertEqual(RecyclingRecord.objects.count(), 1)
        self.assertEqual(Donation.objects.filter(status=DonationStatus.IN_TRIAGE).count(), 1)
        self.assertEqual(PointTransaction.objects.count(), 21)
        self.assertFalse(Order.objects.exists())
        self.assertFalse(Payment.objects.exists())
        self.assertEqual(User.objects.filter(email__contains="demo-seed", is_active=False).count(), 3)
        self.assertTrue(all(not u.has_usable_password() for u in User.objects.filter(email__contains="demo-seed")))
        listing = self.client.get(reverse("public_catalog:item-list"), {"page_size": 48})
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.json()["count"], 20)
        # A primeira página abre na ordem da lista do comando.
        self.assertEqual([r["name"] for r in listing.json()["results"]], [spec[3] for spec in SPECS])
        for item in Item.objects.filter(status=ItemStatus.LISTED):
            self.assertNotIn(PREFIX, item.public_description + item.public_report)
            photo = item.photos.get()
            response = self.client.get(reverse("public_catalog:item-photo", args=[item.pk, photo.pk]))
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response["Content-Type"], "image/jpeg")
            # Consome a resposta pelo iterador do test client, que encerra o
            # streaming sem fechar a conexão PostgreSQL da transação do TestCase.
            image_bytes = b"".join(response.streaming_content)
            self.assertTrue(image_bytes.startswith(b"\xff\xd8"))
            self.assertTrue(image_bytes.endswith(b"\xff\xd9"))
        first_ids = list(Donation.objects.order_by("pk").values_list("pk", flat=True))
        call_command("seed_demo_catalog", apply=True, stdout=self.out)
        self.assertEqual(list(Donation.objects.order_by("pk").values_list("pk", flat=True)), first_ids)
        self.assertEqual(PointTransaction.objects.count(), 21)

    def test_every_category_and_sellable_level(self):
        call_command("seed_demo_catalog", apply=True, stdout=self.out)
        listed = Item.objects.filter(status=ItemStatus.LISTED)
        self.assertEqual(
            set(listed.values_list("category__slug", flat=True)),
            set(Category.objects.filter(is_active=True).values_list("slug", flat=True)),
        )
        self.assertEqual(set(listed.values_list("condition_level", flat=True)), {"A", "B", "C"})
        for item in listed.filter(condition_level="C"):
            self.assertTrue(item.repair_updates.exists())
            self.assertTrue(item.status_history.filter(
                from_status=ItemStatus.IN_REPAIR, to_status=ItemStatus.IN_STOCK).exists())

    def test_old_label_is_not_duplicated(self):
        # Quem rodou a versão anterior tem a doação 01 com outro nome.
        donor = actor(*ACTORS[0])
        category = Category.objects.get(slug="notebook")
        Donation.objects.create(
            donor=donor, category=category, description=f"{PREFIX}-01 | Notebook 14 pol. | 8 GB / 256 GB",
            terms_accepted_at=timezone.now(), terms_version=settings.DONATION_TERMS_VERSION,
            estimated_points=1,
        )
        call_command("seed_demo_catalog", apply=True, stdout=self.out)
        self.assertEqual(Donation.objects.filter(description__startswith=f"{PREFIX}-01 |").count(), 1)
        self.assertEqual(Item.objects.filter(status=ItemStatus.LISTED).count(), 19)

    def test_photos_have_credits(self):
        credits = (PHOTOS / "CREDITOS.md").read_text(encoding="utf-8")
        files = {path.name for path in PHOTOS.glob("*.jpg")}
        self.assertEqual(files, {spec[6] for spec in SPECS} | {EXTRA_PHOTO})
        for name in files:
            self.assertIn(f"`{name}`", credits)
        # O crédito da descrição pública repete autor e licença do arquivo.
        lines = {name: next(line for line in credits.splitlines() if f"`{name}`" in line) for name in files}
        for spec in SPECS:
            credit, line = spec[7], lines[spec[6]]
            if credit == "Foto ilustrativa.":
                self.assertRegex(line, "CC0|Public domain")
            else:
                author, license = credit.removeprefix("Foto ilustrativa adaptada de ").split(", via")[0].rsplit(", ", 1)
                self.assertIn(author, line)
                self.assertIn(f"[{license}]", line)
