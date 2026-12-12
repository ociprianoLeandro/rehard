# Deploy de homologação (RH-14)

**Este arquivo prepara uma opção de implantação, não prova que uma URL pública esteja no ar.** O \`compose.yaml\` continua específico para desenvolvimento.

## Pré-requisitos
- VPS ou máquina com Docker Compose e um proxy reverso HTTPS instalado (Caddy/Nginx/Traefik). Certificado TLS e domínio devem ser configurados fora do repositório.
- Diretório privado persistente para imagens, PostgreSQL persistente, cópias de segurança, monitoramento e configuração da conta Asaas Sandbox.
- Copiar \`.env.production.example\` para \`.env\`, substituir todos os valores de exemplo, adicionar parâmetros Asaas Sandbox como variáveis **somente do backend**, conferir \`DJANGO_ALLOWED_HOSTS\` e \`DJANGO_CSRF_TRUSTED_ORIGINS\`.
- O proxy externo deve encaminhar \`https://SEU_DOMINIO/\` para \`http://127.0.0.1:3000\`, repassando \`X-Forwarded-Proto: https\`. **Nunca aceitar esse cabeçalho diretamente de clientes não confiáveis.**

## Inicialização local em host de homologação

\`\`\`bash
cp .env.production.example .env
# EDITE o arquivo .env fora do Git e configure proxy HTTPS antes de expor ao público.
docker compose -f compose.prod.yaml --env-file .env up -d --build
docker compose -f compose.prod.yaml --env-file .env ps
docker compose -f compose.prod.yaml --env-file .env logs -f api web scheduler
\`\`\`

Em homologação, o backend usa Gunicorn e WhiteNoise para servir estáticos do Admin; o frontend compila Next e usa \`next start\`. \`scheduler\` executa \`expire_orders\` aproximadamente a cada minuto; **rodar apenas um scheduler por ambiente**. As imagens privadas e o banco ficam em volumes, que precisam de backup. Reiniciar os serviços e verificar que os dados persistem.

A definição do SSL e redirecionamento deve considerar o proxy. O reHard exige cookies Secure com DEBUG=0; \`DJANGO_FORCE_HTTPS=1\` pode ser ativado somente após validar cabeçalhos do proxy para evitar loops. \`DJANGO_HSTS_SECONDS\` deve começar em 0 na homologação e ser habilitado progressivamente depois da validação HTTPS. Configuração de domínios incorreta impede login/CSRF.


## Verificação preventiva de segredos

O `compose.prod.yaml` habilita `DJANGO_REQUIRE_SECURE_SETTINGS=1` na API e no agendador. Com esta opção o Django **não inicia** enquanto houver valores de exemplo ou configuração insegura: `DJANGO_DEBUG` deve ser `0`; `DJANGO_SECRET_KEY` precisa ter pelo menos 50 caracteres; `POSTGRES_PASSWORD`, pelo menos 16 caracteres; `DJANGO_ALLOWED_HOSTS` precisa incluir o domínio público real (não apenas `api`) e `DJANGO_CSRF_TRUSTED_ORIGINS` precisa usar HTTPS e domínio verdadeiro.

Os exemplos em `.env.production.example` são intencionalmente **inválidos** para iniciar os contêineres de homologação. Gere segredos próprios e substitua os domínios antes de executar. A verificação não equivale a auditoria de produção: mantenha o `.env` privado, controle privilégios, use TLS corretamente e faça backups.

## Testes necessários

1. \`docker compose -f compose.prod.yaml exec api python manage.py check --deploy\` e analisar warnings pertinentes.
2. \`docker compose -f compose.prod.yaml exec api python manage.py test\` no banco de teste (não de produção).
3. Conferir \`GET /api/health/\` a partir da mesma origem HTTPS do browser.
4. Login e logout, autenticação por sessão e CSRF, doação com fotos, triagem e crédito, preços e catálogo público.
5. Comprar com Pix Sandbox; webhook autenticado HTTPS; teste de evento duplicado e tardio sem dupla venda/pontos.
6. Expirar reserva de 30 min sem requisições de usuário; conferir scheduler e persistência após reiniciar serviços.
7. Atestar bloqueio de fotos privadas, ausência de dados pessoais no catálogo e resposta sem redirecionamento do webhook.

## Não concluído por este arquivo

A hospedagem/URL pública, domínio, certificado, credenciais, backups automatizados, armazenamento externo distribuído (volumes locais não servem para múltiplas máquinas), webhook real e evidências de RNF01–RNF04 **dependem de ambiente e teste de homologação real**. Não declarar RH-14 encerrada só por existir o Compose.

## Proxy HTTPS de referência e amostragem do catálogo

O arquivo `deploy/Caddyfile.example` é um exemplo de configuração Caddy **instalado no host** (não no container). Após configurar DNS, domínio e portas 80/443, o Caddy envia as requisições para o Next em `127.0.0.1:3000`. Revise os cabeçalhos de encaminhamento TLS e a segurança do host. Não copie o exemplo como domínio literal.

Para registrar uma primeira evidência do RNF01 (p95 até 2 s), execute **fora do container**, a partir de uma máquina que acesse a URL real:

~~~bash
python3 scripts/check_catalog_p95.py --url https://SEU_DOMINIO_PUBLICO/api/catalog/items/ --samples 60 --target 2
~~~

O script retorna 0 quando a amostra atende à meta, 1 se o p95 ultrapassar a meta e 2 se ocorrer erro de requisição/validação. **Essa amostragem sequencial não equivale a teste de carga**: guarde também informações de horário, cenário, latência de rede e resultados de testes concorrentes antes de concluir RNF01.


## Backup de banco e imagens

Para a homologação publicada no Railway, use [backup-railway.md](backup-railway.md). O script desta seção atende só o Compose local.

A persistência dos volumes Docker não equivale a backup. Para uma cópia **pontual** em host Linux com os contêineres de homologação ativos, execute na raiz:

~~~bash
bash scripts/backup_homologacao.sh
# ou escolha um diretório novo:
bash scripts/backup_homologacao.sh backups/meu-backup
~~~

O script recusa sobrescrever destinos, cria `database.dump` (PostgreSQL em formato `pg_restore`), `media.tar.gz` (fotos privadas e itens) e `SHA256SUMS`. O diretório `backups/` é ignorado pelo Git. Em caso de falha, o marcador `.incomplete` permanece; **não use cópias incompletas**.

**Restauração deve ser validada em um ambiente de testes isolado, nunca diretamente na produção**. Procedimento de referência, após inicializar uma instalação separada com serviços parados para escrita:

~~~bash
# Primeiro verifique os checksums na pasta do backup:
(cd backups/meu-backup && sha256sum -c SHA256SUMS)
# Use credenciais de um banco de testes limpo; exemplo da ferramenta:
pg_restore --list backups/meu-backup/database.dump
# Restaurar arquivos requer volume de testes montado no caminho /app:
# cat backups/meu-backup/media.tar.gz | docker compose -f compose.prod.yaml --env-file .env exec -T api tar -xzf - -C /app
~~~

Antes de executar `pg_restore`, crie uma base vazia **exclusiva de testes** e siga o manual PostgreSQL da versão usada; uma restauração em banco existente pode sobrescrever ou duplicar registros. Considere o dump e as fotos como **dados sensíveis**, com criptografia, controle de acesso, retenção curta, cópia externa protegida e teste periódico de restauração. Automatizar cadência/armazenamento externo depende da infraestrutura; este script não configura backup periódico.
