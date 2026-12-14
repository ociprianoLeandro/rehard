"""Synthetic donor and catalog fixtures for the isolated browser QA database."""

from decimal import Decimal
from io import BytesIO
from uuid import uuid4

from django.conf import settings
from django.core.files.base import ContentFile
from django.db import transaction
from PIL import Image

from accounts.models import Role, User
from core.factories import make_donation, make_donation_in_triage, make_item
from donations.models import Donation, DonationStatus
from laboratory.models import FIRST_DESTINATION, ItemPhoto, ItemStatus, TechnicalReport
from laboratory.triage import route_items
from orders.services import committed_points, create_order
from wallet.models import Wallet
from wallet.services import complete_triage


def _catalog_actors(donor=None):
    suffix = uuid4().hex
    technician = User.objects.create_user(
        f"catalog-tech-{suffix}@example.invalid", name="Técnica QA", role=Role.TECHNICIAN
    )
    admin = User.objects.create_user(
        f"catalog-admin-{suffix}@example.invalid", name="Admin QA", role=Role.ADMIN
    )
    if donor is None:
        donor = User.objects.create_user(f"catalog-donor-{suffix}@example.invalid", name="Doador QA")
    return donor, technician, admin


def _publish(donor, technician, admin, *, name, slug, level, price, with_photos=False):
    donation = make_donation_in_triage(donor, technician)
    internal_report = f"Registro de laboratório {uuid4().hex}"
    TechnicalReport.objects.create(donation=donation, technician=technician, description=internal_report)
    public_description = f"{name}\nRevisado para uso em bancada."
    public_report = "Conectores e funcionamento verificados."
    item = make_item(
        donation, technician, level=level, category_slug=slug,
        public_description=public_description, public_report=public_report,
    )
    if with_photos:
        for index, color in enumerate(("#ad3b21", "#386baf"), start=1):
            image = BytesIO()
            Image.new("RGB", (32, 24), color).save(image, format="PNG")
            ItemPhoto.objects.create(item=item, image=ContentFile(image.getvalue(), f"qa-{index}.png"))

    item.change_status(FIRST_DESTINATION[level], by=technician)
    item.change_status(
        ItemStatus.LISTED, by=admin, sale_price=Decimal(price), note="Preço da amostra de QA."
    )
    return {"id": item.pk, "name": name, "publicReport": public_report, "internalReport": internal_report}


@transaction.atomic
def _catalog():
    donor, technician, admin = _catalog_actors()
    token = f"AcervoQA{uuid4().hex[:10]}"
    gpu = _publish(
        donor, technician, admin, name=f"Placa de vídeo {token}", slug="placa-de-video",
        level="A", price="229.90", with_photos=True,
    )
    monitor = _publish(
        donor, technician, admin, name=f"Monitor {token}", slug="monitor", level="B", price="109.00",
    )
    return {"token": token, "gpu": gpu, "monitor": monitor}


@transaction.atomic
def _wallet(email):
    donor = User.objects.get(email=email)
    _, technician, admin = _catalog_actors(donor)
    donation = make_donation_in_triage(donor, technician, description="Equipamento QA triado")
    TechnicalReport.objects.create(donation=donation, technician=technician, description="Fonte testada.")
    make_item(donation, technician, level="A", category_slug="fonte")
    route_items(donation, by=technician)
    complete_triage(donation, by=technician)

    received = make_donation(donor, description="Equipamento QA já recebido")
    received.change_status(DonationStatus.RECEIVED, by=technician)
    item = _publish(
        donor, technician, admin, name=f"Reserva QA {uuid4().hex[:10]}",
        slug="placa-de-video", level="A", price="229.90",
    )
    create_order(donor, item["id"], points=40)
    return {"creditedDonationId": donation.pk, "receivedDonationId": received.pk}


def _donation_state(donation_id):
    donation = Donation.objects.select_related("donor").get(pk=donation_id)
    return {
        "email": donation.donor.email,
        "description": donation.description,
        "status": donation.status,
        "termsVersion": donation.terms_version,
        "termsAccepted": donation.terms_accepted_at is not None,
        "photoCount": donation.photos.count(),
        "history": list(donation.status_history.values_list("to_status", flat=True)),
    }


def dispatch(action, payload):
    if action == "catalog":
        return _catalog()
    if action == "wallet_seed":
        return _wallet(payload["email"])
    if action == "wallet_state":
        wallet = Wallet.objects.select_related("user").get(user__email=payload["email"])
        committed = committed_points(wallet.user)
        return {
            "balance": wallet.balance,
            "committed": committed,
            "available": wallet.balance - committed,
            "movements": list(wallet.transactions.values("kind", "points", "donation_id")),
        }
    if action == "account_state":
        user = User.objects.filter(email=payload["email"]).first()
        return None if user is None else {
            "consented": user.privacy_consent_at is not None,
            "consentVersion": user.privacy_consent_version,
            "name": user.name,
            "role": user.role,
        }
    if action == "donation_state":
        return _donation_state(payload["id"])
    if action == "donation_count":
        return Donation.objects.filter(donor__email=payload["email"]).count()
    if action == "terms_version":
        return settings.DONATION_TERMS_VERSION
    raise ValueError(f"Unknown donor QA action: {action}")
