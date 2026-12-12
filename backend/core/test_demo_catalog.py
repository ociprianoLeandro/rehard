from io import StringIO
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest.mock import patch

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase
from django.urls import reverse

from accounts.models import User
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
        self.assertEqual(Donation.objects.count(), 15)
        self.assertEqual(Item.objects.filter(status=ItemStatus.LISTED).count(), 12)
        self.assertEqual(Item.objects.filter(status=ItemStatus.IN_REPAIR).count(), 1)
        self.assertEqual(Item.objects.filter(status=ItemStatus.RECYCLED).count(), 1)
        self.assertEqual(RecyclingRecord.objects.count(), 1)
        self.assertEqual(Donation.objects.filter(status=DonationStatus.IN_TRIAGE).count(), 1)
        self.assertEqual(PointTransaction.objects.count(), 13)
        self.assertFalse(Order.objects.exists())
        self.assertFalse(Payment.objects.exists())
        self.assertEqual(User.objects.filter(email__contains="demo-seed", is_active=False).count(), 3)
        self.assertTrue(all(not u.has_usable_password() for u in User.objects.filter(email__contains="demo-seed")))
        listing = self.client.get(reverse("public_catalog:item-list"))
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.json()["count"], 12)
        for item in Item.objects.filter(status=ItemStatus.LISTED):
            self.assertIn("fictício", item.public_description)
            self.assertIn("ilustrativa", item.public_description)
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
        self.assertEqual(PointTransaction.objects.count(), 13)
