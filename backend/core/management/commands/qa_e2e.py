import json
import sys
from importlib import import_module

from django.core.management.base import BaseCommand, CommandError

from core.qa_e2e import create_account, require_isolated_database


class Command(BaseCommand):
    help = "Prepara fixtures e consulta o PostgreSQL isolado de QA E2E."

    def add_arguments(self, parser):
        parser.add_argument("action")

    def handle(self, *args, action, **options):
        require_isolated_database()
        payload = json.load(sys.stdin)
        if action == "account":
            result = create_account(payload)
        else:
            suite, _, operation = action.partition("_")
            if suite not in {"buyer", "donor", "lab"} or not operation:
                raise CommandError(f"Ação de QA desconhecida: {action}")
            result = import_module(f"core.qa_e2e_{suite}").dispatch(operation, payload)
        self.stdout.write(json.dumps(result))
