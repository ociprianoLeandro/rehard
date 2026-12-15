"""Confere se o domínio de um e-mail pode receber mensagens (cadastro).

Não envia e-mail nem confirma a posse da caixa. Recusa:

1. erro de digitação de provedor conhecido (``gmial.com``, ``gmail.co``…),
   com sugestão de correção — alguns desses domínios existem e recebem e-mail
   de terceiros, então o DNS sozinho não os pegaria;
2. domínio reservado para testes (RFC 2606/6761), exceto com
   ``EMAIL_ALLOW_TEST_DOMAINS`` ligado (CI, QA e ambiente local);
3. pela consulta DNS (``EMAIL_DOMAIN_CHECK``): domínio inexistente, domínio que
   declara não receber e-mail (null MX, RFC 7505) ou sem MX e sem endereço.

Se o DNS não responder, o cadastro segue: falha de rede não bloqueia ninguém.
"""

import logging

import dns.exception
import dns.name
import dns.resolver
from django.conf import settings
from django.core.exceptions import ValidationError

logger = logging.getLogger(__name__)

DNS_TIMEOUT_SECONDS = 3

TYPO_DOMAINS = {
    **dict.fromkeys(
        ("gmial.com", "gmai.com", "gmal.com", "gmil.com", "gmail.co", "gmail.con", "gmail.cm"),
        "gmail.com",
    ),
    **dict.fromkeys(
        ("hotmial.com", "hotmal.com", "hotmai.com", "hotmail.co", "hotmail.con"),
        "hotmail.com",
    ),
    **dict.fromkeys(("outlok.com", "outloo.com", "outlook.co", "outlook.con"), "outlook.com"),
    **dict.fromkeys(("yaho.com", "yahoo.con"), "yahoo.com"),
    **dict.fromkeys(("icloud.co", "icoud.com"), "icloud.com"),
}

RESERVED_DOMAINS = ("example.com", "example.net", "example.org")
RESERVED_SUFFIXES = ("test", "example", "invalid", "localhost")

INVALID = "Informe um e-mail válido."


def _is_reserved(domain):
    if any(domain == name or domain.endswith(f".{name}") for name in RESERVED_DOMAINS):
        return True
    return domain.rsplit(".", 1)[-1] in RESERVED_SUFFIXES


def check_email_domain(email):
    """Levanta ``ValidationError`` se o domínio do e-mail não pode receber mensagens."""
    local, _, domain = (email or "").strip().lower().rpartition("@")
    domain = domain.rstrip(".")
    if not local or "." not in domain:
        raise ValidationError(INVALID, code="invalid")

    if domain in TYPO_DOMAINS:
        raise ValidationError(
            f"Este e-mail parece ter um erro de digitação. "
            f"Você quis dizer {local}@{TYPO_DOMAINS[domain]}?",
            code="typo",
        )

    if _is_reserved(domain):
        if settings.EMAIL_ALLOW_TEST_DOMAINS:
            return
        raise ValidationError(
            f"Use um e-mail real: o domínio {domain} é reservado para testes.",
            code="reserved",
        )

    if not settings.EMAIL_DOMAIN_CHECK:
        return
    try:
        ascii_domain = domain.encode("idna").decode("ascii")
    except UnicodeError as exc:
        raise ValidationError(INVALID, code="invalid") from exc

    result = lookup_mail_domain(ascii_domain)
    if result == "no_domain":
        raise ValidationError(
            f"O domínio {domain} não existe. Confira o e-mail.", code="no_domain"
        )
    if result == "no_mail":
        raise ValidationError(
            f"O domínio {domain} não recebe e-mails. Confira o e-mail.", code="no_mail"
        )
    if result == "unknown":
        logger.warning("Consulta DNS sem resposta para %s; cadastro aceito.", ascii_domain)


def lookup_mail_domain(domain):
    """Consulta o DNS: ``ok``, ``no_domain``, ``no_mail`` ou ``unknown`` (sem resposta)."""
    try:
        resolver = dns.resolver.Resolver()
        resolver.lifetime = DNS_TIMEOUT_SECONDS
        answer = resolver.resolve(domain, "MX")
    except dns.resolver.NXDOMAIN:
        return "no_domain"
    except dns.resolver.NoAnswer:
        answer = None
    except dns.exception.DNSException:
        return "unknown"

    if answer is not None:
        # Null MX (RFC 7505): um único registro apontando para a raiz.
        if all(record.exchange == dns.name.root for record in answer):
            return "no_mail"
        return "ok"

    # Sem MX, o endereço do próprio domínio recebe e-mail (RFC 5321, 5.1).
    for rtype in ("A", "AAAA"):
        try:
            resolver.resolve(domain, rtype)
            return "ok"
        except dns.resolver.NXDOMAIN:
            return "no_domain"
        except dns.resolver.NoAnswer:
            continue
        except dns.exception.DNSException:
            return "unknown"
    return "no_mail"
