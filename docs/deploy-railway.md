# Homologação no Railway (RH-14)

Ambiente para o MVP acadêmico, exclusivamente com dados fictícios e Pix Asaas Sandbox. Acesse https://frontend-homologacao-23749a91.up.railway.app/ e confira o [relatório de homologação e pendências](QA-RAILWAY-REPORT.md).

## Arquitetura e configuração

| Serviço | Origem | Configuração |
| --- | --- | --- |
| backend | `/backend` | Dockerfile existente; start `python start_railway.py`; porta 8000; healthcheck `/api/ready/`; uma réplica |
| frontend | `/frontend` | `Dockerfile.railway`; porta 3000; healthcheck `/`; domínio público HTTPS |
| Postgres | Template oficial Railway | Volume persistente; conexão privada |
| Media | Bucket privado Railway | S3; sem URLs públicas de objetos |

Vincular o GitHub à conta Railway e autorizar o repositório privado. Usar a branch revisada e aprovada pela CI para ambos os serviços. O frontend encaminha API, Django Admin e arquivos estáticos na mesma origem. O backend e o banco não precisam de domínio público ou proxy TCP público.

### Variáveis do frontend
- PORT=3000
- API_INTERNAL_URL=http://backend.railway.internal:8000
- NEXT_TELEMETRY_DISABLED=1

### Variáveis do backend
- PORT=8000
- POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD: referências do serviço Postgres
- POSTGRES_HOST: referência do domínio privado do Postgres
- POSTGRES_PORT=5432
- DJANGO_SECRET_KEY: segredo aleatório próprio, mínimo 50 caracteres
- DJANGO_DEBUG=0
- DJANGO_REQUIRE_SECURE_SETTINGS=1
- DJANGO_ALLOWED_HOSTS: domínio público do frontend, backend.railway.internal e healthcheck.railway.app
- DJANGO_CSRF_TRUSTED_ORIGINS: origem HTTPS do frontend
- DJANGO_TRUST_PROXY_TLS=1 (backend privado; validar HTTPS e cabeçalhos)
- DJANGO_MANIFEST_STATIC=1
- PRIVATE_PHOTO_STORAGE=s3
- PRIVATE_PHOTO_S3_BUCKET, PRIVATE_PHOTO_S3_ENDPOINT, PRIVATE_PHOTO_S3_ACCESS_KEY, PRIVATE_PHOTO_S3_SECRET_KEY, PRIVATE_PHOTO_S3_REGION: referências do bucket Media (BUCKET, ENDPOINT, ACCESS_KEY_ID, SECRET_ACCESS_KEY, REGION)
- PRIVATE_PHOTO_S3_ADDRESSING_STYLE=virtual (confirmar no bucket)
- ASAAS_SANDBOX_API_KEY, ASAAS_SANDBOX_CUSTOMER_ID, ASAAS_WEBHOOK_TOKEN: configurar exclusivamente no backend

O armazenamento local permanece padrão para desenvolvimento. Em um ambiente S3 novo, não há fallback para fotos locais. Antes de migrar um ambiente existente, copiar e conferir os objetos preservando seus nomes. Não armazenar segredos no Git.

## Verificação antes de publicar

1. Confirmar CI aprovada, revisão de código, três serviços, um volume (Postgres) e um bucket privado.
2. Confirmar consumo e limites da conta. O Trial usa créditos únicos; o Free tem créditos mensais limitados. Não contratar plano pago sem autorização.
3. Aplicar as mudanças pendentes. Conferir migrations, logs, healthcheck e build.
4. Conferir HTTPS, home, /api/health/, /api/ready/, /admin/ e CSS do Admin; testar login, CSRF e cookies Secure.
5. Criar contas fictícias com senhas próprias; nunca rodar seed_dev no ambiente público.
6. Testar upload de fotos, acesso autorizado, rejeição de acesso direto, reinício e persistência.
7. Configurar webhook Asaas em https://DOMINIO/api/orders/webhooks/asaas/ para PAYMENT_RECEIVED; confirmar cobrança no Sandbox e repetir os cenários de expiração e duplicidade.
8. Medir latência com scripts/check_catalog_p95.py, testar usabilidade, backups e restauração isolada. Para o bucket, exportar cópia protegida dos objetos; o backup do Compose local não copia objetos S3. Usar [scripts/backup_railway.py](backup-railway.md).
9. Registrar evidências nas issues #15, #16 e #17. Só fechar e liberar main após homologação.

## Limitações

O processo start_railway.py executa o agendador de expiração a cada minuto junto ao Gunicorn, reduzindo a contagem de serviços. Não garante execução durante suspensão do serviço ou quando acabarem os créditos. Testar o consumo e planejar a apresentação dentro dos limites. Não usar para pagamentos comerciais. Fotos e dados de demonstração devem ser fictícios. O banco gerenciado pode usar versão diferente da local; validar todas as migrations. A aprovação da CI não comprova o acesso real ao bucket ou ao Asaas.

Referências: https://docs.railway.com/pricing/free-plan ; https://docs.railway.com/storage-buckets ; https://docs.railway.com/services .
