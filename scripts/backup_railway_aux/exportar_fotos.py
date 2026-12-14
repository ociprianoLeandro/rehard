"""Envia à saída padrão um .tar com todos os objetos do bucket privado.

Roda dentro da imagem do backend, chamado por scripts/backup_railway.py. Só lê.
"""
import io
import os
import sys
import tarfile

import boto3
from botocore.config import Config

bucket = os.environ["PRIVATE_PHOTO_S3_BUCKET"]
s3 = boto3.client(
    "s3",
    endpoint_url=os.environ["PRIVATE_PHOTO_S3_ENDPOINT"],
    aws_access_key_id=os.environ["PRIVATE_PHOTO_S3_ACCESS_KEY"],
    aws_secret_access_key=os.environ["PRIVATE_PHOTO_S3_SECRET_KEY"],
    region_name=os.environ.get("PRIVATE_PHOTO_S3_REGION") or "auto",
    config=Config(
        signature_version="s3v4",
        s3={"addressing_style": os.environ.get("PRIVATE_PHOTO_S3_ADDRESSING_STYLE") or "virtual"},
    ),
)

with tarfile.open(fileobj=sys.stdout.buffer, mode="w|") as pacote:
    for pagina in s3.get_paginator("list_objects_v2").paginate(Bucket=bucket):
        for objeto in pagina.get("Contents", []):
            nome = objeto["Key"]
            if nome.startswith("/") or ".." in nome.split("/"):
                sys.exit("O bucket tem um objeto com nome inseguro.")
            conteudo = s3.get_object(Bucket=bucket, Key=nome)["Body"].read()
            if len(conteudo) != objeto["Size"]:
                sys.exit("Um objeto veio com tamanho diferente do listado.")
            membro = tarfile.TarInfo("fotos/" + nome)
            membro.size = len(conteudo)
            membro.mtime = int(objeto["LastModified"].timestamp())
            pacote.addfile(membro, io.BytesIO(conteudo))
