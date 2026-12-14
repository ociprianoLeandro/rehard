# Homologação (RH-13): responsividade, cadastro de doação e desempenho do catálogo

Cobre os itens 4 e 5 da RH-13:

- **Item 4:** verificar a responsividade a partir de 360 px e testar o cadastro de doação com usuários representativos.
- **Item 5:** medir o desempenho do catálogo e registrar os resultados da homologação.

Metas da tarefa: **80% concluem o cadastro de doação em até 3 min** e **p95 do catálogo ≤ 2 s**.

## 1. Estado desta entrega

Quem preparou este material não tinha o sistema rodando (sem Docker, PostgreSQL nem rede). Por isso há **ferramentas prontas e testadas contra simulações**, uma **auditoria feita lendo o código** e **tabelas de resultado em branco**. Nenhuma medição real foi feita, e nenhum número abaixo foi inventado.

| Parte | O que existe | O que falta |
|---|---|---|
| Responsividade ≥ 360 px | `scripts/homologacao/responsividade.mjs` (Playwright). Testado em páginas de exemplo (uma boa, uma com defeitos): detectou a rolagem horizontal, o elemento que estoura a tela, o botão de 18 px e a fonte de 12 px. Auditoria do código na seção 3 | Rodar no sistema no ar. O trecho que faz login e percorre as 4 etapas do formulário **nunca foi executado** |
| Cadastro de doação (80% em 3 min) | Protocolo (seção 4), `registro_cadastro_doacao.csv` e `calcular_meta_cadastro.py`, testado com dados sintéticos que ficaram fora do repositório | **Fazer as sessões com pessoas.** Nenhum script substitui isso |
| Desempenho do catálogo | `desempenho_catalogo.py` (só biblioteca padrão), testado contra um servidor simulado. `seed_catalog_perf` cria a carga de itens | `seed_catalog_perf` **não foi executado** (só teve a sintaxe verificada). Rodar os dois com o sistema no ar |
| Registro | Este documento, com as tabelas da seção 6 | Preencher depois das execuções |

## 2. Preparação do ambiente

```bash
docker compose up -d
docker compose exec api python manage.py seed_dev                       # usuários e dados mínimos
docker compose exec api python manage.py seed_catalog_perf --items 1000 # carga do catálogo (item 5)
```

Pontos de atenção:

- `seed_dev` e `seed_catalog_perf` só rodam com `DJANGO_DEBUG=1`. Não use em banco com dados reais. `seed_catalog_perf --reset` remove os itens de teste.
- O `compose.yaml` sobe `runserver` e `next dev`, que são lentos e **não representam produção**. Para o número oficial do p95, meça no ambiente publicado (ou, no mínimo, com `gunicorn` e `next build && next start`) e registre qual foi usado.
- Anote o hash do commit testado (`git rev-parse --short HEAD`).

## 3. Responsividade a partir de 360 px

### 3.1 Como executar

```bash
cd scripts/homologacao
npm install
npx playwright install chromium
REHARD_USER=doador@example.com REHARD_PASSWORD='<senha do seed_dev>' \
  node responsividade.mjs --base-url http://localhost:3000 --out ../../docs/homologacao-resultados
```

Larguras testadas: 360, 390, 768 e 1280 px (`--widths` muda a lista). Rotas: início, catálogo, detalhe de um produto, login, cadastro, painel, doações, carteira, pedidos e as quatro etapas do formulário de doação (o script **não envia** o formulário, então não cria doação). Sem `REHARD_USER`, só as rotas públicas são verificadas. Saída: `responsividade.md`, `responsividade.json` e uma captura de tela por rota e largura em `capturas/`. Código de saída 1 se houver falha. Depois de `npm install`, versione o `package-lock.json` gerado.

Critérios do script:

| Verificação | Falha quando |
|---|---|
| Rolagem horizontal | A página fica mais larga que a tela |
| Elemento que estoura | A borda direita passa da tela (fora de contêiner com rolagem própria) |
| Alvo de toque | Menor lado < 24 px é **falha** (WCAG 2.2, 2.5.8); < 44 px é **aviso** |
| Fonte de campo | < 16 px é aviso (o iOS dá zoom ao focar) |
| Console e rede | Qualquer `console.error`, exceção ou HTTP ≥ 400 (exceto 401/403) |

O script não substitui olhar as capturas. Abra pelo menos as de 360 px e confira texto cortado, sobreposição e legibilidade, que ele não detecta. Faça também uma passada manual em um celular de verdade (a barra do navegador e o teclado mudam a altura útil).

### 3.2 Auditoria do código (feita sem executar)

Leitura das classes Tailwind das telas do catálogo e do cadastro de doação. O código já nasceu com 360 px em mente: `min-w-0` e `wrap-anywhere` nos textos, grade de 1 coluna no catálogo, etapas em 2 colunas, campos com `min-h-12` e texto de 16 px, filtros com `min-h-11`. Itens que **provavelmente** falharão ou darão aviso, a confirmar na execução:

| # | Onde | Observação | Gravidade provável |
|---|---|---|---|
| 1 | `app/painel/doacoes/nova/page.tsx`, botões das etapas já concluídas (`text-left text-sm`, sem altura mínima) | Altura de uma linha de texto, cerca de 20 px, abaixo dos 24 px do WCAG 2.5.8. Há o botão **Voltar** no rodapé do formulário, então não bloqueia o fluxo | Falha de acessibilidade, não impeditiva |
| 2 | Mesmo arquivo, caixa "Li e aceito o termo de doação" (`size-4` dentro de `label` sem `min-h`) | A área clicável é a linha do texto, cerca de 20 px. Os filtros do catálogo usam `size-5` e `min-h-11` para o mesmo tipo de campo, então falta padronizar. É um passo obrigatório do cadastro | Falha de acessibilidade, afeta o fluxo central em celular |
| 3 | `Button size="sm"` (`min-h-9`, 36 px) no cabeçalho ("Quero doar"), no painel e na carteira | Acima de 24 px, abaixo dos 44 px recomendados | Aviso |

Correção sugerida para 1 e 2, a validar com o script: adicionar `inline-flex min-h-11 items-center` aos botões das etapas e `min-h-11 items-center` ao `label` do termo (e `size-5` à caixa). Não apliquei, porque não pude rodar a tela depois da mudança.

Fora do alcance da leitura de código (só a execução mostra): altura das telas com teclado aberto, tela de laboratório e de triagem em 360 px, e a legibilidade do contraste das etiquetas de status.

### 3.3 Correções aplicadas após a execução de 05/12/2026

A execução registrada em [`homologacao-resultados/responsividade.md`](homologacao-resultados/responsividade.md) mostrou **zero rolagem horizontal e zero elementos estourando a tela** em 360, 390, 768 e 1280 px. As falhas restantes eram só de alvo de toque abaixo de 24 px (WCAG 2.2, 2.5.8). Todas foram tratadas com `inline-flex min-h-11 items-center` (44 px, o mesmo padrão já usado nos filtros do catálogo):

| Onde | Alvo | Antes | Depois |
|---|---|---|---|
| `painel/doacoes/nova/page.tsx` | Link "← Minhas doações" | 115×15 px | altura mínima 44 px |
| `painel/doacoes/nova/page.tsx` | Botões das etapas concluídas | 97–136×20 px | altura mínima 44 px |
| `painel/doacoes/nova/page.tsx` | Caixa e rótulo do termo (`terms_accepted`) | linha de ~20 px, caixa `size-4` | rótulo com 44 px, caixa `size-5` |
| `components/catalog/product-detail.tsx` | "← Voltar ao catálogo" | 143×15 px | altura mínima 44 px |
| `painel/page.tsx` | "Ver todas" e "Ver extrato" | 63–72×20 px | altura mínima 44 px |
| `painel/carteira/page.tsx` | Link "Doação #N" no extrato | 65×16 px | altura mínima 44 px |
| `painel/doacoes/[id]/page.tsx` | "← Minhas doações" | mesmo padrão | altura mínima 44 px |

**Estado da verificação:** a correção é só de classes CSS e **ainda não foi reexecutada** pelo `responsividade.mjs`. Quem fez a alteração não conseguiu compilar o frontend (sem rede para baixar os binários do Next) e não rodou o script. Reexecute o script no ambiente publicado e confirme que as falhas de alvo de toque sumiram; o resultado novo deve substituir `responsividade.md`. Os avisos de 24 a 43 px que sobram (cabeçalho, links de item da lista, filtros de 40 px) não reprovam o critério e ficam como melhoria futura. Itens de 44 px dentro de linhas de texto podem aumentar a altura de algumas linhas; confira a captura de 360 px do formulário de doação e do extrato.

## 4. Teste de cadastro de doação com usuários representativos

Objetivo: medir se **80% das pessoas concluem o cadastro de doação em até 3 min**, sem ajuda.

### 4.1 Participantes

- **Rodada da homologação de 12/12: 5 pessoas, com meta de pelo menos 4 de 5 (80%) em até 180 s.** Rode o cálculo com `--minimo 5`. Com 5 pessoas o intervalo de confiança é muito largo, então o resultado vale como verificação de viabilidade e não como prova estatística. O mínimo recomendado, abaixo, continua sendo 10 se a equipe puder recrutar mais gente.
- **Mínimo recomendado de 10 pessoas.** Com menos, o intervalo de confiança é largo demais para afirmar a meta (8 de 10 dá 80%, mas o intervalo vai de 49% a 94%). O script avisa quando a amostra é pequena.
- Que representem quem doaria de verdade: pessoas que **nunca usaram o site**, que não são da equipe nem da área de TI. Sugestão de perfis, com pelo menos 2 de cada: (a) adulto com pouca familiaridade digital, (b) estudante ou jovem, (c) pessoa de mais idade, (d) doador com a doação de verdade em casa.
- Pelo menos metade usando o **próprio celular**, com a tela em torno de 360 px de largura. Registre o aparelho e a largura (`window.innerWidth`, ou o modelo, que dá para consultar depois).
- Ninguém da equipe de desenvolvimento participa.

### 4.2 Preparação

1. Ambiente de homologação com `seed_dev` e dados fictícios. **Nunca use dados reais de doadores**.
2. Para cada pessoa, uma conta de doador já criada (o cadastro de conta não entra na medição; se quiser medi-lo, registre à parte em `observacoes`). Entregue e-mail e senha em um cartão.
3. Tenha à mão um objeto para fotografar (ou fotos já no celular) e o texto do cenário.
4. Avise que o teste avalia o **site, não a pessoa**, e peça consentimento verbal para anotar o tempo e as observações. Registre só um código (`P01`, `P02`…), sem nome.

### 4.3 Tarefa

Entregue o cenário em um cartão e deixe a pessoa agir sozinha:

> Você tem um notebook antigo que não liga mais e a tela está trincada. Faça login com os dados do cartão e doe o notebook pelo site. Tire as fotos que o formulário pedir.

- **Início do tempo:** quando a pessoa já está logada e toca em "Registrar doação" ou abre o formulário. **Fim:** quando aparece o número da doação criada.
- O facilitador **não ajuda nem explica**. Se a pessoa travar por mais de 30 s, ela pode pedir ajuda: anote `ajuda_do_facilitador = sim` e o motivo (essa pessoa **não conta** como sucesso). Interrompa em 5 min e marque `concluiu = não`.
- Conte as mensagens de erro de validação que apareceram (`erros_de_validacao`) e anote em `observacoes` onde a pessoa hesitou, leu duas vezes ou errou.
- Ao fim, uma pergunta: "De 1 (muito difícil) a 7 (muito fácil), como foi?" Anote na observação.
- Depois, apague as doações de teste.

### 4.4 Cálculo

Preencha `scripts/homologacao/registro_cadastro_doacao.csv` (uma linha por pessoa, `duracao_s` em segundos, `concluiu` e `ajuda_do_facilitador` como `sim` ou `não`) e rode:

```bash
python3 scripts/homologacao/calcular_meta_cadastro.py scripts/homologacao/registro_cadastro_doacao.csv
```

Sucesso = concluiu **e** sem ajuda **e** em até 180 s. O script mostra o total e por perfil, com intervalo de confiança, e sai com código 0 (meta atendida), 1 (não atendida) ou 2 (amostra abaixo do mínimo). Se a meta falhar, a coluna `observacoes` mostra em qual etapa as pessoas perderam tempo; esse é o resultado útil do teste.

Se o CSV tiver identificação que permita descobrir a pessoa, não o versione. Versione apenas o resultado agregado.

## 5. Desempenho do catálogo

### 5.1 Como executar

```bash
docker compose exec api python manage.py seed_catalog_perf --items 1000
python3 scripts/homologacao/desempenho_catalogo.py --base-url http://localhost:3000 \
    --requests 200 --concurrency 5 --output docs/homologacao-resultados/desempenho-catalogo.md
```

O script mede 9 cenários (listagem, 48 por página, página 5, busca por uma e por duas palavras, filtros de categoria/nível, de preço, todos combinados e a lista de categorias) e dá p50, p95, p99 e máximo. Código de saída 1 se algum cenário passar de 2 s no p95 ou tiver falha.

Recomendações para o número valer:

- Meça **duas vezes**: contra a API direta (`--base-url http://localhost:8000`, custo do servidor) e contra o site (`:3000`, inclui o proxy do Next). A meta vale para o que o usuário vê.
- Meça com 1.000 itens e, se der, com 5.000 (`--items 5000`), para saber a folga.
- A medição da listagem não inclui o carregamento das fotos (a API só devolve a rota). Se quiser medir o carregamento completo da tela, use o painel de rede do navegador em 360 px com a rede limitada a "4G lento" e anote o tempo até as imagens aparecerem.
- Rode do mesmo lugar em que o público estará (rede móvel, não só o computador da equipe), e informe a rede no registro.

### 5.2 Pontos a observar nos resultados (hipóteses, não medições)

Lendo `laboratory/catalog_views.py` e `catalog_filters.py`:

- A busca por texto usa `icontains` (`LIKE '%…%'`) na descrição e no nome da categoria, que **não usa índice**. Em milhares de itens deve continuar rápida; se o cenário de busca for o pior, é o primeiro suspeito.
- Só existe o índice `(status, category)`. A ordenação por `-created_at, -id` e os filtros de preço não têm índice próprio. Se algum cenário passar de 2 s, rode `EXPLAIN (ANALYZE)` na consulta antes de mexer.
- Já há teste que garante o número constante de consultas por página (`test_numero_de_consultas_nao_cresce_com_a_quantidade_de_itens`).

## 6. Registro dos resultados

Preencher depois de cada execução e anexar os arquivos gerados em `docs/homologacao-resultados/`.

### 6.1 Identificação da rodada

| Campo | Valor |
|---|---|
| Data | _a preencher_ |
| Commit testado | _a preencher_ |
| Ambiente (local, `runserver`/`next dev`, ou publicado) | _a preencher_ |
| Quem executou | _a preencher_ |

### 6.2 Responsividade (≥ 360 px)

| Rota | 360 | 390 | 768 | 1280 | Falhas encontradas | Corrigida em |
|---|---|---|---|---|---|---|
| `/` | _a executar_ | | | | | |
| `/catalogo/` | _a executar_ | | | | | |
| `/catalogo/<id>/` | _a executar_ | | | | | |
| `/login/`, `/cadastro/` | _a executar_ | | | | | |
| `/painel/` e listas | _a executar_ | | | | | |
| `/painel/doacoes/nova/` (4 etapas) | _a executar_ | | | | | |
| Passada manual em celular real | _a executar_ | | | | | |

### 6.3 Cadastro de doação (meta: 80% em até 3 min)

| Campo | Valor |
|---|---|
| Participantes (mínimo 10) | _a executar_ |
| Perfis e dispositivos | _a executar_ |
| Atenderam / total, % e IC 95% | _a executar_ |
| Mediana e maior tempo | _a executar_ |
| Principais pontos de atrito observados | _a executar_ |
| Meta atendida? | _a executar_ |

### 6.4 Desempenho do catálogo (meta: p95 ≤ 2 s)

| Cenário | p50 (ms) | p95 (ms) | p99 (ms) | Resultado |
|---|---:|---:|---:|---|
| Listagem, 1ª página | _a executar_ | | | |
| Listagem, 48 por página | | | | |
| Listagem, página 5 | | | | |
| Busca por texto | | | | |
| Busca por duas palavras | | | | |
| Filtro de categoria + nível | | | | |
| Filtro de preço | | | | |
| Todos os filtros combinados | | | | |
| Categorias com contagem | | | | |

Itens no catálogo durante a medição, ambiente, concorrência e rede: _a preencher_.

### 6.5 Limitações e falhas encontradas

Registrar aqui o que a execução revelar e, se for limitação do MVP, copiar para [`limitacoes-conhecidas.md`](limitacoes-conhecidas.md). A disponibilidade de 99% mensal não é verificável em três dias e depende de acompanhamento após o deploy.
