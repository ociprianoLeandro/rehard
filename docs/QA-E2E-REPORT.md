# QA E2E do reHard

Execução local em 11 de dezembro de 2026, no Windows com Docker Desktop. Base `develop` no commit `2f24f5d`. Playwright 1.66.0 com Chromium 160.0.8195.19.

## Reprodução

São necessários Docker com Compose, Node.js 24 e as portas locais 3000 e 8000 livres.

```sh
cd frontend
npm ci
npx playwright install chromium
npm run qa:up
npm run test:e2e -- --trace on
npm run qa:down
```

Em um Linux sem as dependências do navegador, use `npx playwright install --with-deps chromium` na instalação. Para executar um cenário isolado, passe o arquivo ou o título com `npm run test:e2e -- arquivo.spec.ts -g "título"`.

O Compose de QA cria um projeto, um PostgreSQL e volumes próprios. O comando `qa:up` gera credenciais aleatórias em `.env.qa-e2e`, roda as migrações e verifica a aplicação e a API. Os testes operam a interface pelo Chromium e usam comandos Django para preparar dados e conferir o estado persistido quando necessário. `qa:down` remove os recursos descartáveis do projeto de QA.

PostgreSQL 17 recebeu todas as migrações em um banco vazio. A home em `localhost:3000` e `/api/health/` e `/api/ready/`, tanto pela API em `localhost:8000` quanto pelo proxy do Next.js, responderam HTTP 200.

Após alterar código, rode `npm run qa:up` para atualizar os serviços antes de reexecutar os cenários. Durante a execução no Windows, um serviço Next.js aberto continuou servindo o JavaScript anterior a uma correção até ser reiniciado. O Chromium usa o IPv4 local para alcançar os serviços vinculados ao Compose. O Next.js de desenvolvimento autoriza esse endereço para carregar os recursos do cliente.

Na imagem web, a instalação passou a rodar como o usuário `node`. Na build local sem cache dessa etapa, atribuir o diretório ao usuário levou 0,5 s. A atribuição recursiva após instalar as dependências havia levado 145 s na primeira build.

## Cenários

| Perfil | Cenários exercitados em Chromium | Resultado por grupo | Evidências na execução |
| --- | --- | --- | --- |
| Visitante | Home, catálogo, pesquisa, filtros, navegação, detalhe e galeria. Validações no login e cadastro, consentimento obrigatório e redirecionamento de páginas privadas. | 3 aprovados | `donor.spec.ts`, capturas `catálogo-detalhe-segunda-foto` e `cadastro-validação`. |
| Doador | Cadastro, sessão após recarga, logout e login. Formulário com fotos, tipo, tamanho e quantidade inválidos, aceite obrigatório, versão desatualizada, histórico, cancelamento e isolamento entre contas. Carteira com 120 pontos totais, 40 comprometidos, 80 disponíveis e crédito no extrato. | 3 aprovados | `donor.spec.ts`, capturas `sessão-doador`, `termo-atualizado`, `doação-cancelada` e `carteira-com-reserva`. Termo e dados de carteira verificados no PostgreSQL. |
| Técnico | Login, fila e recebimento, início da triagem, laudo, classificação A a D, apagamento de dados, reciclagem, reparo, restrições de acesso e de estado, conclusão e crédito único. | 2 aprovados | `lab.spec.ts`, captura `triagem-concluida` e dados `banco-triagem-reparo`. |
| Administrador | Acesso em `/admin/`, consulta de doações, laudos, itens e preços. Registros sensíveis em leitura, rejeição de publicação inválida e publicação com preço e texto revisado. Conferência do conteúdo público. | 1 aprovado | `lab.spec.ts`, captura `produto-publicado` e dados `banco-publicacao`. A suíte Django também cobre a proteção das gravações administrativas. |
| Comprador | Busca e filtro, detalhe, checkout, cálculo e limites de desconto, reserva de 30 minutos, cancelamento, concorrência, expiração e liberação de item e pontos. Pix simulado, rejeição de webhook inválido, confirmação válida, duplicidade e notificações após vencimento ou cancelamento. | 7 aprovados | `buyer.spec.ts`. Asserções no PostgreSQL sobre pedido, pagamento, item, saldo e débitos. |
| Usabilidade | Home, catálogo, detalhe, login, cadastro, painel, formulário de doação, carteira, triagem, checkout, pedido Pix e entrada administrativa em 360, 390, 768, 1024 e 1440 px. Verificações de rolagem horizontal, controles, nomes acessíveis, foco, teclado e estados. | 7 aprovados | `donor.spec.ts`, `lab.spec.ts` e `layout.spec.ts`. |

## Bugs reproduzidos

### Fila de triagem presa ao repetir o filtro ativo

1. Entre como técnico, abra a fila de triagem e aguarde os dados do filtro **Em aberto**.
2. Clique em **Em aberto** novamente. O esperado é que a lista continue disponível. Na execução inicial, a mensagem **Carregando fila…** continuou por mais de 15 segundos.

O clique limpava a lista mantendo a mesma URL, e o efeito de carregamento só reagia à mudança da URL. A correção preserva os resultados quando a URL solicitada já está ativa. A regressão está em `lab.spec.ts`. O trace e a captura da falha estão em `frontend/qa-evidence/lab-repro/`.

### Uma resposta atrasada restaurava o Pix de um pedido cancelado

1. Como comprador, reserve um item, gere o Pix simulado e retenha a resposta de uma atualização periódica que ainda informa reserva ativa.
2. Cancele o pedido pelo botão e aguarde a indicação **Cancelado**. Libere então a resposta antiga. O esperado é manter o estado cancelado com o Pix oculto. Na execução inicial, o estado voltou para **Aguardando pagamento** e o código Pix reapareceu.

O navegador aplicava a atualização periódica após a resposta de cancelamento, substituindo o estado exibido por dados antigos. A correção pausa as consultas durante a alteração do pedido, executa uma consulta por vez e descarta respostas da consulta encerrada. A regressão está em `buyer.spec.ts`. O trace e a captura da falha estão em `frontend/qa-evidence/buyer-initial/`.

### Admin retornava HTTP 500 ao consultar uma doação ou um item com foto

1. Entre em `/admin/` e abra uma doação com uma foto já cadastrada.
2. Repita com um item do laboratório que tenha foto. O esperado é carregar os dois registros com os dados de foto em leitura. Na execução inicial, as duas páginas retornaram HTTP 500.

O Django Admin tentava renderizar o campo de imagem como link. O armazenamento privado recusa a criação de URL pública. Os campos de leitura agora mostram o nome e a data de registro da foto. As regressões estão em `lab.spec.ts`. As falhas foram capturadas em `frontend/qa-evidence/lab-repro/` e `frontend/qa-evidence/lab-donation-photo/`.

### Ao salvar um andamento de reparo, a próxima observação podia desaparecer

1. Como técnico, abra um item em reparo e registre uma observação.
2. Antes de a gravação responder, comece a escrever outra observação. O esperado é conservar o rascunho novo. Na execução inicial, a resposta de sucesso apagou o conteúdo editado durante o envio.

O formulário limpava o campo assim que a gravação terminava. Agora ele só limpa o texto se ele ainda corresponder à observação enviada. A regressão em `lab.spec.ts` atrasa o envio e o encaminha ao Django, depois verifica o rascunho e as observações persistidas. O trace e a captura inicial estão em `frontend/qa-evidence/lab-run/`.

## Evidências

- Relatório HTML em [frontend/playwright-report/index.html](../frontend/playwright-report/index.html) e resultados em [frontend/test-results/results.json](../frontend/test-results/results.json).
- Capturas e traces ficam em `frontend/test-results/` e são ignorados pelo Git. A CI disponibiliza o artefato `chromium-e2e`.
- A partir de `frontend`, abra o relatório com `npx playwright show-report` ou um trace com `npx playwright show-trace caminho/do/trace.zip`.

## Verificações locais da CI

| Job | Verificações |
| --- | --- |
| Compose | Configurações de desenvolvimento e homologação com as variáveis de exemplo, compilação do script de latência e sintaxe do script de backup aprovadas. O Compose isolado também passou em `config --quiet`. |
| Backend | `check`, `makemigrations --check --dry-run`, migrações em banco limpo, `collectstatic` e **305 testes Django** aprovados após as correções, incluindo o fluxo integrado com Pix simulado. Reexecuções direcionadas também passaram em pedidos (48) e doações, laboratório e carteira (198). |
| Frontend | Instalação pelo lockfile, auditoria das dependências de produção sem vulnerabilidades reportadas, ESLint, TypeScript e build Next.js aprovados. |
| Chromium | **23 de 23 cenários aprovados** em um Compose recém-criado, em 3,6 minutos. Os quatro bugs corrigidos passaram nas regressões. |

Os checks remotos e o artefato `chromium-e2e` ficam no GitHub Actions da branch. [Execuções da CI](https://github.com/ociprianoLeandro/rehard/actions?query=branch%3Aqa%2Fe2e-rehard)

## Limites

O ambiente isolado foi executado sem credenciais do Asaas Sandbox. O backend de QA substitui as chamadas externas ao Asaas por respostas locais, com código Pix sintético. O navegador usa o Next.js, o Django e o PostgreSQL reais do Compose. Os eventos de webhook são simulados e passam pelo endpoint do Django. Homologação com uma conta Asaas Sandbox, implantação externa e avaliação com usuários humanos permanecem pendentes.

A expiração é reproduzida encurtando o prazo de uma reserva do banco de QA e exercitando o processamento real. O teste de termo desatualizado entrega ao navegador uma versão antiga uma única vez, preservando o envio ao Django e a consulta da versão vigente.
