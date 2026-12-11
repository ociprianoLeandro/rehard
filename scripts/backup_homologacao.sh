#!/usr/bin/env bash
# Backup pontual de homologação: PostgreSQL e fotos persistentes, sem exportar .env.
# Execute na RAIZ do repositório, em host Linux com Docker Compose.
set -euo pipefail
umask 077

if [[ ! -f "compose.prod.yaml" || ! -f ".env" ]]; then
  echo "Execute na raiz do repositório com .env de homologação configurado." >&2
  exit 2
fi
if ! command -v docker >/dev/null 2>&1; then
  echo "Docker não está instalado." >&2
  exit 2
fi

destination="${1:-backups/rehard-$(date -u +%Y%m%dT%H%M%SZ)}"
if [[ -e "$destination" ]]; then
  echo "Destino já existe; não sobrescrever: $destination" >&2
  exit 2
fi
mkdir -p -- "$(dirname -- "$destination")"
mkdir -- "$destination"
touch "$destination/.incomplete"
compose=(docker compose -f compose.prod.yaml --env-file .env)

echo "Exportando PostgreSQL (formato custom, pg_restore)..."
"${compose[@]}" exec -T db sh -ec \
  'export PGPASSWORD="$POSTGRES_PASSWORD"; exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' \
  > "$destination/database.dump"

echo "Exportando media persistente privada..."
"${compose[@]}" exec -T api sh -ec \
  'exec tar -czf - -C /app private_media media' \
  > "$destination/media.tar.gz"

test -s "$destination/database.dump"
test -s "$destination/media.tar.gz"
gzip -t "$destination/media.tar.gz"
(
  cd "$destination"
  sha256sum database.dump media.tar.gz > SHA256SUMS
)
rm -- "$destination/.incomplete"
echo "Backup gerado em: $destination"
echo "Guarde fora do servidor, com acesso restrito e criptografia. Teste a restauração."
