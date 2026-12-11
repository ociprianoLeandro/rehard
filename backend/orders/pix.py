"""Integração de homologação Pix com Asaas; sem suporte a cobranças reais."""
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from decimal import Decimal
from hmac import compare_digest

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from laboratory.models import ItemStatus
from wallet.models import Wallet
from . import services
from .models import OrderStatus, Payment, PaymentStatus

BASE_URL = "https://api-sandbox.asaas.com/v3"


class AsaasUnavailable(Exception):
    pass


def configuration():
    key = os.getenv("ASAAS_SANDBOX_API_KEY", "")
    customer = os.getenv("ASAAS_SANDBOX_CUSTOMER_ID", "")
    if not key or not customer or key.startswith("$aact_prod_"):
        raise AsaasUnavailable("Asaas Sandbox não configurado com cliente e chave de homologação.")
    return key, customer


def asaas_api(method, endpoint, *, data=None):
    key, _ = configuration()
    request = urllib.request.Request(
        BASE_URL + endpoint,
        method=method,
        headers={"access_token": key, "User-Agent": "reHard-MVP-Sandbox/1.0",
                 "Content-Type": "application/json", "Accept": "application/json"},
        data=json.dumps(data).encode() if data is not None else None,
    )
    try:
        with urllib.request.urlopen(request, timeout=12) as response:
            return json.loads(response.read(1000000).decode())
    except (urllib.error.URLError, ValueError, TimeoutError) as exc:
        raise AsaasUnavailable("Não foi possível comunicar com o Asaas Sandbox.") from exc


def create_pix_for_order(order_id):
    _, customer = configuration()
    with transaction.atomic():
        # A mesma ordem de locks usada no checkout e na expiração: item → pedido.
        order = services._lock(order_id)
        if order.status != OrderStatus.AWAITING_PAYMENT or order.expires_at <= timezone.now():
            raise ValidationError("A reserva não está válida para gerar Pix.")
        if order.item.status != ItemStatus.RESERVED:
            raise ValidationError("O item não está reservado.")

        payment = order.payments.order_by("-created_at").first()
        if payment is None:
            data = {
                "customer": customer, "billingType": "PIX",
                "value": float(order.total),
                "dueDate": timezone.localdate().isoformat(),
                "description": f"reHard pedido {order.pk} (Sandbox)",
                "externalReference": f"rehard-order-{order.pk}",
            }
            result = asaas_api("POST", "/payments", data=data)
            remote_id = result.get("id")
            if not isinstance(remote_id, str) or not remote_id.startswith("pay_"):
                raise AsaasUnavailable("Asaas não retornou identificador de cobrança válido.")
            payment = Payment.objects.create(
                order=order, provider="asaas", external_id=remote_id,
                amount=order.total, expires_at=order.expires_at,
            )

        if not payment.pix_copy_paste:
            try:
                result = asaas_api(
                    "GET", "/payments/" +
                    urllib.parse.quote(payment.external_id, safe="") + "/pixQrCode"
                )
                copy_paste, qr_code = result.get("payload"), result.get("encodedImage")
                if not (isinstance(copy_paste, str) and copy_paste
                        and isinstance(qr_code, str) and qr_code):
                    raise AsaasUnavailable("QR Code indisponível no Asaas Sandbox.")
                payment.pix_copy_paste = copy_paste
                payment.pix_qr_code = qr_code
                payment.save(update_fields=["pix_copy_paste", "pix_qr_code", "updated_at"])
            except AsaasUnavailable:
                # A cobrança existe; mantê-la no banco evita duplicá-la ao tentar
                # novamente a consulta do QR Code.
                pass
        return payment


def valid_webhook_token(value):
    token = os.getenv("ASAAS_WEBHOOK_TOKEN", "")
    return bool(token and value and compare_digest(token, value))


def receive_webhook(event):
    if not isinstance(event, dict):
        raise ValidationError("Evento inválido.")
    # No Pix priorizamos RECEIVED: CONFIRMED pode ser temporário.
    if event.get("event") != "PAYMENT_RECEIVED":
        return "ignored"
    remote = event.get("payment")
    if not isinstance(remote, dict) or not isinstance(remote.get("id"), str):
        raise ValidationError("Evento sem ID de pagamento.")
    match = Payment.objects.filter(
        provider="asaas", external_id=remote["id"]
    ).values("id", "order_id").first()
    if match is None:
        return "unknown"

    with transaction.atomic():
        order = services._lock(match["order_id"])
        payment = Payment.objects.select_for_update().get(pk=match["id"])
        if payment.status == PaymentStatus.CONFIRMED:
            return "duplicate"
        # Não transformar eventos incompletos em vendas. O Asaas inclui
        # estes campos nos eventos de cobranças; extras novos são tolerados.
        required = ("value", "externalReference", "billingType", "status", "customer")
        if any(field not in remote or remote[field] is None for field in required):
            raise ValidationError("Evento de pagamento incompleto.")
        if remote["billingType"] != "PIX" or remote["status"] != "RECEIVED":
            raise ValidationError("Evento não corresponde a um Pix recebido.")
        expected_customer = os.getenv("ASAAS_SANDBOX_CUSTOMER_ID", "")
        if not expected_customer or remote["customer"] != expected_customer:
            raise ValidationError("Cliente Asaas Sandbox divergente.")
        try:
            received_value = Decimal(str(remote["value"]))
            if not received_value.is_finite() or received_value != payment.amount:
                raise ValidationError("Valor de cobrança divergente.")
        except (ValueError, ArithmeticError) as exc:
            raise ValidationError("Valor de cobrança inválido.") from exc
        if remote["externalReference"] != f"rehard-order-{order.pk}":
            raise ValidationError("Referência externa incorreta.")
        if payment.amount != order.total:
            raise ValidationError("Valor local da cobrança divergente.")
        now = timezone.now()
        payment.status = PaymentStatus.CONFIRMED
        payment.confirmed_at = now
        payment.save(update_fields=["status", "confirmed_at", "updated_at"])

        # Depois de expiração/cancelamento, registrar recebimento para
        # conciliação/estorno manual; nunca vender ou debitar indevidamente.
        if (order.status != OrderStatus.AWAITING_PAYMENT
                or order.expires_at <= now
                or order.item.status != ItemStatus.RESERVED):
            if order.status == OrderStatus.AWAITING_PAYMENT and order.expires_at <= now:
                services._release(
                    order, OrderStatus.EXPIRED, by=None,
                    note="Pix tardio: estorno ou conciliação manual obrigatórios.",
                )
            return "manual_review"

        if order.points_used:
            Wallet.for_user(order.buyer).debit_order(
                order, order.points_used, f"Compra paga: pedido #{order.pk}."
            )
        order.status, order.paid_at = OrderStatus.PAID, now
        order.save(update_fields=["status", "paid_at", "updated_at"])
        order.item.change_status(
            ItemStatus.SOLD, by=order.buyer,
            note=f"Pix Asaas confirmado: pedido #{order.pk}.",
        )
        return "paid"
