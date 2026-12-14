<div align="center">

# reHard

**Hardware com segunda vida.**

Plataforma de economia circular para doação, triagem técnica, reaproveitamento e redistribuição de equipamentos eletrônicos.

[![Next.js](https://img.shields.io/badge/Next.js-16-0b1410?logo=nextdotjs)](https://nextjs.org/)
[![Django](https://img.shields.io/badge/Django-REST%20Framework-092e20?logo=django)](https://www.django-rest-framework.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-336791?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)
[![CI](https://github.com/ociprianoLeandro/rehard/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/ociprianoLeandro/rehard/actions/workflows/ci.yml)

**[Acessar demonstração](https://rehard-lab.up.railway.app/)** · [Arquitetura](#arquitetura) · [Executar localmente](#execução-local) · [Qualidade e homologação](#qualidade-e-homologação)

</div>

> **Ambiente de homologação acadêmica.** A aplicação está implantada via HTTPS, com PostgreSQL persistente, armazenamento privado de imagens e integração Pix Asaas Sandbox. O fluxo financeiro foi validado no Sandbox antes da migração para o domínio atual; o webhook foi atualizado no painel pelo responsável, e uma nova entrega do provedor nesse domínio ainda precisa ser comprovada. Utilize dados fictícios. Não envie dinheiro real nem doe equipamentos reais pelo ambiente de demonstração.

## Visão do produto

O descarte de equipamentos eletrônicos que ainda podem ser recuperados representa desperdício de recursos. O reHard conecta doadores, técnicos de laboratório, administradores e compradores em um processo rastreável de reaproveitamento de hardware. Cada equipamento passa por avaliação técnica, com destino determinado conforme sua condição. Os componentes recuperáveis podem retornar ao catálogo, enquanto os demais seguem o fluxo de reparo ou reciclagem.

O projeto foi desenvolvido em contexto acadêmico na Universidade Federal da Paraíba (UFPB), com foco em engenharia de software, rastreabilidade e economia circular.

## Funcionalidades

| Área | Recursos |
| --- | --- |
| Conta | Cadastro com consentimento de privacidade, autenticação por sessão e controle de acesso por perfil |
| Doações | Cadastro de equipamentos com fotografias, acompanhamento de status, histórico e cancelamento elegível |
| Laboratório | Recebimento, triagem A–D, laudos, classificação de componentes, reparo, apagamento de dados e reciclagem |
| Carteira | Crédito de pontos pela triagem concluída, saldo, extrato e desconto em compras |
| Catálogo | Busca, filtros, galeria de fotos, detalhes e descrição pública revisada |
| Pedidos | Reserva temporária de 30 minutos, checkout, desconto em pontos, cancelamento e expiração |
| Pagamentos | Pix Asaas Sandbox, QR Code, código copia e cola, webhook autenticado e confirmação transacional |
| Administração | Gestão de registros, política de pontos, preços e publicação de itens no Django Admin |

### Demonstração visual

Capturas reais do ambiente isolado de testes, com dados fictícios, registradas durante a revisão visual do projeto.

| Catálogo | Laboratório |
| --- | --- |
| ![Catálogo reHard](docs/ui-ux/depois/catalogo-1440.png) | ![Laboratório reHard](docs/ui-ux/depois/laboratorio-1440.png) |

[Mais capturas e detalhes da interface](docs/UI-UX-IMPROVEMENTS.md)

## Jornada de reaproveitamento

```mermaid
flowchart LR
    A[Cadastro da doação] --> B[Recebimento]
    B --> C[Triagem e laudo]
    C --> D[Crédito de pontos]
    C --> E{Condição do item}
    E -->|Recuperável| F[Reparo ou estoque]
    E -->|Irrecuperável| G[Reciclagem]
    F --> H[Publicação administrativa]
    H --> I[Reserva e checkout]
    I --> J[Pix Sandbox]
    J --> K[Webhook e confirmação]
    I -->|Expiração ou cancelamento| H
```

As regras de transição, valores e permissões são aplicadas pelo backend. Pontos de compra só são debitados após confirmação válida, e a mesma unidade de estoque não pode ser vendida duas vezes. Pagamentos tardios são registrados para conciliação, sem efetivar indevidamente a venda.

## Arquitetura

```mermaid
flowchart TB
    U[Usuário / navegador] -->|HTTPS| N[Next.js]
    N -->|Proxy API e Admin| D[Django REST Framework + Gunicorn]
    D -->|Rede privada| P[(PostgreSQL)]
    D -->|S3 privado| S[(Bucket de imagens)]
    D -->|API HTTPS| A[Asaas Sandbox]
    A -->|Webhook HTTPS| N
    T[Agendador de expiração] --> D
```

A comunicação pública ocorre pela mesma origem. O backend e o banco não necessitam de exposição pública direta. O ambiente Railway utiliza três serviços e um bucket de objetos privado; em desenvolvimento, a infraestrutura é reproduzida com Docker Compose.

| Camada | Tecnologias |
| --- | --- |
| Frontend | Next.js 16, React, TypeScript, Tailwind CSS |
| Backend | Python 3.12, Django, Django REST Framework, Gunicorn |
| Dados | PostgreSQL 17 no Compose, PostgreSQL 18 no ambiente Railway |
| Armazenamento | Sistema de arquivos local em desenvolvimento e S3 compatível em homologação |
| Integrações | Asaas Sandbox, webhooks HTTPS |
| Infraestrutura | Docker Compose, Railway, GitHub Actions |
| Qualidade | Django TestCase, Playwright/Chromium, ESLint, TypeScript |

### Organização do repositório

```text
rehard/
├── backend/             # API, domínio, administração e migrations
│   ├── accounts/
│   ├── catalog/
│   ├── donations/
│   ├── laboratory/
│   ├── orders/
│   ├── wallet/
│   ├── core/
│   └── config/
├── frontend/            # Interface Next.js e testes Playwright
├── docs/                # Arquitetura, requisitos, operação e evidências
├── scripts/             # Utilitários de operação e desempenho
├── .github/workflows/   # Integração contínua
├── compose.yaml         # Desenvolvimento
└── compose.prod.yaml    # Homologação autogerenciada
```

## Execução local

**Pré-requisitos:** Git, Docker Engine e Docker Compose. As portas 3000 e 8000 devem estar livres.

```bash
git clone https://github.com/ociprianoLeandro/rehard.git
cd rehard
git switch develop
cp .env.example .env
docker compose up -d --build
docker compose exec api python manage.py migrate --noinput
docker compose exec api python manage.py check
```

Revise as variáveis locais em `.env` antes de iniciar. O repositório é privado; clone exige autorização. No PowerShell, use `Copy-Item .env.example .env` no lugar de `cp`, se necessário.

| Serviço | Endereço local |
| --- | --- |
| Aplicação | http://localhost:3000/ |
| Catálogo | http://localhost:3000/catalogo/ |
| Painel | http://localhost:3000/painel/ |
| Administração | http://localhost:8000/admin/ |
| API health | http://localhost:8000/api/health/ |

Para preparar dados fictícios exclusivamente no ambiente de desenvolvimento com `DJANGO_DEBUG=1`:

```bash
docker compose exec api python manage.py seed_dev
```

O comando informa as contas de teste no terminal. Não utilize essas credenciais em implantação pública. Para criar um administrador próprio:

```bash
docker compose exec api python manage.py createsuperuser
```

### Variáveis de ambiente

Use `.env.example` para desenvolvimento e `.env.production.example` como referência para homologação autogerenciada. Segredos são definidos no ambiente do backend, nunca no Git ou no JavaScript público.

| Grupo | Variáveis |
| --- | --- |
| Aplicação | `DJANGO_SECRET_KEY`, `DJANGO_DEBUG`, `DJANGO_ALLOWED_HOSTS`, `DJANGO_CSRF_TRUSTED_ORIGINS` |
| Banco | `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_HOST`, `POSTGRES_PORT` |
| Imagens | `PRIVATE_PHOTO_STORAGE` e variáveis `PRIVATE_PHOTO_S3_*` |
| Pix | `ASAAS_SANDBOX_API_KEY`, `ASAAS_SANDBOX_CUSTOMER_ID`, `ASAAS_WEBHOOK_TOKEN` |
| Proxy | `API_INTERNAL_URL` |

[Configuração completa do Railway](docs/deploy-railway.md) · [Configuração do Pix](docs/pix-sandbox.md)

## Qualidade e homologação

A CI verifica configuração Docker Compose, integridade de migrations, testes de backend, auditoria de dependências de produção, lint, TypeScript, build e testes de navegador em ambiente isolado.

| Evidência | Resultado registrado |
| --- | --- |
| Testes Django — QA de 11/12/2026 | 305 aprovados de 305 |
| Playwright Chromium — QA de 11/12/2026 | 23 aprovados de 23 |
| Layout | Larguras de 360, 390, 768, 1024 e 1440 px |
| Fluxo doação → triagem → catálogo → reserva | Validado no Railway |
| Pix Sandbox | Confirmação por webhook, débito único, duplicidade e pagamento tardio verificados no domínio anterior |
| Persistência | Banco e imagens S3 preservados após redeploy |
| Backup e recuperação — 12/12/2026 | Exportação protegida e restauração isolada relatadas no PR #67: 25 tabelas, 222 linhas, 38 FKs, 6 fotos conferidas |
| Catálogo | p95 de 227 ms com 1 item, 40 requisições e concorrência 4, a partir do Railway |

Os números representam execuções registradas, não uma certificação de desempenho, segurança ou disponibilidade. A restauração isolada do backup foi registrada pelo responsável no [PR #67](https://github.com/ociprianoLeandro/rehard/pull/67). Testes com usuários externos, correção final da recuperação de cobrança e reconfirmação do webhook no domínio atual ainda são necessários antes da release final.

### Reproduzir testes

```bash
docker compose exec api python manage.py makemigrations --check --dry-run
docker compose exec api python manage.py test
docker compose exec web npx eslint .
docker compose exec web npm run build
```

Para E2E, use Node.js 24 e Docker. Encerre o Compose de desenvolvimento antes de iniciar o ambiente isolado de QA, pois ambos utilizam as portas locais 3000 e 8000.

```bash
cd frontend
npm ci
npx playwright install chromium
npm run qa:up
npm run test:e2e -- --trace on
npm run qa:down
```

[Relatório E2E](docs/QA-E2E-REPORT.md) · [Relatório Railway](docs/QA-RAILWAY-REPORT.md) · [Execuções da CI](https://github.com/ociprianoLeandro/rehard/actions)

## Segurança e limites operacionais

- Autorização por perfil e proprietário validada no backend; autenticação por sessão e proteção CSRF.
- Cookies de sessão seguros em homologação e segredos mantidos fora do código.
- Fotografias de doações privadas; imagens públicas de itens somente pelo fluxo autorizado de catálogo.
- Registro de movimentações de pontos protegido por restrições transacionais e trigger de imutabilidade.
- Confirmação Pix condicionada ao token do webhook, referência, valor, cliente e status do pagamento.
- O QR do provedor pode permanecer pagável após a reserva local de 30 minutos. Pagamentos tardios requerem conciliação/estorno manual.
- A hospedagem está sujeita aos créditos e limites do Railway. Não há garantia de SLA.
- O ambiente não está aprovado para operação comercial, pagamentos reais ou tratamento de dados pessoais reais.

## Documentação

| Tema | Documento |
| --- | --- |
| Dados e domínio | [Modelo de dados](docs/modelo-dados.md) |
| Autenticação | [Contas e acesso](docs/autenticacao.md) |
| Doações | [Cadastro e fluxo de doação](docs/rh-04-doacoes.md) |
| Laboratório | [Triagem técnica](docs/laboratorio-triagem.md) |
| Carteira | [Pontos e extrato](docs/carteira-pontos.md) |
| Catálogo | [Catálogo público](docs/catalogo.md) · [Preços e publicação](docs/precos-publicacao.md) |
| Pedidos e Pix | [Reservas](docs/pedidos-reserva.md) · [Integração Asaas](docs/pix-sandbox.md) |
| Implantação | [Railway](docs/deploy-railway.md) · [Docker de homologação](docs/deploy-homologacao.md) · [Backup e restauração](docs/backup-railway.md) |
| Testes | [E2E](docs/QA-E2E-REPORT.md) · [Homologação online](docs/QA-RAILWAY-REPORT.md) |
| Interface | [Revisão UI/UX](docs/UI-UX-IMPROVEMENTS.md) |
| Entrega | [Checklist de aceite e release](docs/RELEASE-CHECKLIST.md) |

## Roadmap da entrega

| Frente | Status |
| --- | --- |
| MVP e deploy HTTPS | Implementado; evidências disponíveis |
| Pix Sandbox | Homologado antes da migração; [correção de tentativa ambígua](https://github.com/ociprianoLeandro/rehard/pull/68) e [revalidação no novo domínio](https://github.com/ociprianoLeandro/rehard/issues/62) pendentes |
| Dados fictícios | [Comando de demonstração reproduzível](docs/demo-catalog.md); executar apenas em ambiente autorizado |
| Recuperação de dados | [Backup e restauração isolada concluídos conforme evidência do PR #67](docs/backup-railway.md) |
| Experiência de demonstração | [Catálogo fictício e aceite com usuários](https://github.com/ociprianoLeandro/rehard/issues/64) |
| Acabamento | [PR #70 integrado](https://github.com/ociprianoLeandro/rehard/pull/70): 328 testes Django e 25 cenários Chromium aprovados; auditorias sem alertas |
| Release | v1.0.0 após os critérios de aceite e revisão |

## Desenvolvimento colaborativo

A branch `develop` concentra a integração das funcionalidades. Alterações são organizadas por issues, branches de trabalho, pull requests e CI. A branch `main` é reservada à entrega homologada; a versão final depende dos critérios de aceite e da revisão cruzada.

[Issues](https://github.com/ociprianoLeandro/rehard/issues) · [Pull requests](https://github.com/ociprianoLeandro/rehard/pulls) · [Contribuidores](https://github.com/ociprianoLeandro/rehard/graphs/contributors)

---

<div align="center">

**reHard** — Tecnologia para prolongar a vida útil do hardware.

Projeto acadêmico · Universidade Federal da Paraíba

</div>
