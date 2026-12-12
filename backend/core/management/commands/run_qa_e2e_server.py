"""Run the real Django browser-test server with a local stand-in for Asaas."""

import os
import re
from unittest.mock import patch

from django.core.management import BaseCommand, CommandError, call_command

from core.qa_e2e import require_isolated_database


MOCK_CUSTOMER = "cus_qa_e2e_mock"
MOCK_PIX_CODE = "REHARD QA ONLY"
# PNG of a QR code containing MOCK_PIX_CODE (plain text with no payment data).
MOCK_QR_PNG = (
    "iVBORw0KGgoAAAANSUhEUgAAADoAAAA6AQAAAADJwHeFAAAAsklEQVR4nJ2RvwoCMQzG"
    "v167CIX6EK4HSteD9m18IB/G6aA3uQjeKri7XtGxJeIfMLnxsiT8SL58IYrwiaH5ZmB"
    "poUzOKnISplET6zHIERg7OV7TXNBGSVzSKIIM62dVglC5Okqc7Mw9G7H9YCN6RkDJp"
    "3MXEiNkXfL0Jw3qpvU9uwtEZOFEjzJHXYVyeMBNTLlBjr69CYcATnvhEFiVcaZD5I"
    "VDaJQL227wfuF2+eN+8QIM/kCP6B7mGwAAAABJRU5ErkJggg=="
)


def mock_asaas_api(method, endpoint, *, data=None):
    # RH-15: antes de criar, a aplicação procura cobrança anterior pela referência.
    # Neste simulador nenhuma resposta se perde, então a busca nunca encontra nada.
    if method == "GET" and re.fullmatch(
        r"/payments\?externalReference=rehard-order-\d+&limit=100", endpoint
    ):
        return {"object": "list", "hasMore": False, "totalCount": 0, "data": []}
    if method == "POST" and endpoint == "/payments" and data:
        reference = re.fullmatch(r"rehard-order-(\d+)", data.get("externalReference", ""))
        if reference and data.get("customer") == MOCK_CUSTOMER and data.get("billingType") == "PIX":
            return {"id": f"pay_rehard_qa_{reference[1]}"}
    if method == "GET" and re.fullmatch(r"/payments/pay_rehard_qa_\d+/pixQrCode", endpoint):
        return {"payload": MOCK_PIX_CODE, "encodedImage": MOCK_QR_PNG}
    raise AssertionError(f"Unexpected operation in the Asaas QA mock: {method} {endpoint}")


class Command(BaseCommand):
    help = "Run Django for isolated Playwright tests with a simulated Asaas Sandbox."

    def add_arguments(self, parser):
        parser.add_argument("addrport", nargs="?", default="127.0.0.1:8000")

    def handle(self, *args, **options):
        require_isolated_database()
        if not 32 <= len(os.environ.get("ASAAS_WEBHOOK_TOKEN", "")) <= 255:
            raise CommandError("Set a per-run ASAAS_WEBHOOK_TOKEN of at least 32 characters.")

        simulated_settings = {
            "ASAAS_SANDBOX_API_KEY": "$aact_hmlg_qa_e2e_mock",
            "ASAAS_SANDBOX_CUSTOMER_ID": MOCK_CUSTOMER,
        }
        with patch.dict(os.environ, simulated_settings), patch(
            "orders.pix.asaas_api", new=mock_asaas_api
        ):
            self.stdout.write("Playwright QA server using a local Asaas simulation.")
            call_command("runserver", options["addrport"], use_reloader=False)
