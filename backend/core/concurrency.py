"""Apoio aos testes de concorrência (RH-13).

Usado só com `TransactionTestCase`: cada operação roda em uma thread com a
própria conexão ao PostgreSQL, então as travas (`select_for_update`) e as
constraints do banco são exercitadas de verdade. Em `TestCase` comum tudo
roda em uma única transação e a disputa não acontece.

O nome não começa com `test` de propósito, para o descobridor de testes do
Django não tratar este módulo como um arquivo de testes.
"""

import threading

from django.db import connection

OK = "ok"
ERROR = "error"


def run_concurrently(*calls, timeout=30):
    """Executa cada função em uma thread, liberadas juntas por uma barreira.

    Devolve uma lista `(OK, valor)` ou `(ERROR, exceção)` na mesma ordem de
    `calls`. As exceções são devolvidas, não engolidas: o teste decide quais
    são esperadas (por exemplo, `ValidationError` para quem perdeu a disputa)
    e qualquer outra aparece na mensagem da asserção.

    Falha se alguma thread não terminar no prazo, o que indica deadlock.
    """
    barrier = threading.Barrier(len(calls))
    outcomes = [None] * len(calls)

    def worker(index, call):
        try:
            barrier.wait(timeout=10)
            outcomes[index] = (OK, call())
        except Exception as exc:  # noqa: BLE001 - o teste inspeciona a exceção
            outcomes[index] = (ERROR, exc)
        finally:
            # Cada thread abriu a própria conexão; fechar evita que o banco de
            # teste fique "em uso" na hora de ser limpo ou removido.
            connection.close()

    threads = [
        threading.Thread(target=worker, args=(index, call), daemon=True)
        for index, call in enumerate(calls)
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout)

    if any(thread.is_alive() for thread in threads) or None in outcomes:
        raise AssertionError(
            "Uma das operações concorrentes não terminou no prazo (possível deadlock)."
        )
    return outcomes


def kinds(outcomes):
    """Resultados ordenados (`["error", "ok"]`), independentes de qual thread venceu."""
    return sorted(kind for kind, _ in outcomes)


def errors(outcomes):
    """As exceções de quem falhou."""
    return [value for kind, value in outcomes if kind == ERROR]


def values(outcomes):
    """Os valores de quem concluiu."""
    return [value for kind, value in outcomes if kind == OK]
