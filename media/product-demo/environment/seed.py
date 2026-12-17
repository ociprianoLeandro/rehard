"""Prepare the catalogue, a gallery detail and operating history in the video QA database."""

from datetime import timedelta
from io import BytesIO
from unittest.mock import patch

from PIL import Image
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.db import transaction
from django.utils import timezone

from accounts.models import User
from catalog.models import PointsPolicy, ReferenceValue
from core.factories import make_donation_in_triage, make_item
from core.management.commands.run_qa_e2e_server import MOCK_CUSTOMER, mock_asaas_api
from core.management.commands.seed_demo_catalog import ACTORS, PHOTOS
from core.qa_e2e import require_isolated_database
from donations.models import Donation
from laboratory.models import Item, ItemStatus, TechnicalReport
from laboratory.triage import route_items, store_item_photos
from orders import pix
from orders.models import OrderStatus
from orders.services import create_order, expire_stale_orders
from wallet.services import complete_triage


def add_gallery_detail():
    with transaction.atomic():
        item = Item.objects.select_for_update().get(description__startswith="DEMO-RH17-06 |")
        if item.photos.count() >= 2:
            return
        image_data = BytesIO()
        with Image.open(PHOTOS / "06-placa-de-video.jpg") as image:
            image.crop((300, 208, 900, 658)).save(image_data, "JPEG", quality=94)
        store_item_photos(item, [SimpleUploadedFile(
            "06-placa-de-video-detalhe.jpg", image_data.getvalue(), content_type="image/jpeg",
        )])


def history_item(code, category, level, title, notes, technician, admin, operator):
    with transaction.atomic():
        description = f"VITRINE-{code} | {title}"
        existing = Donation.objects.filter(donor=operator, description=description).first()
        if existing:
            return existing.items.get()
        donation = make_donation_in_triage(
            operator, technician, category_slug=category, description=description,
            reported_defect="Equipamento fictício entregue para avaliação e reaproveitamento.",
        )
        item = make_item(donation, technician, level=level, category_slug=category, description=title)
        TechnicalReport.objects.create(donation=donation, technician=technician, description=notes)
        route_items(donation, by=technician)
        complete_triage(donation, by=technician)
        if code.endswith("-venda") or code == "reserva":
            item.refresh_from_db()
            item.change_status(
                ItemStatus.LISTED, by=admin, sale_price=item.suggested_price,
                public_description=title, public_report=notes, note="Publicação em cenário local de QA.",
            )
        return item


def reserve(item, buyer, *, confirm):
    orders = item.orders.filter(buyer=buyer)
    if orders.filter(status=OrderStatus.PAID).exists():
        return
    expire_stale_orders(orders)
    order = orders.filter(status=OrderStatus.AWAITING_PAYMENT).first()
    if order is None:
        order, _ = create_order(buyer, item.pk, points=40)
    payment = pix.create_pix_for_order(order.pk)
    if confirm:
        result = pix.receive_webhook({"event": "PAYMENT_RECEIVED", "payment": {
            "id": payment.external_id, "value": str(payment.amount), "externalReference": pix.external_reference(order),
            "billingType": "PIX", "status": "RECEIVED", "customer": MOCK_CUSTOMER,
        }})
        if result != "paid":
            raise RuntimeError(f"O pedido histórico não foi confirmado: {result}")


def seed_history():
    now = timezone.now()
    monday = (now - timedelta(days=timezone.localtime(now).weekday())).replace(
        hour=12, minute=0, second=0, microsecond=0,
    )
    technician, admin = [User.objects.get(email=account[0]) for account in ACTORS[1:]]
    operator, _ = User.objects.get_or_create(
        email="operacao-vitrine@rehard.example", defaults={"name": "Acervo reHard", "is_active": False, "password": "!"},
    )
    # The fixture's initial reference values must precede its simulated events.
    first_day = monday - timedelta(weeks=9)
    if not Donation.objects.filter(donor=operator).exists():
        PointsPolicy.objects.filter(pk=PointsPolicy.current().pk, valid_from__gt=first_day).update(valid_from=first_day)
        ReferenceValue.objects.filter(valid_from__gt=first_day).update(valid_from=first_day)

    intake = (4, 6, 5, 9, 7, 11, 8)
    sales = (1, 2, 1, 3, 2, 4, 3)
    products = (
        ("placa-de-video", "A", "Placa de vídeo PCIe 4 GB", "Saídas HDMI e DisplayPort validadas em bancada."),
        ("monitor", "A", "Monitor LED 21,5 pol. Full HD", "Imagem uniforme e entrada HDMI funcional."),
        ("placa-mae", "A", "Placa-mãe microATX AM4", "Slots de memória, PCIe e portas USB testados."),
    )
    for index, (received, sold) in enumerate(zip(intake, sales, strict=True)):
        week = monday - timedelta(weeks=len(intake) - index)
        for number in range(received):
            when = week + timedelta(days=number % 6, minutes=number * 17)
            with patch("django.utils.timezone.now", return_value=when):
                if number < sold:
                    item = history_item(f"{index}-{number}-venda", *products[number % len(products)],
                                        technician, admin, operator)
                    reserve(item, operator, confirm=True)
                else:
                    stage = "A" if number == sold else "C" if number == sold + 1 else "D"
                    history_item(f"{index}-{number}", "fonte", stage, "Fonte ATX 450 W",
                                 "Conectores, ventilação e tensões avaliados em bancada.", technician, admin, operator)

    pending_buyer, _ = User.objects.get_or_create(
        email="reserva-vitrine@rehard.example", defaults={"name": "Acervo de testes", "is_active": False, "password": "!"},
    )
    pending = history_item("reserva", "monitor", "A", "Monitor LED 19 pol.",
                           "Imagem uniforme, base firme e entrada HDMI testada.", technician, admin, pending_buyer)
    reserve(pending, pending_buyer, confirm=False)


require_isolated_database()
call_command("seed_demo_catalog", apply=True)
add_gallery_detail()
# As in the QA server, replace only the remote provider call with the local stand-in.
with patch.dict("os.environ", {
    "ASAAS_SANDBOX_API_KEY": "$aact_hmlg_qa_e2e_mock", "ASAAS_SANDBOX_CUSTOMER_ID": MOCK_CUSTOMER,
}), patch("orders.pix.asaas_api", new=mock_asaas_api):
    seed_history()
print("Galeria e histórico operacional preparados para a gravação.")
