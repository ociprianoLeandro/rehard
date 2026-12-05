#!/usr/bin/env python3
"""Calcula a meta "80% concluem o cadastro de doação em até 3 min" (RH-13).

Lê o CSV preenchido nas sessões (registro_cadastro_doacao.csv) e conta como
sucesso apenas quem **concluiu**, **sem ajuda do facilitador** e em **até 180 s**
(`duracao_s`). Mostra o resultado geral e por perfil, com intervalo de confiança
de 95% (Wilson), porque com poucos participantes o percentual sozinho engana.

Uso:
    python3 calcular_meta_cadastro.py registro_cadastro_doacao.csv [--limite 180] [--meta 0.8] [--minimo 10]
Código de saída: 0 meta atendida; 1 não atendida; 2 amostra pequena demais para concluir.
"""
import argparse
import csv
import math
import statistics
import sys
from collections import defaultdict

SIM = {"sim", "s", "yes", "true", "1"}


def wilson(successes, n, z=1.96):
    if n == 0:
        return (math.nan, math.nan)
    p = successes / n
    denom = 1 + z * z / n
    center = (p + z * z / (2 * n)) / denom
    margin = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return (max(0.0, center - margin), min(1.0, center + margin))


def load(path):
    rows = []
    with open(path, newline="", encoding="utf-8") as file:
        for number, row in enumerate(csv.DictReader(file), start=2):
            if not any((value or "").strip() for value in row.values()):
                continue
            try:
                seconds = float(str(row["duracao_s"]).replace(",", "."))
            except (KeyError, ValueError):
                sys.exit(f"Linha {number}: duracao_s ausente ou não numérica ({row.get('duracao_s')!r}).")
            rows.append(
                {
                    "id": row.get("participante", "").strip() or f"linha {number}",
                    "perfil": row.get("perfil", "").strip() or "(sem perfil)",
                    "segundos": seconds,
                    "concluiu": row.get("concluiu", "").strip().lower() in SIM,
                    "ajuda": row.get("ajuda_do_facilitador", "").strip().lower() in SIM,
                }
            )
    return rows


def summarize(rows, limit):
    ok = [r for r in rows if r["concluiu"] and not r["ajuda"] and r["segundos"] <= limit]
    times = sorted(r["segundos"] for r in rows if r["concluiu"])
    low, high = wilson(len(ok), len(rows))
    return {
        "n": len(rows),
        "ok": len(ok),
        "pct": len(ok) / len(rows) if rows else math.nan,
        "low": low,
        "high": high,
        "concluiram": sum(r["concluiu"] for r in rows),
        "com_ajuda": sum(r["ajuda"] for r in rows),
        "mediana": statistics.median(times) if times else math.nan,
        "maximo": times[-1] if times else math.nan,
    }


def fmt(value, pct=False):
    if isinstance(value, float) and math.isnan(value):
        return "—"
    return f"{value * 100:.0f}%" if pct else f"{value:.0f}"


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("csv")
    parser.add_argument("--limite", type=float, default=180, help="Tempo máximo, em segundos (padrão: 180).")
    parser.add_argument("--meta", type=float, default=0.8, help="Fração mínima de sucesso (padrão: 0,8).")
    parser.add_argument("--minimo", type=int, default=10, help="Participantes mínimos para concluir (padrão: 10).")
    args = parser.parse_args()

    rows = load(args.csv)
    if not rows:
        sys.exit("Nenhuma sessão registrada ainda: preencha o CSV.")
    groups = defaultdict(list)
    for row in rows:
        groups[row["perfil"]].append(row)

    total = summarize(rows, args.limite)
    print("| Grupo | Participantes | Atenderam (concluíram, sem ajuda, ≤ limite) | % | IC 95% | Concluíram | Pediram ajuda | Mediana (s) | Maior tempo (s) |")
    print("|---|---:|---:|---:|---|---:|---:|---:|---:|")
    for name, group in [("**Todos**", rows), *sorted(groups.items())]:
        s = total if name == "**Todos**" else summarize(group, args.limite)
        print(
            f"| {name} | {s['n']} | {s['ok']} | {fmt(s['pct'], True)} | {fmt(s['low'], True)} a {fmt(s['high'], True)} "
            f"| {s['concluiram']} | {s['com_ajuda']} | {fmt(s['mediana'])} | {fmt(s['maximo'])} |"
        )

    print()
    if total["n"] < args.minimo:
        print(f"**Amostra insuficiente:** {total['n']} participantes, o mínimo definido é {args.minimo}. O percentual acima é apenas indicativo.")
        sys.exit(2)
    reached = total["pct"] >= args.meta
    certain = total["low"] >= args.meta
    print(f"**Meta de {args.meta * 100:.0f}% em até {args.limite:.0f} s: {'atendida' if reached else 'NÃO atendida'}** ({fmt(total['pct'], True)}).")
    if reached and not certain:
        print(f"Atenção: o limite inferior do intervalo de confiança ({fmt(total['low'], True)}) está abaixo da meta; com mais participantes o resultado pode mudar.")
    sys.exit(0 if reached else 1)


if __name__ == "__main__":
    main()
