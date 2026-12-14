#!/usr/bin/env python3
"""Backup protegido do Railway e teste de restauração isolada (RH-16).

    python scripts/backup_railway.py exportar --destino PASTA
    python scripts/backup_railway.py restaurar PASTA/rehard-railway-DATA.tar.gpg

Passo a passo, pré-requisitos e limites em docs/backup-railway.md.

A exportação só lê: o pg_dump roda dentro do serviço Postgres, sem proxy
público, e as fotos vêm do bucket com as credenciais que o Railway CLI injeta.
A restauração usa contêineres descartáveis e nunca acessa a homologação.
"""
import argparse
import base64
import hashlib
import json
import os
import secrets
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
AUXILIARES = RAIZ / "scripts" / "backup_railway_aux"
IMAGEM = "rehard-backup-backend"
VARIAVEIS_BUCKET = [
    "PRIVATE_PHOTO_S3_BUCKET", "PRIVATE_PHOTO_S3_ENDPOINT", "PRIVATE_PHOTO_S3_ACCESS_KEY",
    "PRIVATE_PHOTO_S3_SECRET_KEY", "PRIVATE_PHOTO_S3_REGION", "PRIVATE_PHOTO_S3_ADDRESSING_STYLE",
]

# Retrato do banco em uma linha JSON. Roda igual na origem e na cópia restaurada:
# se os dois retratos forem iguais, cada tabela tem as mesmas linhas e o mesmo conteúdo.
# As sessões de login ficam fora do backup.
RETRATO_SQL = r"""
SELECT 'REHARD_RETRATO ' || json_build_object(
  'tabelas', (
    SELECT json_object_agg(nome, json_build_object(
             'linhas', (xpath('/row/n/text()', x))[1]::text::bigint,
             'md5', (xpath('/row/h/text()', x))[1]::text) ORDER BY nome)
    FROM (
      SELECT c.relname AS nome, query_to_xml(format(
        'SELECT count(*) AS n, md5(coalesce(string_agg(t::text, chr(10) ORDER BY t::text COLLATE "C"), '''')) AS h FROM public.%I t',
        c.relname), false, true, '') AS x
      FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relname <> 'django_session'
    ) t),
  'chaves_estrangeiras', (SELECT count(*) FROM pg_constraint
    WHERE contype = 'f' AND convalidated AND connamespace = 'public'::regnamespace),
  'gatilhos', (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal),
  'fotos', (SELECT coalesce(json_agg(image ORDER BY image COLLATE "C"), '[]') FROM (
    SELECT image FROM public.donations_donationphoto
    UNION ALL SELECT image FROM public.laboratory_itemphoto) f)
)::text;
"""

# O retrato e o pg_dump usam o mesmo snapshot, então correspondem exatamente.
# O dump vai em base64 porque a documentação do Railway não garante saída binária.
EXPORTAR_BANCO = r"""
set -euo pipefail
export PGHOST=127.0.0.1 PGPORT=5432 PGUSER="$POSTGRES_USER" PGDATABASE="$POSTGRES_DB"
export PGPASSWORD="${POSTGRES_PASSWORD:-}" PGOPTIONS='-c timezone=UTC'
psql -X -qAt -v ON_ERROR_STOP=1 <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT 'REHARD_VERSAO ' || current_setting('server_version_num');
SELECT pg_export_snapshot() AS snapshot \gset
\setenv REHARD_SNAPSHOT :snapshot
""" + RETRATO_SQL + r"""
\! bash -o pipefail -c 'echo REHARD_DUMP_INICIO && pg_dump --format=custom --no-owner --no-privileges --exclude-table-data=public.django_session --snapshot="$REHARD_SNAPSHOT" | base64 && echo REHARD_DUMP_FIM'
COMMIT;
SQL
"""


class Falha(Exception):
    pass


def executar(comando, descricao, **opcoes):
    """Roda um comando e devolve a saída; o stderr dele continua no terminal."""
    resultado = subprocess.run(comando, stdout=subprocess.PIPE, **opcoes)
    if resultado.returncode:
        raise Falha(f"{descricao} falhou (código {resultado.returncode}).")
    return resultado.stdout


def programa(nome):
    caminho = shutil.which(nome)
    if not caminho and nome == "gpg" and os.name == "nt" and shutil.which("git"):
        # O Git para Windows traz o gpg, mas só o coloca no PATH do Git Bash.
        candidato = Path(shutil.which("git")).resolve().parents[1] / "usr" / "bin" / "gpg.exe"
        caminho = str(candidato) if candidato.exists() else None
    if not caminho:
        raise Falha(f"Programa não encontrado: {nome}.")
    return caminho


def sha256(caminho):
    with open(caminho, "rb") as arquivo:
        return hashlib.file_digest(arquivo, "sha256").hexdigest()


def opcoes_senha(args):
    if not args.arquivo_senha:
        return []
    senha = args.arquivo_senha.read_text(encoding="utf-8").strip()
    if len(senha) < 16:
        raise Falha("A senha do backup precisa de pelo menos 16 caracteres.")
    return ["--batch", "--pinentry-mode", "loopback", "--passphrase-file", args.arquivo_senha.resolve().as_posix()]


def construir_imagem():
    print("Preparando a imagem do backend...")
    executar([programa("docker"), "build", "--quiet", "--tag", IMAGEM, str(RAIZ / "backend")], "docker build")


def exportar_banco(args, pasta):
    if args.ensaio_banco:
        comando = [programa("docker"), "exec", "--interactive", args.ensaio_banco, "bash", "-s"]
    else:
        comando = [programa("railway"), "ssh", "--service", args.servico_banco, *opcoes_railway(args), "--", "bash", "-s"]
    saida = executar(comando, "Exportação do banco", input=EXPORTAR_BANCO.encode())

    versao = retrato = None
    dentro = completo = False
    with open(pasta / "database.dump", "wb") as dump:
        for linha in saida.splitlines():
            linha = linha.strip()
            if linha == b"REHARD_DUMP_INICIO":
                dentro = True
            elif linha == b"REHARD_DUMP_FIM":
                dentro, completo = False, True
            elif dentro:
                dump.write(base64.b64decode(linha, validate=True))
            elif linha.startswith(b"REHARD_VERSAO "):
                versao = int(linha.split()[1]) // 10000
            elif linha.startswith(b"REHARD_RETRATO "):
                retrato = json.loads(linha.split(b" ", 1)[1])
    if not (versao and retrato and completo):
        raise Falha("A exportação do banco veio incompleta.")
    return versao, retrato


def opcoes_railway(args):
    return ["--environment", args.ambiente] if args.ambiente else []


def exportar_fotos(args, pasta):
    # Sem o caminho completo: ele tem espaços no Windows e passa pelo Railway CLI.
    comando = ["docker", "run", "--rm", "--interactive"]
    for nome in VARIAVEIS_BUCKET:
        comando += ["--env", nome]  # só o nome: o valor vem do ambiente e não aparece no comando
    if args.ensaio_rede:
        comando += ["--network", args.ensaio_rede]
    comando += [IMAGEM, "python", "-"]
    if not args.ensaio_banco:
        comando = [programa("railway"), "run", "--service", args.servico_backend, *opcoes_railway(args), "--", *comando]
    with open(pasta / "fotos.tar", "wb") as destino:
        codigo = subprocess.run(
            comando, input=(AUXILIARES / "exportar_fotos.py").read_bytes(), stdout=destino,
        ).returncode
    if codigo:
        raise Falha(f"Exportação das fotos falhou (código {codigo}).")

    objetos = {}
    with tarfile.open(pasta / "fotos.tar") as pacote:
        for membro in pacote:
            conteudo = pacote.extractfile(membro).read()
            objetos[membro.name.removeprefix("fotos/")] = {
                "bytes": len(conteudo), "sha256": hashlib.sha256(conteudo).hexdigest(),
            }
    return objetos


def exportar(args):
    senha = opcoes_senha(args)
    gpg = programa("gpg")
    if not args.ensaio_banco:
        programa("railway")
    args.destino.mkdir(parents=True, exist_ok=True)
    data = datetime.now(timezone.utc)
    final = args.destino / f"rehard-railway-{data:%Y%m%dT%H%M%SZ}.tar.gpg"
    parcial = final.with_suffix(".parcial")
    if final.exists() or parcial.exists():
        raise Falha(f"O destino já existe: {final}")
    construir_imagem()

    with tempfile.TemporaryDirectory(prefix="rehard-backup-") as temporaria:
        pasta = Path(temporaria)
        print("Exportando o PostgreSQL...")
        versao, retrato = exportar_banco(args, pasta)
        # As fotos vêm depois do banco: tudo que o dump referencia já está no bucket.
        print("Exportando as fotos do bucket privado...")
        objetos = exportar_fotos(args, pasta)
        ausentes = set(retrato["fotos"]) - set(objetos)
        if ausentes:
            raise Falha(f"{len(ausentes)} foto(s) registradas no banco não estão no bucket.")

        commit = subprocess.run(
            ["git", "rev-parse", "HEAD"], cwd=RAIZ, capture_output=True, text=True
        ).stdout.strip()
        (pasta / "origem.json").write_text(json.dumps({
            "exportado_em": data.isoformat(timespec="seconds"), "commit_local": commit,
            "postgres": versao, "retrato": retrato, "objetos": objetos,
        }, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")
        nomes = ["database.dump", "fotos.tar", "origem.json"]
        (pasta / "SHA256SUMS").write_text(
            "".join(f"{sha256(pasta / nome)}  {nome}\n" for nome in nomes), encoding="utf-8", newline="\n"
        )

        print("Criptografando a cópia (AES-256)...")
        try:
            with open(parcial, "xb") as destino:
                cifra = subprocess.Popen(
                    [gpg, "--quiet", "--no-symkey-cache", *senha, "--symmetric", "--cipher-algo", "AES256"],
                    stdin=subprocess.PIPE, stdout=destino,
                )
                try:
                    with tarfile.open(fileobj=cifra.stdin, mode="w|") as pacote:
                        for nome in [*nomes, "SHA256SUMS"]:
                            pacote.add(pasta / nome, arcname=nome)
                    cifra.stdin.close()
                except OSError:
                    pass  # o gpg encerrou antes; o código de saída abaixo explica
                if cifra.wait():
                    raise Falha("A criptografia falhou; nenhuma cópia foi gravada.")
            parcial.rename(final)
        finally:
            parcial.unlink(missing_ok=True)

    Path(f"{final}.sha256").write_text(f"{sha256(final)}  {final.name}\n", encoding="utf-8", newline="\n")
    linhas = sum(tabela["linhas"] for tabela in retrato["tabelas"].values())
    print(f"\nCópia criptografada: {final}")
    print(f"PostgreSQL {versao}: {len(retrato['tabelas'])} tabelas, {linhas} linhas")
    print(f"Bucket: {len(objetos)} objetos, {sum(o['bytes'] for o in objetos.values())} bytes")
    print("Agora teste a restauração com o comando 'restaurar'.")


def abrir_copia(args, pasta):
    conferencia = Path(f"{args.arquivo}.sha256")
    if not conferencia.exists():
        raise Falha(f"Falta o arquivo de conferência: {conferencia.name}")
    if conferencia.read_text(encoding="utf-8").split()[0] != sha256(args.arquivo):
        raise Falha("O SHA-256 da cópia criptografada não confere.")
    with open(args.arquivo, "rb") as origem, open(pasta / "copia.tar", "wb") as destino:
        codigo = subprocess.run(
            [programa("gpg"), "--quiet", "--no-symkey-cache", *opcoes_senha(args), "--decrypt"],
            stdin=origem, stdout=destino,
        ).returncode
    if codigo:
        raise Falha("Não foi possível descriptografar a cópia (senha errada ou arquivo alterado).")
    with tarfile.open(pasta / "copia.tar") as pacote:
        pacote.extractall(pasta, filter="data")
    (pasta / "copia.tar").unlink()
    for linha in (pasta / "SHA256SUMS").read_text(encoding="utf-8").splitlines():
        esperado, nome = linha.split("  ", 1)
        if sha256(pasta / nome) != esperado:
            raise Falha(f"O SHA-256 de {nome} não confere.")
    return json.loads((pasta / "origem.json").read_text(encoding="utf-8"))


def restaurar(args):
    docker = programa("docker")
    nome = f"rehard-restauracao-{secrets.token_hex(4)}"
    ambiente = os.environ | {"POSTGRES_PASSWORD": secrets.token_urlsafe(24), "DJANGO_SECRET_KEY": secrets.token_urlsafe(48)}

    with tempfile.TemporaryDirectory(prefix="rehard-restauracao-") as temporaria:
        pasta = Path(temporaria)
        print("Conferindo e descriptografando a cópia...")
        origem = abrir_copia(args, pasta)
        construir_imagem()
        try:
            # Rede interna: os contêineres não alcançam a internet nem a homologação.
            executar([docker, "network", "create", "--internal", nome], "Criação da rede isolada")
            executar([docker, "run", "--detach", "--name", f"{nome}-db", "--network", nome,
                      "--env", "POSTGRES_PASSWORD", "--env", "POSTGRES_USER=rehard", "--env", "POSTGRES_DB=rehard",
                      f"postgres:{origem['postgres']}-alpine"], "PostgreSQL descartável", env=ambiente)
            for _ in range(60):
                pronto = subprocess.run([docker, "exec", f"{nome}-db", "pg_isready", "-q", "-h", "127.0.0.1",
                                         "-U", "rehard", "-d", "rehard"]).returncode == 0
                if pronto:
                    break
                time.sleep(1)
            else:
                raise Falha("O PostgreSQL descartável não ficou pronto.")

            print("Restaurando o banco em PostgreSQL descartável...")
            inicio = time.monotonic()
            with open(pasta / "database.dump", "rb") as dump:
                executar([docker, "exec", "--interactive", f"{nome}-db", "pg_restore", "--exit-on-error",
                          "--single-transaction", "--no-owner", "--no-privileges", "-U", "rehard", "-d", "rehard"],
                         "pg_restore", stdin=dump)
            duracao = time.monotonic() - inicio
            saida = executar([docker, "exec", "--interactive", "--env", "PGOPTIONS=-c timezone=UTC", f"{nome}-db",
                              "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-U", "rehard", "-d", "rehard"],
                             "Leitura do banco restaurado", input=RETRATO_SQL.encode())
            retrato = json.loads(saida.split(b"REHARD_RETRATO ", 1)[1])

            print("Conferindo carteira e fotos com o código do reHard...")
            executar([docker, "create", "--interactive", "--name", f"{nome}-app", "--network", nome,
                      "--env", "POSTGRES_PASSWORD", "--env", "DJANGO_SECRET_KEY",
                      "--env", "POSTGRES_USER=rehard", "--env", "POSTGRES_DB=rehard",
                      "--env", f"POSTGRES_HOST={nome}-db", "--env", "POSTGRES_PORT=5432",
                      "--env", "PRIVATE_PHOTO_STORAGE=filesystem", "--env", "DONATION_PHOTO_ROOT=/fotos",
                      IMAGEM, "python", "-"], "Contêiner de verificação", env=ambiente)
            with open(pasta / "fotos.tar", "rb") as fotos:
                executar([docker, "cp", "-", f"{nome}-app:/"], "Cópia das fotos", stdin=fotos)
            executar([docker, "cp", str(pasta / "origem.json"), f"{nome}-app:/origem.json"], "Cópia do manifesto")
            verificacao = json.loads(executar(
                [docker, "start", "--attach", "--interactive", f"{nome}-app"], "Verificação da restauração",
                input=(AUXILIARES / "verificar_restauracao.py").read_bytes(),
            ))
        finally:
            for container in (f"{nome}-app", f"{nome}-db"):
                subprocess.run([docker, "rm", "--force", "--volumes", container], capture_output=True)
            subprocess.run([docker, "network", "rm", nome], capture_output=True)

    esperado = origem["retrato"]
    diferentes = [tabela for tabela in sorted(esperado["tabelas"].keys() | retrato["tabelas"].keys())
                  if esperado["tabelas"].get(tabela) != retrato["tabelas"].get(tabela)]
    linhas = sum(tabela["linhas"] for tabela in esperado["tabelas"].values())
    verificacoes = [
        (f"{len(esperado['tabelas'])} tabelas e {linhas} linhas com conteúdo igual ao da origem", not diferentes),
        (f"{esperado['chaves_estrangeiras']} chaves estrangeiras validadas",
         esperado["chaves_estrangeiras"] == retrato["chaves_estrangeiras"]),
        (f"{esperado['gatilhos']} gatilho(s) do banco preservado(s)", esperado["gatilhos"] == retrato["gatilhos"]),
        (f"{verificacao['carteiras']} carteiras conferidas com {verificacao['movimentacoes']} movimentações e "
         f"{verificacao['fotos_lidas']} fotos lidas com o mesmo nome e hash", not verificacao["falhas"]),
    ]
    print(f"\nCópia de {origem['exportado_em']}, PostgreSQL {origem['postgres']}, restaurada em {duracao:.1f} s")
    for texto, aprovado in verificacoes:
        print(f"[{'OK' if aprovado else 'FALHA'}] {texto}")
    print(f"Objetos no bucket: {len(origem['objetos'])}, sem registro no banco: {verificacao['objetos_sem_registro']}")
    if verificacao["migrations_aplicadas"]:
        print(f"Migrations aplicadas para o código atual: {verificacao['migrations_aplicadas']}")
    for problema in [f"tabela {tabela} difere da origem" for tabela in diferentes] + verificacao["falhas"]:
        print(f"  - {problema}")
    if not all(aprovado for _, aprovado in verificacoes):
        raise Falha("A restauração não corresponde à origem.")
    print("Restauração aprovada. O ambiente descartável foi removido.")


def main():
    parser = argparse.ArgumentParser(description="Backup protegido do Railway e teste de restauração isolada.")
    comandos = parser.add_subparsers(dest="comando", required=True)

    exportacao = comandos.add_parser("exportar", help="gera a cópia criptografada (só lê a homologação)")
    exportacao.add_argument("--destino", type=Path, required=True, help="pasta da cópia criptografada")
    exportacao.add_argument("--servico-banco", default="Postgres")
    exportacao.add_argument("--servico-backend", default="backend")
    exportacao.add_argument("--ambiente", help="ambiente do Railway (padrão: o vinculado)")
    exportacao.add_argument("--ensaio-banco", metavar="CONTÊINER",
                            help="ensaio local: usa este contêiner Postgres e o bucket das variáveis do ambiente")
    exportacao.add_argument("--ensaio-rede", metavar="REDE", help="ensaio local: rede Docker do bucket")
    exportacao.set_defaults(funcao=exportar)

    restauracao = comandos.add_parser("restaurar", help="restaura e confere a cópia em ambiente descartável")
    restauracao.add_argument("arquivo", type=Path)
    restauracao.set_defaults(funcao=restaurar)

    for comando in (exportacao, restauracao):
        comando.add_argument("--arquivo-senha", type=Path,
                             help="arquivo com a senha da cópia; sem ele, o gpg pergunta")
    args = parser.parse_args()
    try:
        args.funcao(args)
    except (Falha, OSError, ValueError) as erro:
        print(f"Erro: {erro}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", line_buffering=True)
    sys.stderr.reconfigure(encoding="utf-8")
    raise SystemExit(main())
