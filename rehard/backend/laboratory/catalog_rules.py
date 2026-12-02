"""Regras de visibilidade do catálogo público (RF17, RF18).

Fica em um único lugar para que listagem, busca, filtros, categorias,
detalhe e fotos nunca discordem sobre o que está à venda.
"""

from .models import ItemStatus

# Itens à venda: só `No catálogo`. Reservado, vendido, reciclado, em estoque,
# em reparo e identificado ficam fora das ofertas.
AVAILABLE_STATUSES = (ItemStatus.LISTED,)

# Detalhe e fotos seguem acessíveis enquanto o item está reservado (30 min):
# quem abriu o produto vê "reservado" em vez de um erro. Vendido, reciclado e
# os ainda não publicados respondem 404.
DETAIL_VISIBLE_STATUSES = (ItemStatus.LISTED, ItemStatus.RESERVED)


def is_available(item):
    return item.status in AVAILABLE_STATUSES
