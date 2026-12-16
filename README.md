# reHard

**Hardware com segunda vida.**

O reHard organiza a doação, a avaliação técnica e a redistribuição de equipamentos de informática. Componentes reaproveitáveis retornam ao catálogo; os demais seguem para reparo ou reciclagem. Doadores recebem pontos que podem usar em compras na plataforma.

Desenvolvido na disciplina de Engenharia de Software da Universidade Federal da Paraíba (UFPB).

[**Demonstração online**](https://rehard-lab.up.railway.app/) · [Documentação](#documentação) · [Instalação](#instalação) · [Histórico de mudanças](CHANGELOG.md)

[![CI](https://github.com/ociprianoLeandro/rehard/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ociprianoLeandro/rehard/actions/workflows/ci.yml)

![Catálogo do reHard em desktop](docs/ui-ux/depois/catalogo-1440.png)

> A demonstração é um ambiente de homologação acadêmica. Use dados fictícios. O Pix opera exclusivamente no Asaas Sandbox; não há pagamentos, doações ou entregas reais.

## Como funciona

1. O doador registra o equipamento, anexa fotos e acompanha o recebimento.
2. O técnico avalia os componentes, registra o laudo e classifica os itens de A a D. A conclusão da triagem gera o crédito de pontos.
3. O administrador revisa o preço e as informações públicas dos itens elegíveis e publica o anúncio.
4. O comprador consulta o catálogo, reserva um item por 30 minutos e utiliza pontos como desconto no checkout.
5. Um webhook autenticado confirma o pagamento de teste, atualiza o estoque e debita os pontos em uma única transação.

A aplicação controla permissões por perfil e proprietário, mantém histórico de estados e separa o laudo interno do resumo técnico público.

![Área de laboratório](docs/ui-ux/depois/laboratorio-1440.png)

*Capturas do ambiente isolado de QA com dados fictícios. [Mais telas](docs/UI-UX-IMPROVEMENTS.md).*

## Arquitetura

```mermaid
flowchart LR
    B[Navegador] -->|HTTPS| N[Next.js]
    N -->|API e Admin| D[Django REST Framework]
    D --> P[(PostgreSQL)]
    D --> S[(S3 privado)]
    D --> A[Asaas Sandbox]
    A -->|Webhook| N
```

O backend é um monólito modular em Django, servido por Gunicorn. O frontend Next.js atua como interface e proxy de mesma origem. PostgreSQL mantém os dados transacionais, e as fotografias privadas usam armazenamento compatível com S3 em homologação.

| | Tecnologia |
| --- | --- |
| Frontend | Next.js, React, TypeScript, Tailwind CSS |
| Backend | Python 3.12, Django, Django REST Framework, Gunicorn |
| Dados | PostgreSQL, S3 |
| Infraestrutura | Docker Compose, Railway, GitHub Actions |
| Testes | Django TestCase, Playwright/Chromium |

```text
backend/             API, módulos de domínio e migrations
frontend/            Interface web e testes de navegador
docs/                Documentação técnica e operacional
scripts/             Utilitários de operação
.github/workflows/   CI e auditoria
compose.yaml         Ambiente de desenvolvimento
compose.prod.yaml    Homologação autogerenciada
```

## Instalação

Requer Git, Docker e Docker Compose. As portas 3000 e 8000 devem estar disponíveis. O clone requer acesso ao repositório enquanto ele estiver privado.

```sh
git clone https://github.com/ociprianoLeandro/rehard.git
cd rehard
git switch main
cp .env.example .env
docker compose up -d --build
docker compose exec api python manage.py migrate --noinput
docker compose exec api python manage.py check
```

Revise `.env` antes de iniciar. Não use credenciais reais ou de produção no ambiente local.

| Serviço | URL |
| --- | --- |
| Aplicação | http://localhost:3000/ |
| Catálogo | http://localhost:3000/catalogo/ |
| Django Admin | http://localhost:8000/admin/ |
| Health check | http://localhost:8000/api/health/ |

Para gerar contas e dados de desenvolvimento, com `DJANGO_DEBUG=1`:

```sh
docker compose exec api python manage.py seed_dev
```

O comando informa as credenciais de teste no terminal. Para um administrador próprio, execute `docker compose exec api python manage.py createsuperuser`.

O [seed do catálogo](docs/demo-catalog.md) é independente e só deve ser aplicado em ambiente autorizado. Consulte [implantação](docs/deploy-railway.md) e [configuração Pix](docs/pix-sandbox.md) para os ambientes remotos.

## Testes

```sh
docker compose exec api python manage.py makemigrations --check --dry-run
docker compose exec api python manage.py test
docker compose exec web npx eslint .
docker compose exec web npm run build
```

Para testes de navegador, instale Node.js 24 e encerre o Compose de desenvolvimento antes de iniciar o ambiente isolado:

```sh
cd frontend
npm ci
npx playwright install chromium
npm run qa:up
npm run test:e2e
npm run qa:down
```

A CI executa testes de backend, migrations em banco limpo, lint, TypeScript, build, auditoria de dependências e cenários Playwright. Consulte as [execuções do GitHub Actions](https://github.com/ociprianoLeandro/rehard/actions) e os relatórios de QA para os resultados de cada revisão.

## Documentação

| Área | Referência |
| --- | --- |
| Domínio | [Modelo de dados](docs/modelo-dados.md) |
| Contas | [Autenticação](docs/autenticacao.md) |
| Doação | [Fluxo de doações](docs/rh-04-doacoes.md) |
| Laboratório | [Triagem](docs/laboratorio-triagem.md) |
| Carteira | [Pontos e extrato](docs/carteira-pontos.md) |
| Catálogo | [Consulta pública](docs/catalogo.md), [preços e publicação](docs/precos-publicacao.md) |
| Compra | [Reservas](docs/pedidos-reserva.md), [Pix Sandbox](docs/pix-sandbox.md) |
| Operação | [Railway](docs/deploy-railway.md), [Docker](docs/deploy-homologacao.md), [backup](docs/backup-railway.md) |
| Qualidade | [E2E](docs/QA-E2E-REPORT.md), [Railway](docs/QA-RAILWAY-REPORT.md), [checklist de release](docs/RELEASE-CHECKLIST.md) |

## Estado da entrega

Esta é a entrega acadêmica do MVP, candidata à v1.0.0. O fluxo financeiro tem evidência histórica no Sandbox; a confirmação externa no domínio atual e o aceite humano ainda precisam de registro. Pagamentos tardios exigem conciliação; logística física, pagamentos reais e SLA comercial não fazem parte da versão.

A branch `main` reúne a entrega; `develop` permanece como branch de integração. Consulte [issues](https://github.com/ociprianoLeandro/rehard/issues) e [pull requests](https://github.com/ociprianoLeandro/rehard/pulls) para acompanhar as pendências.

## Equipe

Leandro Cipriano da Silva · José Álvaro Soares Afreu · Guilherme Araújo dela Bianca Júnior · Luiz Eduardo dos Santos França da Silva · Ryan Costa Sobreira · Rickison de Lima Paula.

[Contribuições no GitHub](https://github.com/ociprianoLeandro/rehard/graphs/contributors)
