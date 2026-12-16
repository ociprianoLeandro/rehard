"""Cria dados fictícios para desenvolvimento local.

Uso: docker compose exec api python manage.py seed_dev [--password SENHA]

Só roda com DJANGO_DEBUG=1 e é idempotente: se os dados de exemplo já
existirem, nada é alterado.
"""

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from accounts.models import Role, User
from catalog.models import Category, PointsPolicy
from donations.models import Donation, DonationStatus
from laboratory.models import (
    FIRST_DESTINATION,
    Item,
    ItemStatus,
    RecyclingRecord,
    RepairUpdate,
    TechnicalReport,
)
from wallet.models import Wallet

USERS = [
    # (e-mail, nome, função)
    ("admin@example.com", "Admin Dev", Role.ADMIN),
    ("tecnico@example.com", "Técnica Dev", Role.TECHNICIAN),
    ("doador@example.com", "Doador Dev", Role.USER),
    ("comprador@example.com", "Comprador Dev", Role.USER),
]


class Command(BaseCommand):
    help = "Cria usuários, doações e itens fictícios para desenvolvimento (somente com DEBUG=1)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--password",
            default="rehard-dev-123",
            help="Senha dos usuários criados (padrão: rehard-dev-123).",
        )

    def handle(self, *args, password, **options):
        if not settings.DEBUG:
            raise CommandError("seed_dev só pode ser executado com DJANGO_DEBUG=1.")

        with transaction.atomic():
            users = self.create_users(password)
            if Donation.objects.filter(donor=users["doador@example.com"]).exists():
                self.stdout.write("Os dados de exemplo já existem; nada foi alterado.")
                return
            self.create_donations(users)

        self.stdout.write(self.style.SUCCESS("Dados de desenvolvimento criados."))
        for email, _, role in USERS:
            self.stdout.write(f"  {Role(role).label:<14} {email}")
        self.stdout.write(f"  Senha: {password}")

    def create_users(self, password):
        users = {}
        for email, name, role in USERS:
            user = User.objects.filter(email=email).first()
            if user is None:
                if role == Role.ADMIN:
                    user = User.objects.create_superuser(email, password, name=name)
                else:
                    user = User.objects.create_user(email, password, name=name, role=role)
            users[email] = user
        Wallet.for_user(users["comprador@example.com"])
        return users

    def create_donations(self, users):
        donor = users["doador@example.com"]
        technician = users["tecnico@example.com"]
        admin = users["admin@example.com"]
        policy = PointsPolicy.current()
        now = timezone.now()

        def new_donation(slug, description, defect, condition=""):
            category = Category.objects.get(slug=slug)
            return Donation.objects.create(
                donor=donor,
                category=category,
                description=description,
                reported_defect=defect,
                declared_condition=condition,
                terms_accepted_at=now,
                terms_version="1.0",
                estimated_points=policy.estimate_donation_points(
                    category.current_reference_value().value
                ),
            )

        # 1. Doação aguardando entrega ao laboratório.
        new_donation(
            "notebook",
            "Notebook 15 polegadas, 8 GB de RAM",
            "Não liga.",
            "Tela trincada",
        )

        # 2. Doação triada: quatro itens, um de cada nível, e pontos creditados.
        donation = new_donation(
            "computador-desktop",
            "Desktop gamer antigo",
            "Desliga sozinho após alguns minutos.",
        )
        donation.change_status(DonationStatus.RECEIVED, by=technician, note="Entregue no laboratório.")
        donation.change_status(DonationStatus.IN_TRIAGE, by=technician)
        TechnicalReport.objects.create(
            donation=donation,
            technician=technician,
            description="Fonte queimada; placa de vídeo, memória e HD funcionam ou têm reparo.",
            recycled_parts_notes="Gabinete e cabos enviados à reciclagem.",
            completed_at=now,
        )

        specs = [
            ("placa-de-video", "A", "Placa de vídeo 6 GB"),
            ("memoria-ram", "B", "2 × 8 GB DDR4"),
            ("hd", "C", "HD 1 TB com setores defeituosos"),
            ("fonte", "D", "Fonte 500 W queimada"),
        ]
        items = {}
        for slug, level, description in specs:
            category = Category.objects.get(slug=slug)
            wipe = {}
            if category.requires_data_wipe:
                wipe = {"data_wiped_at": now, "data_wipe_notes": "Sobrescrita completa."}
            item = Item.objects.create(
                donation=donation,
                category=category,
                description=description,
                condition_level=level,
                suggested_price=policy.suggested_price(
                    category.current_reference_value().value, level
                ),
                registered_by=technician,
                **wipe,
            )
            item.change_status(FIRST_DESTINATION[level], by=technician)
            items[level] = item

        RepairUpdate.objects.create(
            item=items["C"], technician=technician, note="Setores remapeados; em teste."
        )
        RecyclingRecord.objects.create(
            donation=donation,
            item=items["D"],
            technician=technician,
            description="Fonte sem conserto.",
        )

        donation.change_status(DonationStatus.COMPLETED, by=technician)
        points = policy.donation_points(item.suggested_price for item in items.values())
        Wallet.for_user(donor).credit_donation(donation, points, "Triagem concluída.")

        # 3. Item nível A publicado no catálogo pelo administrador.
        gpu = items["A"]
        gpu.change_status(
            ItemStatus.LISTED,
            by=admin,
            note="Publicado com o preço sugerido.",
            sale_price=gpu.suggested_price,
        )
