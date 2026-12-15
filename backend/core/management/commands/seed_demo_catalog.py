"""Catálogo de demonstração explícito, sem acesso a pagamentos ou senhas."""
import os
from pathlib import Path

from django.conf import settings
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from accounts.models import Role, User
from catalog.models import Category, ConditionLevel, PointsPolicy
from donations.models import Donation, DonationPhoto, DonationStatus
from donations.registration import validate_photo
from laboratory.models import Item, ItemStatus, RepairUpdate, TechnicalReport
from laboratory.triage import route_items, store_item_photos, suggested_price_for, triage_problems
from wallet.services import complete_triage

PREFIX = "DEMO-RH17"
# Fotos com licença livre; origem, autor e licença em demo_photos/CREDITOS.md.
PHOTOS = Path(__file__).resolve().parents[2] / "demo_photos"

# (número, categoria, nível, nome, descrição pública, resumo técnico público, foto, crédito)
# O número identifica a doação de origem e nunca muda. A lista está na ordem
# em que os itens aparecem no catálogo, do mais recente para o mais antigo.
def photo_credit(author=None, license=None):
    """Linha de crédito da descrição pública; nenhuma foto é do próprio item."""
    if not author:
        return "Foto ilustrativa."
    return f"Foto ilustrativa adaptada de {author}, {license}, via Wikimedia Commons."


SPECS = [
    (1, "notebook", "A", "Notebook 14 pol. Full HD | 4 GB / 64 GB",
     "Notebook leve com tela Full HD, bom para estudo e navegação.",
     "Tela sem manchas, teclado e touchpad revisados, bateria com boa autonomia.",
     "01-notebook.jpg", photo_credit()),
    (2, "notebook", "B", "Notebook 11,6 pol. | 2 GB / 16 GB",
     "Notebook compacto para navegação, documentos e aulas online.",
     "Carcaça com riscos leves; tela e teclado sem defeitos.",
     "02-notebook.jpg", photo_credit("Tkaiser", "CC BY 3.0")),
    (3, "computador-desktop", "B", "Desktop torre | 16 GB / 480 GB SSD",
     "Computador completo em gabinete com iluminação, para estudo e jogos leves.",
     "Gabinete com marcas de uso; fonte, ventoinhas e portas USB testadas.",
     "03-desktop.jpg", photo_credit("Yelderberry", "CC BY-SA 4.0")),
    (4, "monitor", "A", "Monitor LCD Samsung SyncMaster 15 pol.",
     "Monitor com entrada VGA, bom como segunda tela ou para uso básico.",
     "Tela sem pixels mortos nem manchas; base firme.",
     "04-monitor.jpg", photo_credit("Museo8bits", "CC BY-SA 4.0")),
    (5, "monitor", "B", "Monitor LCD Samsung SyncMaster 17 pol.",
     "Monitor com entrada VGA para escritório e estudo.",
     "Moldura com riscos leves; imagem uniforme.",
     "05-monitor.jpg", photo_credit("hildgrim", "CC BY-SA 2.0")),
    (6, "placa-de-video", "A", "Placa de vídeo Radeon RX 5600 XT | 6 GB",
     "Placa dedicada para jogos e edição de vídeo.",
     "Ventoinhas limpas e silenciosas; temperatura normal em teste de carga.",
     "06-placa-de-video.jpg", photo_credit("ITEagle Europe - Sebastiaan Broekhoven", "CC BY-SA 4.0")),
    (7, "placa-de-video", "B", "Placa de vídeo Radeon RX 570 | 8 GB",
     "Placa dedicada para jogos leves e para ligar mais monitores.",
     "Dissipador com marcas de uso; todas as saídas de vídeo testadas.",
     "07-placa-de-video.jpg", photo_credit("ITEagle Europe - Sebastiaan Broekhoven", "CC BY-SA 4.0")),
    (8, "memoria-ram", "A", "Kit de memória DDR4 HyperX Fury | 2 × 16 GB",
     "Dois módulos DIMM DDR4 de 3200 MHz para desktop.",
     "Os dois módulos foram aprovados em teste completo de memória.",
     "08-memoria-ram.jpg", photo_credit("PantheraLeo1359531", "CC BY 4.0")),
    (9, "memoria-ram", "B", "Memória DDR4 G.Skill Ripjaws V | 8 GB",
     "Módulo DIMM DDR4 para ampliar a memória do desktop.",
     "Dissipador com marcas de uso; aprovada em teste completo de memória.",
     "09-memoria-ram.jpg", photo_credit("ElooKoN", "CC BY-SA 4.0")),
    (10, "ssd", "A", "SSD NVMe M.2 PNY XLR8 | 1 TB",
     "SSD NVMe para deixar o computador muito mais rápido. Requer slot M.2.",
     "Saúde do disco acima de 95% nos dados SMART.",
     "10-ssd.jpg", photo_credit("Jacek Halicki", "CC BY-SA 4.0")),
    (11, "ssd", "B", "SSD SATA 2,5 pol. OCZ Vertex 2 | 120 GB",
     "SSD para instalar o sistema em notebook ou desktop.",
     "Saúde do disco acima de 85% nos dados SMART; carcaça com riscos.",
     "11-ssd.jpg", photo_credit("D-Kuru", "CC BY-SA 3.0 AT")),
    (12, "perifericos", "A", "Teclado Razer Ornata Chroma USB",
     "Teclado com fio e iluminação RGB.",
     "Todas as teclas e a iluminação testadas; higienizado.",
     "12-teclado.jpg", photo_credit("D-Kuru", "CC BY-SA 3.0 AT")),
    (16, "placa-mae", "A", "Placa-mãe ASRock A320M | soquete AM4",
     "Placa-mãe Micro-ATX para processadores AMD Ryzen.",
     "Slots de memória, PCI Express e portas traseiras testados.",
     "16-placa-mae.jpg", photo_credit("Jacek Halicki", "CC BY-SA 4.0")),
    (18, "processador", "A", "Processador Intel Core i7-12700KF",
     "Processador de 12 núcleos para soquete LGA1700. Requer placa de vídeo dedicada.",
     "Contatos íntegros; estável em teste de carga.",
     "18-processador.jpg", photo_credit("Jacek Halicki", "CC BY-SA 4.0")),
    (19, "processador", "B", "Processador Intel para desktop | soquete 478",
     "Processador para reposição em computadores mais antigos.",
     "Pinos alinhados e íntegros; estável em teste de carga.",
     "19-processador.jpg", photo_credit("Lamproslefteris", "CC BY-SA 4.0")),
    (20, "hd", "A", "HD Seagate 3,5 pol. SATA | 500 GB",
     "Disco rígido para desktop, bom para guardar arquivos.",
     "Sem setores defeituosos nos dados SMART.",
     "20-hd.jpg", photo_credit("Gpkp", "CC BY-SA 4.0")),
    (21, "hd", "B", "HD Seagate 2,5 pol. SATA | 320 GB",
     "Disco rígido para notebook ou case externo.",
     "Carcaça com riscos; sem setores defeituosos nos dados SMART.",
     "21-hd.jpg", photo_credit("Korail2012", "CC BY-SA 3.0")),
    (22, "fonte", "B", "Fonte Corsair HX620 | 620 W",
     "Fonte modular para desktop, com conectores SATA e PCI Express.",
     "Tensões dentro da faixa em teste com carga; ventoinha revisada.",
     "22-fonte.jpg", photo_credit()),
    (17, "placa-mae", "C", "Placa-mãe Dell ATX | soquete 370",
     "Placa-mãe para reposição em computadores Dell PowerEdge 500SC.",
     "Capacitores estufados substituídos e BIOS regravada.",
     "17-placa-mae.jpg", photo_credit("RichardG867", "CC BY-SA 4.0")),
    (23, "fonte", "C", "Fonte ATX | 450 W",
     "Fonte para desktop de uso básico.",
     "Ventoinha travada substituída; tensões dentro da faixa em teste com carga.",
     "23-fonte.jpg", photo_credit("Victor Korniyenko", "CC BY-SA 3.0")),
]

# Laudo público por nível; o texto específico de cada item vem antes.
LEVEL_REPORTS = {
    ConditionLevel.A: "Funcionando, com poucos sinais de uso. Passou nos testes de bancada.",
    ConditionLevel.B: "Funcionando, com marcas de uso que não afetam o desempenho. Passou nos testes de bancada.",
    ConditionLevel.C: "Chegou com defeito e foi reparado pelo laboratório. Passou nos testes de bancada após o reparo.",
}
# Doações que ficam fora do catálogo, para mostrar outras etapas da operação.
EXTRA_DONATIONS = ((13, "registered"), (14, "triage"), (15, "completed"))
EXTRA_PHOTO = "03-desktop.jpg"
ACTORS = (
    ("demo-seed-doador@rehard.example", "Doador ficticio RH17", Role.USER),
    ("demo-seed-tecnico@rehard.example", "Tecnico ficticio RH17", Role.TECHNICIAN),
    ("demo-seed-admin@rehard.example", "Administrador ficticio RH17", Role.ADMIN),
)


def photo_upload(name):
    return SimpleUploadedFile(name, (PHOTOS / name).read_bytes(), content_type="image/jpeg")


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
            self.stdout.write(
                f"Plano: {len(SPECS)} itens publicados em {len({s[1] for s in SPECS})} categorias, "
                f"{len(SPECS) + len(EXTRA_DONATIONS)} doações e fotos com licença livre. "
                "Nenhuma gravação. Use --apply em ambiente autorizado."
            )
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
                    # O número basta: corrigir um nome não duplica a doação.
                    code = f"{PREFIX}-{number:02d} |"
                    if Donation.objects.filter(donor=donor, description__startswith=code).exists():
                        return None
                    cat = Category.objects.get(slug=slug, is_active=True)
                    ref = cat.current_reference_value()
                    if ref is None:
                        raise CommandError(f"Sem referência para {slug}.")
                    return Donation.objects.create(
                        donor=donor, category=cat, description=f"{code} {title}",
                        reported_defect="Cenário fictício; nenhum equipamento físico recebido.",
                        declared_condition="Demonstração", terms_accepted_at=timezone.now(),
                        terms_version=settings.DONATION_TERMS_VERSION,
                        estimated_points=policy.estimate_donation_points(ref.value),
                    )

                def photo(d, name):
                    upload = photo_upload(name)
                    validate_photo(upload, 1)
                    obj = DonationPhoto(donation=d)
                    obj.image.save(upload.name, upload, save=False)
                    saved.append((obj.image.storage, obj.image.name))
                    obj.save()

                def receive(d, triage=True):
                    d.change_status(DonationStatus.RECEIVED, by=technician, note="Recebimento fictício.")
                    if triage:
                        d.change_status(DonationStatus.IN_TRIAGE, by=technician, note="Triagem fictícia.")

                def add_item(d, number, slug, level, title, photo_name=None):
                    cat = Category.objects.get(slug=slug, is_active=True)
                    wipe = cat.requires_data_wipe
                    item = Item.objects.create(
                        donation=d, category=cat, description=f"{PREFIX}-{number:02d} | {title}",
                        condition_level=level, suggested_price=suggested_price_for(cat, level),
                        registered_by=technician, data_wiped_at=timezone.now() if wipe else None,
                        data_wipe_notes="Registro fictício de apagamento; não houve dispositivo físico." if wipe else "",
                    )
                    if photo_name:
                        upload = photo_upload(photo_name)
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

                # Do último para o primeiro: o catálogo mostra primeiro o mais recente.
                for number, slug, level, title, text, report, photo_name, credit in reversed(SPECS):
                    d = donation(number, slug, title)
                    if d is None:
                        continue
                    photo(d, photo_name)
                    receive(d)
                    item = add_item(d, number, slug, level, title, photo_name)
                    complete(d)
                    if level == ConditionLevel.C:
                        # Mesmo caminho da tela do técnico (CompleteRepairView).
                        note = "Reparo concluído: cenário fictício de demonstração."
                        item.change_status(ItemStatus.IN_STOCK, by=technician, note=note)
                        RepairUpdate.objects.create(item=item, technician=technician, note=note)
                    item.refresh_from_db()
                    description = f"{title}\n{text}\n\n{credit}"
                    item.change_status(
                        ItemStatus.LISTED, by=admin, sale_price=item.suggested_price,
                        public_description=description,
                        public_report=f"{report} {LEVEL_REPORTS[level]}",
                        note="Publicação de cenário fictício pelo seed RH17.",
                    )
                    created += 1
                # Estados adicionais da operação, sem pedidos nem pagamentos.
                for n, stage in EXTRA_DONATIONS:
                    title = f"Desktop doado {n}"
                    d = donation(n, "computador-desktop", title)
                    if d is None:
                        continue
                    photo(d, EXTRA_PHOTO)
                    if stage != "registered":
                        receive(d)
                    if stage == "completed":
                        repair = add_item(d, n, "placa-mae", "C", "Placa-mãe em reparo")
                        add_item(d, n, "fonte", "D", "Fonte para reciclagem")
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
