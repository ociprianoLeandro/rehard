"""Validação de transições de status (seção 6.3 do documento de requisitos)."""

from django.core.exceptions import ValidationError


def ensure_transition(transitions, choices, current, new, entity):
    """Lança ValidationError se `current -> new` não estiver em `transitions`.

    `transitions` mapeia cada status para o conjunto de próximos status
    permitidos; status ausentes do mapa são finais.
    """
    if new not in transitions.get(current, frozenset()):
        raise ValidationError(
            f"Transição de {entity} inválida: "
            f"{_label(choices, current)} → {_label(choices, new)}.",
            code="invalid_transition",
        )


def _label(choices, value):
    try:
        return choices(value).label
    except ValueError:
        return str(value)
