"""Expira reservas vencidas e devolve os itens ao catálogo (RN18).

Uso: python manage.py expire_orders

As operações de pedido já expiram as reservas vencidas que encontram; este
comando garante a liberação mesmo sem acessos. Em homologação/produção,
agendar a cada minuto (cron ou agendador da plataforma de deploy, RH-14).
"""

from django.core.management.base import BaseCommand

from orders.services import expire_stale_orders


class Command(BaseCommand):
    help = "Expira pedidos não pagos cujo prazo de reserva terminou."

    def handle(self, *args, **options):
        expired = expire_stale_orders()
        self.stdout.write(f"{expired} pedido(s) expirado(s).")
