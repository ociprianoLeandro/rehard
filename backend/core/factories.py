"""Funções para criar objetos válidos em testes e no seed de desenvolvimento.

Usam as categorias e a política de pontos carregadas pela data migration
`catalog.0002_initial_data`.
"""

from datetime import timedelta
from decimal import Decimal

from django.utils import timezone

from accounts.models import Role, User
from catalog.models import Category, PointsPolicy
from donations.models import Donation, DonationStatus
from laboratory.models import FIRST_DESTINATION, Item, ItemStatus, TechnicalReport
from orders.models import Order

PASSWORD = "s3nha-forte-reHard!"


def make_user(email="usuario@example.com", role=Role.USER, name=None, password=PASSWORD):
    return User.objects.create_user(
        email, password, name=name or email.split("@")[0].title(), role=role
    )


def make_technician(email="tecnico@example.com"):
    return make_user(email, role=Role.TECHNICIAN)


def make_admin(email="admin@example.com"):
    return make_user(email, role=Role.ADMIN)


def category(slug):
    return Category.objects.get(slug=slug)


def make_donation(donor, category_slug="computador-desktop", **fields):
    policy = PointsPolicy.current()
    cat = category(category_slug)
    data = {
        "description": "Computador antigo",
        "reported_defect": "Não liga.",
        "terms_accepted_at": timezone.now(),
        "terms_version": "1.0",
        "estimated_points": policy.estimate_donation_points(cat.current_reference_value().value),
    }
    data.update(fields)
    return Donation.objects.create(donor=donor, category=cat, **data)


def make_donation_in_triage(donor, technician, **fields):
    donation = make_donation(donor, **fields)
    donation.change_status(DonationStatus.RECEIVED, by=technician)
    donation.change_status(DonationStatus.IN_TRIAGE, by=technician)
    return donation


def make_item(donation, technician, level="A", category_slug="placa-de-video", **fields):
    policy = PointsPolicy.current()
    cat = category(category_slug)
    data = {
        "description": f"Item nível {level}",
        "suggested_price": policy.suggested_price(cat.current_reference_value().value, level),
    }
    data.update(fields)
    return Item.objects.create(
        donation=donation,
        category=cat,
        condition_level=level,
        registered_by=technician,
        **data,
    )


def make_listed_item(donor, technician, admin, sale_price=Decimal("350.00")):
    """Item nível A publicado no catálogo."""
    donation = make_donation_in_triage(donor, technician)
    TechnicalReport.objects.create(
        donation=donation,
        technician=technician,
        description="Laudo de teste.",
    )
    item = make_item(donation, technician, level="A")
    item.public_description = "Item nível A"
    item.public_report = "Laudo de teste."
    item.save(update_fields=["public_description", "public_report", "updated_at"])
    item.change_status(FIRST_DESTINATION["A"], by=technician)
    item.change_status(
        ItemStatus.LISTED,
        by=admin,
        sale_price=sale_price,
        note="Preço definido para teste.",
    )
    return item


def make_order(buyer, item, points_used=0, discount=Decimal("0.00"), **fields):
    data = {
        "item_price": item.sale_price,
        "points_used": points_used,
        "discount_amount": discount,
        "total": item.sale_price - discount,
        "expires_at": timezone.now() + timedelta(minutes=30),
    }
    data.update(fields)
    return Order.objects.create(buyer=buyer, item=item, **data)
