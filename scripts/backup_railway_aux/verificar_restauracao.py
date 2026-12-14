"""Confere, com o próprio código do reHard, o banco e as fotos restaurados.

Roda dentro da imagem do backend, em rede isolada, chamado por
scripts/backup_railway.py. Imprime um JSON só com totais e falhas.
"""
import hashlib
import json
import os
import sys

import django

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
sys.path.insert(0, "/app")
django.setup()

from django.core.management import call_command  # noqa: E402
from django.db import connection  # noqa: E402
from django.db.migrations.executor import MigrationExecutor  # noqa: E402
from PIL import Image  # noqa: E402

from donations.models import DonationPhoto  # noqa: E402
from laboratory.models import ItemPhoto  # noqa: E402
from wallet.models import PointTransactionKind, Wallet  # noqa: E402

with open("/origem.json", encoding="utf-8") as arquivo:
    objetos = json.load(arquivo)["objetos"]

falhas = []

# Um backup pode ser anterior ao código atual; aqui o banco é descartável.
executor = MigrationExecutor(connection)
pendentes = len(executor.migration_plan(executor.loader.graph.leaf_nodes()))
if pendentes:
    call_command("migrate", interactive=False, verbosity=0)

carteiras = movimentos = 0
for carteira in Wallet.objects.prefetch_related("transactions"):
    carteiras += 1
    saldo = 0
    for movimento in sorted(carteira.transactions.all(), key=lambda m: m.pk):
        movimentos += 1
        credito = movimento.kind == PointTransactionKind.DONATION_CREDIT
        saldo += movimento.points if credito else -movimento.points
        if movimento.balance_after != saldo:
            falhas.append(f"movimentação {movimento.pk}: saldo após não confere")
    if carteira.balance != saldo:
        falhas.append(f"carteira {carteira.pk}: saldo difere do extrato")

fotos = 0
referenciados = set()
for modelo in (DonationPhoto, ItemPhoto):
    for foto in modelo.objects.all():
        fotos += 1
        referenciados.add(foto.image.name)
        identificacao = f"{modelo.__name__} {foto.pk}"
        esperado = objetos.get(foto.image.name)
        if esperado is None:
            falhas.append(f"{identificacao}: objeto ausente no backup")
            continue
        try:
            with foto.image.open("rb") as arquivo:
                if hashlib.sha256(arquivo.read()).hexdigest() != esperado["sha256"]:
                    falhas.append(f"{identificacao}: hash diferente")
                arquivo.seek(0)
                with Image.open(arquivo) as imagem:
                    imagem.verify()
        except Exception as erro:  # noqa: BLE001 - toda falha de leitura entra no relatório
            falhas.append(f"{identificacao}: não abriu ({type(erro).__name__})")

print(json.dumps({
    "migrations_aplicadas": pendentes,
    "carteiras": carteiras,
    "movimentacoes": movimentos,
    "fotos_lidas": fotos,
    "objetos_sem_registro": len(set(objetos) - referenciados),
    "falhas": falhas,
}))
