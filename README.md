# reHard — MVP de reaproveitamento de hardware

Sistema web para registrar doações de equipamentos, triagem técnica, reparos, carteira de pontos, catálogo de itens recondicionados, pedidos e pagamento **Pix Asaas Sandbox**.

> [Ambiente acadêmico de homologação no Railway](https://frontend-homologacao-23749a91.up.railway.app/). O fluxo completo, incluindo confirmação Pix Asaas Sandbox e tratamento de evento tardio, foi validado. Usabilidade com usuários externos e restauração de backup ainda requerem validação. **Use dados fictícios; não utilize para vendas ou doações reais.**

## Arquitetura

| Componente | Tecnologia | Diretório |
| --- | --- | --- |
| Frontend | Next.js, TypeScript, Tailwind | frontend/ |
| API | Django, Django REST Framework, Python 3.12 | backend/ |
| Banco | PostgreSQL 17 | serviço db |
| Infra | Docker Compose, GitHub Actions | compose.yaml / compose.prod.yaml |

O **código ativo** está nas pastas backend/ e frontend/ na raiz. A comunicação frontend–API ocorre por proxy na mesma origem.

## Execução local

Pré-requisito: Docker Engine com Docker Compose.

~~~bash
cp .env.example .env
# Revise as variáveis locais; nunca envie .env ao Git.
docker compose up -d --build
docker compose exec api python manage.py migrate --noinput
docker compose exec api python manage.py check
~~~

Acesse: site http://localhost:3000/, catálogo http://localhost:3000/catalogo/, painel http://localhost:3000/painel/, administração http://localhost:8000/admin/ e API http://localhost:8000/api/health/.

**Apenas em ambiente de desenvolvimento com DJANGO_DEBUG=1**, crie dados fictícios:

~~~bash
docker compose exec api python manage.py seed_dev
docker compose logs -f api web
~~~

O comando seed_dev informa contas e senhas de teste no terminal. **Nunca exponha estas contas em uma implantação pública.**

## Verificações

~~~bash
docker compose exec api python manage.py makemigrations --check --dry-run
docker compose exec api python manage.py test
docker compose exec web npx eslint .
docker compose exec web npm run build
~~~

A CI também valida migrações, Docker Compose e dependências do frontend. O cenário integrado UC01–UC04 com Pix **simulado**, sem transferência financeira real, fica em backend/core/test_mvp_flow.py; outros testes de Pix estão em backend/orders/test_pix.py.

## Fluxo principal

1. **Usuário:** cria conta, cadastra doação com fotos e termo, acompanha status e pode cancelar antes da entrega.
2. **Técnico:** recebe, registra laudo e itens A–D, faz reparos/reciclagem e conclui a triagem, creditando pontos uma vez.
3. **Administrador:** define o preço e aprova texto público para publicar o item no catálogo.
4. **Comprador:** consulta o catálogo, reserva um item por até 30 minutos, aplica pontos de desconto e gera Pix de homologação. O webhook autenticado confirma venda e débito único.

Permissões são validadas no backend. Fotos de doações ficam privadas. Antes da publicação, revisar também as imagens para detectar dados pessoais visíveis.

## Homologação e documentação

- [Deploy e segurança operacional](docs/deploy-homologacao.md)
- [Homologação Railway](docs/deploy-railway.md)
- [Relatório de testes no Railway](docs/QA-RAILWAY-REPORT.md)
- [Asaas Sandbox, configuração Pix e conciliação](docs/pix-sandbox.md)
- [Modelo de dados](docs/modelo-dados.md)
- [Autenticação](docs/autenticacao.md)
- [Doações](docs/rh-04-doacoes.md)
- [Triagem](docs/laboratorio-triagem.md)
- [Carteira](docs/carteira-pontos.md)
- [Catálogo](docs/catalogo.md)
- [Pedidos](docs/pedidos-reserva.md)
- [Preço e publicação](docs/precos-publicacao.md)

Para homologação, use .env.production.example como base **sem colocar credenciais reais no Git** e siga docs/deploy-homologacao.md. O scheduler deve executar expire_orders aproximadamente uma vez por minuto.

**Limitação financeira:** o QR Pix do Asaas pode continuar pagável após a reserva local de 30 minutos. Um pagamento tardio precisa de conciliação/estorno manual; é obrigatório validar isso antes de operar com dinheiro real.

Para contribuir, abra branches por issue, PRs para develop, exija CI verde e revisão cruzada; main deve ser atualizada somente após homologação.
