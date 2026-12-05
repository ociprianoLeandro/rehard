#!/usr/bin/env python3
"""Mede a latência da API pública do catálogo (RH-13, meta: p95 <= 2 s).

Só usa a biblioteca padrão do Python. Uso típico, com a API no ar:

    docker compose exec api python manage.py seed_catalog_perf --items 1000
    python3 scripts/homologacao/desempenho_catalogo.py \
        --base-url http://localhost:3000 --requests 200 --concurrency 5 \
        --output docs/homologacao-resultados/desempenho-catalogo.md

Cada cenário envia `--requests` requisições (depois de `--warmup` descartadas)
com `--concurrency` conexões simultâneas e mede o tempo até o corpo completo
chegar. O resultado é aprovado quando o p95 de TODOS os cenários é <= --limit.

Atenção: localhost mede só o servidor. Para a homologação, prefira rodar contra
o ambiente publicado e registre a rede usada.
"""

import argparse
import json
import math
import platform
import statistics
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

# (nome, caminho). Cobre o que a tela do catálogo e o detalhe realmente pedem.
SCENARIOS = [
    ("Listagem, 1ª página", "/api/catalog/items/"),
    ("Listagem, 48 por página", "/api/catalog/items/?page_size=48"),
    ("Listagem, página 5", "/api/catalog/items/?page=5"),
    ("Busca por texto", "/api/catalog/items/?q=memoria"),
    ("Busca por duas palavras", "/api/catalog/items/?q=notebook+dell"),
    ("Filtro de categoria + nível", "/api/catalog/items/?category=notebook&condition=A&condition=B"),
    ("Filtro de preço", "/api/catalog/items/?min_price=100&max_price=800"),
    ("Todos os filtros combinados", "/api/catalog/items/?q=dell&category=notebook&condition=A&min_price=50&max_price=2000"),
    ("Categorias com contagem", "/api/catalog/categories/"),
]


def percentile(sorted_values, fraction):
    """Percentil por posição mais próxima (método usado em SLOs): sem interpolar."""
    if not sorted_values:
        return math.nan
    rank = max(1, math.ceil(fraction * len(sorted_values)))
    return sorted_values[rank - 1]


def fetch(url, timeout):
    started = time.perf_counter()
    try:
        request = urllib.request.Request(url, headers={"Accept": "application/json"})
        with urllib.request.urlopen(request, timeout=timeout) as response:
            body = response.read()
            status = response.status
    except urllib.error.HTTPError as error:
        return time.perf_counter() - started, error.code, 0
    except (urllib.error.URLError, TimeoutError, OSError):
        return time.perf_counter() - started, 0, 0
    return time.perf_counter() - started, status, len(body)


def run_scenario(base_url, path, requests, concurrency, warmup, timeout):
    url = base_url.rstrip("/") + path
    for _ in range(warmup):
        fetch(url, timeout)
    with ThreadPoolExecutor(max_workers=concurrency) as pool:
        results = list(pool.map(lambda _: fetch(url, timeout), range(requests)))
    ok = [elapsed for elapsed, status, _ in results if status == 200]
    failures = len(results) - len(ok)
    ordered = sorted(ok)
    size = max((size for _, status, size in results if status == 200), default=0)
    return {
        "url": url,
        "n": len(results),
        "failures": failures,
        "p50": percentile(ordered, 0.50),
        "p95": percentile(ordered, 0.95),
        "p99": percentile(ordered, 0.99),
        "max": ordered[-1] if ordered else math.nan,
        "mean": statistics.fmean(ordered) if ordered else math.nan,
        "bytes": size,
    }


def catalog_size(base_url, timeout):
    """Total de itens disponíveis (campo `count` da paginação), para registrar no relatório."""
    try:
        with urllib.request.urlopen(base_url.rstrip("/") + "/api/catalog/items/?page_size=1", timeout=timeout) as response:
            return json.load(response).get("count")
    except (urllib.error.URLError, ValueError, OSError):
        return None


def ms(seconds):
    return "—" if math.isnan(seconds) else f"{seconds * 1000:.0f}"


def render(report, args, size):
    limit_ms = args.limit * 1000
    lines = [
        "# Desempenho do catálogo",
        "",
        f"- Data: {datetime.now():%d/%m/%Y %H:%M}",
        f"- Alvo: `{args.base_url}`",
        f"- Itens disponíveis no catálogo durante a medição: {size if size is not None else 'não foi possível ler'}",
        f"- Requisições por cenário: {args.requests} (mais {args.warmup} de aquecimento), {args.concurrency} simultâneas",
        f"- Máquina que gerou a carga: {platform.platform()}, Python {platform.python_version()}",
        f"- Meta: p95 <= {args.limit:g} s em todos os cenários",
        "",
        "| Cenário | n | Falhas | p50 (ms) | p95 (ms) | p99 (ms) | Máx. (ms) | Resposta (bytes) | Resultado |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---|",
    ]
    for name, row in report:
        passed = row["failures"] == 0 and not math.isnan(row["p95"]) and row["p95"] * 1000 <= limit_ms
        lines.append(
            f"| {name} | {row['n']} | {row['failures']} | {ms(row['p50'])} | {ms(row['p95'])} | "
            f"{ms(row['p99'])} | {ms(row['max'])} | {row['bytes']} | {'aprovado' if passed else '**reprovado**'} |"
        )
    approved = all(
        row["failures"] == 0 and not math.isnan(row["p95"]) and row["p95"] * 1000 <= limit_ms
        for _, row in report
    )
    lines += ["", f"**Conclusão: {'meta atendida' if approved else 'meta NÃO atendida'}** neste ambiente e com esta carga.", ""]
    return "\n".join(lines), approved


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--base-url", default="http://localhost:3000", help="Raiz do site (o Next encaminha /api para o Django).")
    parser.add_argument("--requests", type=int, default=200, help="Requisições medidas por cenário.")
    parser.add_argument("--concurrency", type=int, default=5, help="Conexões simultâneas.")
    parser.add_argument("--warmup", type=int, default=10, help="Requisições descartadas antes de medir.")
    parser.add_argument("--timeout", type=float, default=10.0, help="Tempo máximo por requisição, em segundos.")
    parser.add_argument("--limit", type=float, default=2.0, help="Meta de p95, em segundos.")
    parser.add_argument("--output", help="Arquivo .md onde gravar o relatório.")
    args = parser.parse_args()

    if args.requests < 20:
        parser.error("--requests precisa ser >= 20 para o p95 ter sentido.")

    size = catalog_size(args.base_url, args.timeout)
    if size is None:
        sys.exit(f"Não consegui acessar {args.base_url}/api/catalog/items/. A API está no ar?")

    report = []
    for name, path in SCENARIOS:
        print(f"medindo: {name} ...", file=sys.stderr)
        report.append((name, run_scenario(args.base_url, path, args.requests, args.concurrency, args.warmup, args.timeout)))

    text, approved = render(report, args, size)
    print(text)
    if args.output:
        with open(args.output, "w", encoding="utf-8") as file:
            file.write(text)
    sys.exit(0 if approved else 1)


if __name__ == "__main__":
    main()
