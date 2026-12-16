#!/usr/bin/env python3
"""Medição simples de p95 do catálogo (RNF01); executar no ambiente publicado.

Isto mede latência HTTP observada pelo cliente em requisições sequenciais.
Não substitui teste formal de carga, observabilidade ou monitoramento mensal.
"""
import argparse
import json
import math
import statistics
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


def sample(url, timeout):
    request = Request(url, headers={"Accept": "application/json", "User-Agent": "reHard-RNF01-smoke/1.0"})
    start = time.perf_counter()
    with urlopen(request, timeout=timeout) as response:
        if response.status != 200:
            raise ValueError(f"Resposta HTTP {response.status}, esperado 200.")
        payload = json.load(response)
        if not isinstance(payload, dict) or "results" not in payload:
            raise ValueError("Resposta não corresponde à listagem paginada do catálogo.")
    return time.perf_counter() - start


def main():
    parser = argparse.ArgumentParser(description="Amostragem p95 HTTP do catálogo reHard (RNF01).")
    parser.add_argument("--url", default="http://localhost:3000/api/catalog/items/",
                        help="URL pública do catálogo (utilize HTTPS em homologação).")
    parser.add_argument("--samples", type=int, default=40, help="Amostras sequenciais (mínimo 20).")
    parser.add_argument("--timeout", type=float, default=10.0, help="Timeout por requisição (s).")
    parser.add_argument("--target", type=float, default=2.0, help="Meta p95 em segundos.")
    args = parser.parse_args()
    if args.samples < 20 or args.timeout <= 0 or args.target <= 0:
        parser.error("samples deve ser >=20 e timeout/target devem ser positivos.")

    latencies = []
    try:
        for _ in range(args.samples):
            latencies.append(sample(args.url, args.timeout))
    except (HTTPError, URLError, ValueError, OSError, json.JSONDecodeError) as exc:
        print(f"Falha de medição: {exc}", file=sys.stderr)
        return 2

    sorted_values = sorted(latencies)
    p95 = sorted_values[math.ceil(0.95 * len(sorted_values)) - 1]
    print(f"Catálogo: {args.samples} amostras, média={statistics.mean(latencies):.3f}s, "
          f"p95={p95:.3f}s, máximo={max(latencies):.3f}s, meta={args.target:.3f}s")
    print("Método: requisições sequenciais, latência ponta a ponta, sem concorrência.")
    return 0 if p95 <= args.target else 1


if __name__ == "__main__":
    raise SystemExit(main())
