from base64 import b64decode

from django.core.files.base import ContentFile
from django.db import transaction

from accounts.models import Role, User
from core.factories import make_donation_in_triage, make_item
from donations.models import Donation, DonationPhoto
from laboratory.models import ItemPhoto, ItemStatus, RecyclingRecord, TechnicalReport
from laboratory.triage import route_items
from wallet.models import PointTransaction, Wallet
from wallet.services import complete_triage


@transaction.atomic
def prepare_admin(payload):
    donor = User.objects.get(email=payload["donorEmail"], role=Role.USER)
    technician = User.objects.get(email=payload["technicianEmail"], role=Role.TECHNICIAN)
    identifier = donor.email.split("@")[0]
    donation = make_donation_in_triage(
        donor, technician, description=f"Descrição privada da doação {identifier}"
    )
    report = TechnicalReport.objects.create(
        donation=donation, technician=technician, description=f"Laudo privado {identifier}"
    )
    item = make_item(
        donation, technician, category_slug="monitor",
        description=f"Descrição privada do item {identifier}",
    )
    repair = make_item(donation, technician, level="C")
    storage = make_item(donation, technician, category_slug="ssd", level="B")
    route_items(donation, by=technician)
    complete_triage(donation, by=technician)
    image = b64decode(payload["photo"], validate=True)
    ItemPhoto.objects.create(item=item, image=ContentFile(image, name="publicacao-qa.png"))
    DonationPhoto.objects.create(donation=donation, image=ContentFile(image, name="doacao-admin-qa.png"))
    return {
        "donationId": donation.pk,
        "reportId": report.pk,
        "itemId": item.pk,
        "repairId": repair.pk,
        "storageId": storage.pk,
    }


def snapshot(payload):
    donation = Donation.objects.get(pk=payload["donationId"])
    report = getattr(donation, "technical_report", None)
    wallet_balance = Wallet.objects.filter(user=donation.donor).values_list("balance", flat=True).first()
    return {
        "description": donation.description,
        "donorEmail": donation.donor.email,
        "status": donation.status,
        "states": list(donation.status_history.order_by("pk").values_list("to_status", flat=True)),
        "donorPhotos": donation.photos.count(),
        "report": report.description if report else None,
        "reportCompleted": bool(report and report.completed_at),
        "items": [
            {
                "id": item.pk,
                "level": item.condition_level,
                "description": item.description,
                "status": item.status,
                "suggestedPrice": str(item.suggested_price),
                "salePrice": str(item.sale_price) if item.sale_price is not None else None,
                "publicDescription": item.public_description,
                "publicReport": item.public_report,
                "photos": item.photos.count(),
                "wipe": item.data_wipe_notes,
                "repairNotes": list(item.repair_updates.order_by("pk").values_list("note", flat=True)),
                "publicationNotes": list(
                    item.status_history.filter(to_status=ItemStatus.LISTED).values_list("note", flat=True)
                ),
            }
            for item in donation.items.order_by("pk")
        ],
        "recycling": list(
            RecyclingRecord.objects.filter(donation=donation).order_by("pk")
            .values_list("description", flat=True)
        ),
        "balance": wallet_balance or 0,
        "credits": list(
            PointTransaction.objects.filter(donation=donation).order_by("pk")
            .values_list("points", flat=True)
        ),
    }


def dispatch(action, payload):
    if action == "prepare_admin":
        return prepare_admin(payload)
    if action == "snapshot":
        return snapshot(payload)
    raise ValueError(f"Unknown laboratory QA action: {action}")
