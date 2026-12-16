# reHard

[![CI](https://github.com/ociprianoLeandro/rehard/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ociprianoLeandro/rehard/actions/workflows/ci.yml)
[![Release](https://img.shields.io/badge/release-v1.0.0--rc.1-a4c83a)](https://github.com/ociprianoLeandro/rehard/releases/tag/v1.0.0-rc.1)

Plataforma web para doação, avaliação técnica e reaproveitamento de equipamentos de informática. Desenvolvida por estudantes de Ciência da Computação da Universidade Federal da Paraíba, na disciplina de Engenharia de Software.

[**Acessar o reHard**](https://rehard-lab.up.railway.app/) · [Catálogo](https://rehard-lab.up.railway.app/catalogo/) · [Releases](https://github.com/ociprianoLeandro/rehard/releases) · [Documentação](#documentação)

<a href="https://rehard-lab.up.railway.app/catalogo/">
  <img src="docs/ui-ux/depois/catalogo-1440.png" alt="Interface do catálogo reHard em ambiente de QA" width="100%">
</a>

*Interface registrada no ambiente isolado de testes. Os equipamentos e os registros utilizados na demonstração são fictícios.*

## Sobre o projeto

O reHard foi concebido para uma operação local de reaproveitamento de hardware em João Pessoa, PB. Um computador recebido como doação pode conter peças em condições diferentes: algumas estão prontas para uso, outras precisam de reparo e outras devem seguir para reciclagem. O sistema registra essas decisões e acompanha cada componente separadamente.

Não se trata de um marketplace entre usuários. Os equipamentos entram por doação, passam pela avaliação do laboratório e só chegam ao catálogo após aprovação administrativa. O doador recebe pontos pela contribuição e pode utilizá-los em compras posteriores.

A implantação disponível é uma **homologação acadêmica**, não uma loja em operação. O pagamento utiliza o Asaas Sandbox e não movimenta dinheiro real. Não envie informações pessoais reais nem equipamentos físicos em função de um registro feito na demonstração.

## Funcionalidades

### Doações

O usuário registra a categoria, as características, o defeito conhecido e as fotografias do equipamento. O formulário apresenta uma estimativa de pontos e exige o aceite da versão vigente do termo de doação. Após o envio, é possível acompanhar o identificador, o status e o histórico da solicitação. O cancelamento fica disponível até o recebimento pelo laboratório.

### Laboratório

O técnico confirma o recebimento físico, abre a triagem, registra um laudo e identifica os componentes reaproveitáveis. Cada componente possui sua própria condição, fotografias, categoria e histórico de movimentações.

| Nível | Condição | Destino inicial | Preço sugerido¹ |
| :---: | --- | --- | ---: |
| A | Funcional e bem conservado | Estoque | 70% |
| B | Funcional, com sinais de uso | Estoque | 50% |
| C | Necessita de reparo | Laboratório | 25% |
| D | Sem condições de reaproveitamento | Reciclagem | 0% |

¹ Percentuais iniciais aplicados ao valor de referência da categoria, configuráveis na política de pontos. Um item C só pode ser publicado após reparo viável. Dispositivos de armazenamento exigem o registro do apagamento de dados quando aplicável.

<img src="docs/ui-ux/depois/laboratorio-1440.png" alt="Área técnica com registros de reparo e reciclagem" width="100%">

### Carteira de pontos

A conclusão da triagem gera o crédito ao doador. Com a política inicial, são 50 pontos base por doação, mais um ponto por real da soma dos preços sugeridos dos itens A, B e C. A soma é arredondada para o real mais próximo, com arredondamento de meio real para cima.

Na compra, cada ponto corresponde a R$ 0,10 de desconto, limitado inicialmente a 30% do preço do produto. Os pontos de um pedido pendente ficam comprometidos, mas o débito no extrato só ocorre quando o pagamento é confirmado. O cancelamento ou a expiração libera os pontos.

A carteira não oferece transferências, saques ou conversão em dinheiro. O extrato é protegido contra alteração e exclusão, inclusive por restrições no banco.

### Catálogo e compras

O catálogo é público e permite pesquisa textual, filtros por categoria, conservação e faixa de preço, além da consulta a imagens e ao resumo técnico revisado. Apenas itens publicados ficam disponíveis para compra.

O checkout exige autenticação. A aplicação reserva uma unidade por 30 minutos, calcula o desconto no servidor e gera a cobrança Pix no Sandbox. A confirmação acontece por webhook autenticado do provedor. Se a reserva expirar ou for cancelada, o item volta ao catálogo.

### Administração

A área de gestão possui indicadores de doações, vendas e pontos, acompanhamento de estoque, consultas de pedidos e movimentações, publicação, edição e retirada de anúncios. O administrador revisa a descrição pública separadamente do laudo interno e justifica preços diferentes do sugerido.

O Django Admin permanece disponível para a manutenção de usuários, funções, valores de referência e políticas. A área de gestão não permite confirmar pagamentos manualmente ou alterar diretamente o saldo de uma carteira.

| Perfil | Interface |
| --- | --- |
| Visitante | `/`, `/catalogo/`, `/cadastro/`, `/login/` |
| Doador e comprador | `/painel/`, doações, carteira e pedidos |
| Técnico | `/painel/laboratorio/`, fila de triagem |
| Administrador | `/gestao/`, Django Admin em `/admin/` |

## Arquitetura

O reHard utiliza um backend Django organizado em módulos de domínio e uma aplicação Next.js independente. O frontend encaminha as requisições de API pela mesma origem pública, enquanto o Django administra a sessão, o controle de acesso e as operações de negócio.

```mermaid
flowchart LR
    Browser["Navegador"] -->|HTTPS| Web["Next.js"]
    Web -->|API REST / proxy| API["Django + Gunicorn"]
    API --> DB[("PostgreSQL")]
    API --> Media[("Armazenamento privado S3")]
    API -->|API de pagamentos| Pix["Asaas Sandbox"]
    Pix -->|Webhook HTTPS| Web
```

No Railway, somente o frontend precisa de um domínio público. O backend e o PostgreSQL se comunicam pela rede privada. As imagens privadas ficam no bucket de objetos, e o processo de expiração de reservas acompanha a inicialização do backend. Em desenvolvimento, o Docker Compose utiliza PostgreSQL 17 e armazenamento local de arquivos.

### Stack

| Camada | Ferramentas |
| --- | --- |
| Interface | Next.js 16, React 19, TypeScript, Tailwind CSS 4 |
| API | Python 3.12, Django 5.2, Django REST Framework 3.16, Gunicorn |
| Persistência | PostgreSQL, Django ORM, migrations, armazenamento S3 compatível |
| Infraestrutura | Docker Compose, Railway |
| Integração | Asaas Sandbox, webhooks |
| Qualidade | Django TestCase, Playwright/Chromium, ESLint, TypeScript, GitHub Actions |

### Estrutura do código

```text
rehard/
├── backend/
│   ├── accounts/       # Identidade, sessão e permissões
│   ├── donations/      # Registro e histórico das doações
│   ├── laboratory/     # Triagem, laudos, itens e reparos
│   ├── catalog/        # Categorias e políticas de referência
│   ├── wallet/         # Carteira e movimentações
│   ├── orders/         # Reservas, checkout e pagamentos
│   ├── adminpanel/     # API da área de gestão
│   ├── core/           # Serviços e recursos compartilhados
│   └── config/         # Configuração e rotas Django
├── frontend/
│   ├── src/            # Aplicação Next.js
│   └── e2e/            # Cenários de navegador e suporte ao QA
├── docs/               # Documentação técnica e evidências
├── scripts/            # Operação e ferramentas auxiliares
├── .github/workflows/  # CI, auditoria e release
├── compose.yaml
├── compose.prod.yaml
└── compose.qa-e2e.yaml
```

### Consistência e segurança

O backend é a autoridade sobre preços, permissões, transições de estado, saldo e disponibilidade de estoque. A interface não pode definir esses valores unilateralmente.

- Autenticação por sessão Django, proteção CSRF nas operações mutáveis e verificação de propriedade e perfil nas rotas privadas.
- Transações atômicas na conclusão da triagem, na reserva e na confirmação da compra. Bloqueios de linha e constraints evitam reservas concorrentes e créditos ou débitos duplicados.
- Webhook Pix autenticado, validação da referência e do valor da cobrança. Uma resposta ambígua do provedor não autoriza criar outra cobrança automaticamente.
- Fotografias privadas servidas por rotas autorizadas; dados internos e laudos originais não são expostos pelo catálogo.
- Registro de pagamentos tardios para conciliação, sem vender novamente um item ou debitar pontos de pedido expirado.

As regras detalhadas estão no [modelo de dados](docs/modelo-dados.md), na [documentação da carteira](docs/carteira-pontos.md) e na [integração Pix](docs/pix-sandbox.md).

## Desenvolvimento local

### Requisitos

- Git e acesso ao repositório.
- Docker Engine ou Docker Desktop com Docker Compose v2.
- Portas locais 3000 e 8000 livres; o PostgreSQL do Compose utiliza 5433 no host por padrão.

O ambiente de desenvolvimento não exige Python ou Node instalados no host. Para executar os testes E2E, também é necessário Node.js 24.

### Instalação

```bash
git clone https://github.com/ociprianoLeandro/rehard.git
cd rehard
git switch main

cp .env.example .env
docker compose up -d --build

docker compose exec api python manage.py migrate --noinput
docker compose exec api python manage.py check
```

No PowerShell, substitua `cp .env.example .env` por `Copy-Item .env.example .env`. Em Linux, ajuste `LOCAL_UID` e `LOCAL_GID` no arquivo `.env` se necessário para que os contêineres tenham acesso aos diretórios montados.

| Serviço | Endereço |
| --- | --- |
| Frontend | http://localhost:3000/ |
| API | http://localhost:8000/api/health/ |
| Readiness do banco | http://localhost:8000/api/ready/ |
| Administração Django | http://localhost:8000/admin/ |
| PostgreSQL | localhost:5433 |

Acompanhe a inicialização com `docker compose logs -f api web`. Para interromper o ambiente sem remover os dados, execute `docker compose down`.

### Configuração

O arquivo [`.env.example`](.env.example) contém os parâmetros necessários ao desenvolvimento. A referência para homologação autogerenciada é [`.env.production.example`](.env.production.example).

| Variável | Finalidade |
| --- | --- |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Credenciais do banco local |
| `DJANGO_SECRET_KEY`, `DJANGO_DEBUG` | Configuração Django |
| `DJANGO_ALLOWED_HOSTS`, `DJANGO_CSRF_TRUSTED_ORIGINS` | Hosts e origens autorizados |
| `DONATION_DELIVERY_INSTRUCTIONS` | Instruções de entrega exibidas ao doador |
| `PRIVATE_PHOTO_STORAGE`, `PRIVATE_PHOTO_S3_*` | Armazenamento privado em homologação |
| `ASAAS_SANDBOX_API_KEY`, `ASAAS_SANDBOX_CUSTOMER_ID`, `ASAAS_WEBHOOK_TOKEN` | Integração de teste com o Asaas |
| `API_INTERNAL_URL` | Endereço interno da API utilizado pelo frontend |

Não é necessário configurar o Asaas para navegar pelo catálogo ou testar os fluxos de doação e triagem. Para testar a integração externa, siga [pix-sandbox.md](docs/pix-sandbox.md). As chaves do provedor e os demais segredos devem permanecer no ambiente do backend.

### Dados de desenvolvimento

Com `DJANGO_DEBUG=1`, prepare contas e registros fictícios:

```bash
docker compose exec api python manage.py seed_dev
```

O comando apresenta as contas de desenvolvimento no terminal. Para popular o catálogo com um conjunto mais amplo de equipamentos fictícios:

```bash
docker compose exec api python manage.py seed_demo_catalog
docker compose exec api python manage.py seed_demo_catalog --apply
```

O primeiro comando apresenta a prévia sem gravar dados. O segundo aplica o seed; a reexecução não duplica registros. Consulte [demo-catalog.md](docs/demo-catalog.md) e os [créditos das fotografias](backend/core/demo_photos/CREDITOS.md).

Para criar um administrador próprio:

```bash
docker compose exec api python manage.py createsuperuser
```

## API

Os contratos de API estão distribuídos pelos módulos do backend. A tabela abaixo indica os prefixos, não a lista completa de operações.

| Prefixo | Responsabilidade |
| --- | --- |
| `/api/auth/` | Cadastro, login, logout, sessão e perfil |
| `/api/donations/` | Doações, detalhes, histórico e imagens autorizadas |
| `/api/laboratory/` | Recebimento, triagem, laudos, itens e reparos |
| `/api/wallet/` | Saldo e extrato |
| `/api/catalog/` | Consulta pública de produtos |
| `/api/orders/` | Checkout, reserva, cancelamento e Pix |
| `/api/orders/webhooks/asaas/` | Eventos de pagamento do provedor |
| `/api/admin/` | Consultas e operações administrativas |

Rotas protegidas utilizam cookies de sessão; operações de escrita precisam do token CSRF. A API retorna os erros de validação e autorização, preservando as regras de acesso por perfil e proprietário.

## Testes

### Backend e frontend

Com o ambiente local iniciado:

```bash
docker compose exec api python manage.py check
docker compose exec api python manage.py makemigrations --check --dry-run
docker compose exec api python manage.py test

docker compose exec web npx eslint .
docker compose exec web npx tsc --noEmit
docker compose exec web npm run build
```

### Testes de navegador

A suíte Playwright opera com um Compose descartável e um banco exclusivo de QA. Encerre o Compose de desenvolvimento antes de iniciar, pois ambos ocupam as mesmas portas.

```bash
cd frontend
npm ci
npx playwright install chromium
npm run qa:up
npm run test:e2e
npm run qa:down
```

É possível selecionar apenas um arquivo de testes, por exemplo `npm run test:e2e -- buyer.spec.ts`. Em Linux, pode ser necessário instalar as dependências do Chromium com `npx playwright install --with-deps chromium`.

O ambiente de QA é removido por `qa:down`; não o utilize para persistir dados importantes. Os testes de pagamento simulam o provedor de maneira controlada e não efetuam pagamentos reais.

A integração contínua executa migrations em banco limpo, testes Django, lint, verificação TypeScript, build, auditorias e cenários Playwright. Os resultados são registrados no [GitHub Actions](https://github.com/ociprianoLeandro/rehard/actions); os relatórios de QA detalham a data, o ambiente e as limitações de cada execução.

## Implantação

A instância de demonstração está hospedada no Railway, em um ambiente denominado `homologacao`. A configuração, variáveis, health checks, armazenamento de objetos e instruções de operação estão descritos em [docs/deploy-railway.md](docs/deploy-railway.md). Há também um [guia de homologação com Docker](docs/deploy-homologacao.md) e instruções de [backup e recuperação](docs/backup-railway.md).

A versão [v1.0.0-rc.1](https://github.com/ociprianoLeandro/rehard/releases/tag/v1.0.0-rc.1) corresponde à primeira entrega acadêmica, com CI e auditoria aprovadas na revisão publicada. A revalidação do webhook no domínio atual ([#62](https://github.com/ociprianoLeandro/rehard/issues/62)) e o aceite humano ([#64](https://github.com/ociprianoLeandro/rehard/issues/64)) permanecem pendentes de evidência final. A aplicação não oferece frete, recuperação de senha por e-mail, estorno automatizado ou garantias de disponibilidade comercial.

## Documentação

| Assunto | Referência |
| --- | --- |
| Modelo de domínio | [Modelo de dados](docs/modelo-dados.md) |
| Identidade | [Autenticação e controle de acesso](docs/autenticacao.md) |
| Doações | [Cadastro e histórico](docs/rh-04-doacoes.md) |
| Laboratório | [Triagem técnica](docs/laboratorio-triagem.md) |
| Carteira | [Pontos e extrato](docs/carteira-pontos.md) |
| Catálogo | [Consulta pública](docs/catalogo.md), [preços e publicação](docs/precos-publicacao.md) |
| Pedidos | [Reserva e desconto](docs/pedidos-reserva.md), [Pix](docs/pix-sandbox.md) |
| Gestão | [Área administrativa](docs/area-admin.md) |
| Interface | [Revisão visual e capturas](docs/UI-UX-IMPROVEMENTS.md) |
| Qualidade | [QA E2E](docs/QA-E2E-REPORT.md), [QA Railway](docs/QA-RAILWAY-REPORT.md) |
| Entrega | [Checklist de aceite](docs/RELEASE-CHECKLIST.md), [histórico de mudanças](CHANGELOG.md) |

## Contribuições

O desenvolvimento foi organizado em incrementos, com issues, branches de trabalho, revisão de pull requests e integração contínua. A branch `develop` é utilizada para integrar alterações; `main` reúne as versões de entrega. Para propor uma alteração, descreva a tarefa em uma issue, abra uma branch a partir de `develop` e encaminhe um PR com a descrição das mudanças e dos testes executados.

[Issues](https://github.com/ociprianoLeandro/rehard/issues) · [Pull requests](https://github.com/ociprianoLeandro/rehard/pulls) · [Contribuidores](https://github.com/ociprianoLeandro/rehard/graphs/contributors)

## Equipe

Projeto desenvolvido no Centro de Informática da Universidade Federal da Paraíba (CI/UFPB), em 2026.

- Leandro Cipriano da Silva
- José Álvaro Soares Afreu
- Guilherme Araújo dela Bianca Júnior
- Luiz Eduardo dos Santos França da Silva
- Ryan Costa Sobreira
- Rickison de Lima Paula
