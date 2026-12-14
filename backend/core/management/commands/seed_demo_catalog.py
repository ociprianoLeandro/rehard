"""Catálogo de demonstração explícito, sem acesso a pagamentos ou senhas."""
import os
from io import BytesIO

from django.conf import settings
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone
from PIL import Image, ImageDraw, ImageFont

from accounts.models import Role, User
from catalog.models import Category, PointsPolicy
from donations.models import Donation, DonationPhoto, DonationStatus
from donations.registration import validate_photo
from laboratory.models import Item, ItemStatus, RepairUpdate, TechnicalReport
from laboratory.triage import route_items, store_item_photos, suggested_price_for, triage_problems
from wallet.services import complete_triage

PREFIX = "DEMO-RH17"
SPECS = [
    ("notebook", "A", "Notebook 14 pol. | 8 GB / 256 GB"),
    ("notebook", "B", "Notebook 15 pol. | 16 GB / 512 GB"),
    ("computador-desktop", "B", "Desktop compacto | 8 GB"),
    ("monitor", "A", "Monitor IPS 24 pol."),
    ("monitor", "B", "Monitor Full HD 21,5 pol."),
    ("placa-de-video", "A", "Placa de video | 6 GB"),
    ("placa-de-video", "B", "Placa de video | 4 GB"),
    ("memoria-ram", "A", "Memoria DDR4 | 16 GB"),
    ("memoria-ram", "B", "Memoria DDR4 | 8 GB"),
    ("ssd", "A", "SSD SATA | 480 GB"),
    ("ssd", "B", "SSD SATA | 240 GB"),
    ("perifericos", "A", "Teclado compacto USB"),
]
ACTORS = (
    ("demo-seed-doador@rehard.example", "Doador ficticio RH17", Role.USER),
    ("demo-seed-tecnico@rehard.example", "Tecnico ficticio RH17", Role.TECHNICIAN),
    ("demo-seed-admin@rehard.example", "Administrador ficticio RH17", Role.ADMIN),
)


def illustration(slug, title, number):
    """Ilustração original, identificada como tal; nunca uma foto do item."""
    palette = ["#dce9e1", "#dbe6ef", "#f0e4cf", "#e8e0ec"]
    im = Image.new("RGB", (1000, 720), palette[number % len(palette)])
    d = ImageDraw.Draw(im)
    ink, accent = "#263b38", "#7bab91"
    d.rounded_rectangle((58, 58, 942, 545), radius=30, fill="#f7f7f3")
    if slug in {"notebook", "monitor"}:
        d.rounded_rectangle((240, 110, 760, 405), radius=24, fill=ink)
        d.rounded_rectangle((263, 134, 737, 381), radius=12, fill=accent)
        if slug == "notebook":
            d.polygon([(240, 410), (760, 410), (850, 485), (150, 485)], fill="#60726b")
            d.rounded_rectangle((430, 430, 570, 464), radius=5, fill="#d6ddd7")
        else:
            d.rectangle((473, 405, 527, 465), fill=ink)
            d.rounded_rectangle((380, 463, 620, 483), radius=10, fill=ink)
    elif slug == "computador-desktop":
        d.rounded_rectangle((340, 120, 660, 480), radius=18, fill=ink)
        for y in range(174, 340, 36):
            d.line((380, y, 620, y), fill=accent, width=9)
        d.ellipse((482, 410, 518, 446), fill=accent)
    elif slug == "placa-de-video":
        d.rounded_rectangle((180, 205, 820, 400), radius=20, fill=ink)
        for x in (360, 640):
            d.ellipse((x-81, 222, x+81, 384), fill="#a1b3aa")
            d.ellipse((x-36, 267, x+36, 339), fill=ink)
            for dx, dy in ((0, -53), (53, 0), (0, 53), (-53, 0)):
                d.ellipse((x+dx-17, 303+dy-17, x+dx+17, 303+dy+17), fill=ink)
        d.rectangle((270, 400, 680, 418), fill="#c5a35b")
    elif slug == "memoria-ram":
        d.rounded_rectangle((185, 238, 815, 365), radius=10, fill=ink)
        for x in range(220, 760, 90):
            d.rounded_rectangle((x, 259, x+60, 343), radius=6, fill=accent)
        for x in range(220, 780, 18):
            d.rectangle((x, 365, x+8, 383), fill="#c5a35b")
    elif slug == "ssd":
        d.rounded_rectangle((312, 163, 688, 453), radius=22, fill=ink)
        d.rounded_rectangle((345, 197, 655, 419), radius=12, fill="#a1b3aa")
        d.text((500, 305), "SSD", anchor="mm", fill=ink, font=ImageFont.load_default(size=48))
    else:
        d.rounded_rectangle((180, 202, 820, 400), radius=18, fill=ink)
        for x in range(210, 775, 44):
            for y in range(228, 366, 36):
                d.rounded_rectangle((x, y, x+32, y+25), radius=4, fill=accent)
    d.text((60, 575), title, fill=ink, font=ImageFont.load_default(size=33))
    d.text((60, 636), "DEMONSTRACAO / ILUSTRACAO - NAO E FOTO DO PRODUTO", fill=ink,
           font=ImageFont.load_default(size=20))
    buf = BytesIO()
    im.save(buf, format="JPEG", quality=86, optimize=True)
    return SimpleUploadedFile(f"demo-{number:02d}.jpg", buf.getvalue(), content_type="image/jpeg")


def actor(email, name, role):
    user = User.objects.filter(email=email).first()
    if user is None:
        return User.objects.create_user(email, password=None, name=name, role=role, is_active=False)
    if user.name != name or user.role != role or user.is_active or user.has_usable_password() or user.is_staff:
        raise CommandError("Conta de fixture existente incompatível; nenhum registro será alterado.")
    return user


class Command(BaseCommand):
    help = "Planeja ou cria registros explicitamente fictícios para demonstração; nunca cria cobranças."

    def add_arguments(self, parser):
        parser.add_argument("--apply", action="store_true")
        parser.add_argument("--homologacao", action="store_true")

    def handle(self, *args, apply, homologacao, **options):
        if not apply:
            self.stdout.write("Plano: 12 itens A/B publicados, 3 doações adicionais e imagens ilustrativas. Nenhuma gravação. Use --apply em ambiente autorizado.")
            return
        if not settings.DEBUG and not (homologacao and os.getenv("RAILWAY_ENVIRONMENT_NAME") == "homologacao"):
            raise CommandError("Permitido apenas com DEBUG local ou --homologacao no ambiente Railway homologacao.")
        saved = []
        try:
            with transaction.atomic():
                donor, technician, admin = [actor(*a) for a in ACTORS]
                User.objects.select_for_update().get(pk=donor.pk)
                policy = PointsPolicy.current()
                if policy is None:
                    raise CommandError("Política de pontos ausente.")
                created = 0

                def donation(number, slug, title):
                    label = f"{PREFIX}-{number:02d} | {title}"
                    if Donation.objects.filter(donor=donor, description=label).exists():
                        return None
                    cat = Category.objects.get(slug=slug, is_active=True)
                    ref = cat.current_reference_value()
                    if ref is None:
                        raise CommandError(f"Sem referência para {slug}.")
                    return Donation.objects.create(
                        donor=donor, category=cat, description=label,
                        reported_defect="Cenário fictício; nenhum equipamento físico recebido.",
                        declared_condition="Demonstração", terms_accepted_at=timezone.now(),
                        terms_version=settings.DONATION_TERMS_VERSION,
                        estimated_points=policy.estimate_donation_points(ref.value),
                    )

                def photo(d, slug, title, number):
                    upload = illustration(slug, title, number)
                    validate_photo(upload, 1)
                    obj = DonationPhoto(donation=d)
                    obj.image.save(upload.name, upload, save=False)
                    saved.append((obj.image.storage, obj.image.name))
                    obj.save()

                def receive(d, triage=True):
                    d.change_status(DonationStatus.RECEIVED, by=technician, note="Recebimento fictício.")
                    if triage:
                        d.change_status(DonationStatus.IN_TRIAGE, by=technician, note="Triagem fictícia.")

                def add_item(d, slug, level, title, number, with_photo=False):
                    cat = Category.objects.get(slug=slug, is_active=True)
                    wipe = cat.requires_data_wipe
                    item = Item.objects.create(
                        donation=d, category=cat, description=f"Demonstração: {title}",
                        condition_level=level, suggested_price=suggested_price_for(cat, level),
                        registered_by=technician, data_wiped_at=timezone.now() if wipe else None,
                        data_wipe_notes="Registro fictício de apagamento; não houve dispositivo físico." if wipe else "",
                    )
                    if with_photo:
                        upload = illustration(slug, title, number)
                        validate_photo(upload, 1)
                        store_item_photos(item, [upload])
                        saved.extend((p.image.storage, p.image.name) for p in item.photos.all())
                    return item

                def complete(d):
                    TechnicalReport.objects.create(donation=d, technician=technician,
                        description="Laudo exclusivamente fictício de demonstração; nenhuma inspeção física.")
                    problems = triage_problems(d)
                    if problems:
                        raise CommandError("; ".join(problems))
                    route_items(d, by=technician)
                    complete_triage(d, by=technician)

                for n, (slug, level, title) in enumerate(SPECS, 1):
                    d = donation(n, slug, title)
                    if d is None:
                        continue
                    photo(d, slug, title, n)
                    receive(d)
                    item = add_item(d, slug, level, title, n, with_photo=True)
                    complete(d)
                    item.refresh_from_db()
                    item.change_status(
                        ItemStatus.LISTED, by=admin, sale_price=item.suggested_price,
                        public_description=f"{title} — item fictício de demonstração. Imagem ilustrativa.",
                        public_report="Cenário de catálogo para avaliação acadêmica. Não corresponde a equipamento inspecionado.",
                        note="Publicação de cenário fictício pelo seed RH17.",
                    )
                    created += 1
                # Estados adicionais da operação, sem pedidos nem pagamentos.
                for n, stage in ((13, "registered"), (14, "triage"), (15, "completed")):
                    title = f"Desktop de demonstracao {n}"
                    d = donation(n, "computador-desktop", title)
                    if d is None:
                        continue
                    photo(d, "computador-desktop", title, n)
                    if stage != "registered":
                        receive(d)
                    if stage == "completed":
                        repair = add_item(d, "placa-mae", "C", "Placa-mae em reparo ficticio", n)
                        add_item(d, "fonte", "D", "Fonte para reciclagem ficticia", n)
                        complete(d)
                        RepairUpdate.objects.create(item=repair, technician=technician,
                            note="Exemplo fictício: diagnóstico em andamento.")
                    created += 1
            self.stdout.write(self.style.SUCCESS(f"{created} doações fictícias criadas. Registros anteriores preservados."))
        except Exception:
            for storage, name in reversed(saved):
                try:
                    storage.delete(name)
                except OSError:
                    self.stderr.write("Falha de limpeza de imagem fictícia; conferir armazenamento.")
            raise
