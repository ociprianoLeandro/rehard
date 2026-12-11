# Melhorias de UI/UX do reHard

Revisão visual feita em 11 de dezembro de 2026 sobre a branch `qa/e2e-rehard` (PR #57, ainda aberto), no ambiente isolado de QA E2E com Docker Compose e Chromium. A identidade foi mantida: `ink`, `lime` e `paper`, Barlow Condensed nos títulos, DM Sans no texto e IBM Plex Mono em rótulos e dados técnicos.

Nenhuma API, modelo, regra de negócio, autenticação ou permissão foi alterada. As mudanças estão em `frontend/src`, mais o roteiro de capturas `frontend/e2e/ui-snapshots.spec.ts`.

## 1. Problemas encontrados

| Onde | Problema |
| --- | --- |
| Laboratório (`/painel/laboratorio/`) | Única tela fora do padrão: cantos arredondados, pílulas, título pequeno sem cabeçalho escuro, botões e campos próprios, erro em `text-red-600`. Destoava do resto do painel. |
| Laboratório, histórico | Mostrava os códigos internos (`IDENTIFIED`, `IN_STOCK`, `LISTED`) em vez dos rótulos. |
| Cabeçalho público no celular | Só o link "Catálogo" aparecia; "Como funciona" e "Triagem" sumiam. |
| Cabeçalho do painel no celular | O menu quebrava em duas linhas, com "Catálogo" isolado. Técnicos não tinham atalho para o laboratório no menu. |
| Painel principal | Saldo e número de doações ficavam abaixo da lista no celular, longe do topo. |
| Fila de triagem no celular | Cada doação ocupava quatro linhas (número, descrição, itens, status). |
| Mensagens | Erros e avisos eram parágrafos soltos em vermelho, com tons diferentes (`red-600`, `red-700`, `red-800`). Carregamentos eram texto simples, sem indicador. |
| Estados vazios | Frases soltas ("Nenhum item com este status."), sem destaque nem orientação. |
| Status de item | `StatusPill` não tinha cores para os status de item (Em reparo, Em estoque, Reciclado…). |
| Foco | Só alguns controles tinham anel de foco visível; links comuns dependiam do padrão do navegador. |
| Home | Faltava explicar os níveis A–D e os compromissos (apagamento de dados, pontos, reciclagem). Só havia rodapé na home. |

## 2. Melhorias por página

### Área pública

- **Home**:
  - hero com grade técnica e três indicadores: A–D, 30 min de reserva e pontos como desconto;
  - passos numerados;
  - nova faixa com os níveis de conservação A–D;
  - seção de compromissos e chamada final para doar ou explorar o catálogo.
- **Cabeçalho**: fixo no topo e com os três destinos também no celular.
- **Rodapé**: novo, com links da plataforma e da conta. Aparece na home e no catálogo.
- **Catálogo e produto**:
  - cabeçalho com grade técnica;
  - cards com realce ao passar o mouse (sombra lima);
  - foto ausente com fundo hachurado;
  - erros em caixa padronizada.
- **Login e cadastro**: sem mudanças estruturais, pois já estavam no padrão. Ganharam o foco global e o cabeçalho novo.

### Área do usuário

- **Painel**:
  - faixa de indicadores no topo (saldo, doações registradas, último status);
  - data do dia;
  - estado vazio com convite para doar;
  - cartão explicando o uso dos pontos no catálogo.
- **Doações, carteira, compra e pedidos**: cabeçalhos com grade técnica, carregamento com indicador e erros em caixa.
- **Pedido e Pix Sandbox**:
  - selo "SANDBOX" junto ao cronômetro;
  - QR Code com moldura lima;
  - código copia e cola em fonte mono;
  - total em destaque;
  - mensagens de status com marcação lateral.

### Área técnica

- **Laboratório (reparos e reciclagem)**, reescrito com os componentes do reHard:
  - cabeçalho escuro com abas sublinhadas e atalho para a fila de triagem;
  - lista com nível e status coloridos e realce lateral no item selecionado;
  - painel de detalhe fixo ao rolar, com apagamento e destino final em blocos de status;
  - formulários com `.input` e `.label`;
  - ações com hierarquia: "Reparo concluído" em lima, "Reparo inviável" em vermelho;
  - linha do tempo do reparo;
  - histórico em tabela com rótulos legíveis.
- **Fila de triagem**: no celular, número, quantidade de itens e status ficam na mesma linha; marcação lateral ao passar o mouse; estado vazio padronizado.
- **Triagem da doação**: cabeçalho com grade técnica, carregamento e erros padronizados.
- **Menu do painel**: link "Laboratório" visível só para técnicos. A API continua sendo a guarda (RN15).

### Administração

O Django Admin não foi alterado. A apresentação dele depende do tema do próprio Django, e o PR #57 já ajustou os campos de foto. Mudar templates do admin traria risco às regras de somente leitura verificadas em `lab.spec.ts`.

## 3. Componentes compartilhados

Em `frontend/src/components/ui.tsx`:

| Componente | Uso |
| --- | --- |
| `PageHero` | Cabeçalho escuro com grade técnica, link de volta, descrição, ações e conteúdo extra (abas). |
| `Notice` | Caixa de mensagem com tom (`error`, `warning`, `success`, `info`) e marca lateral. O papel ARIA fica com quem usa, para não mudar o que os leitores de tela anunciam. O ícone vem do CSS, fora do texto acessível. |
| `EmptyState` | Estado vazio com moldura tracejada, título e ação opcional. |
| `Loading` | `role="status"` com indicador discreto, mantendo o texto original ("Carregando…"). |
| `Stat` | Indicador numérico para painéis. |
| `StatusPill` | Cores para os status de item: Identificado, Em reparo, Em estoque, No catálogo, Reservado, Vendido, Reciclado. |
| `Button` | Variante `danger`, leve afundamento ao clicar e relevo no botão lima. |

Em `frontend/src/components/site-header.tsx`, o novo `SiteFooter`. Os links do rodapé têm nomes diferentes dos do cabeçalho ("Acessar minha conta", "Cadastrar-se"), para não duplicar nomes acessíveis.

Em `frontend/src/app/globals.css`:
- foco visível global em `lime-dark` (`lime` sobre fundo escuro);
- seleção de texto em lima;
- `scroll-margin` para as âncoras não ficarem sob o cabeçalho fixo;
- respeito a `prefers-reduced-motion`;
- utilitários `.tech-grid`, `.card-interactive`, `.section-title` e `.data-label`.

## 4. Capturas antes e depois

As capturas estão em `docs/ui-ux/antes/` e `docs/ui-ux/depois/`, nas larguras de 390 e 1440 px e com a página inteira. Para gerar de novo, com o ambiente de QA ativo:

```sh
cd frontend
UI_SNAPSHOTS=../docs/ui-ux/depois npm run test:e2e -- ui-snapshots.spec.ts
```

Sem `UI_SNAPSHOTS`, esse arquivo é ignorado, e a suíte normal e a CI não mudam.

| Tela | Antes | Depois |
| --- | --- | --- |
| Home (celular) | ![](ui-ux/antes/home-390.png) | ![](ui-ux/depois/home-390.png) |
| Laboratório | ![](ui-ux/antes/laboratorio-1440.png) | ![](ui-ux/depois/laboratorio-1440.png) |
| Painel (celular) | ![](ui-ux/antes/painel-390.png) | ![](ui-ux/depois/painel-390.png) |
| Fila de triagem (celular) | ![](ui-ux/antes/triagem-fila-390.png) | ![](ui-ux/depois/triagem-fila-390.png) |
| Pedido Pix | ![](ui-ux/antes/pedido-detalhe-1440.png) | ![](ui-ux/depois/pedido-detalhe-1440.png) |
| Catálogo | ![](ui-ux/antes/catalogo-1440.png) | ![](ui-ux/depois/catalogo-1440.png) |

As demais telas (produto, login, cadastro, doações, detalhe e formulário de doação, carteira, compra, pedidos e detalhe da triagem) estão nas mesmas pastas, com o mesmo nome.

## 5. Responsividade

Os testes de layout do PR #57 passaram nas cinco larguras (360, 390, 768, 1024 e 1440 px):
- `layout.spec.ts`: checkout, pedido Pix, fila do laboratório e entrada administrativa;
- grupo "Responsividade e acessibilidade básica" do `donor.spec.ts`: home, catálogo, detalhe, login, cadastro, painel, formulário de doação e carteira, com foco por teclado.

Eles conferem que não há rolagem horizontal e que os controles ficam dentro da tela.

Ajustes de celular feitos nesta revisão:
- os menus público e do painel ficam numa linha com rolagem lateral, e o do painel tem um esmaecimento indicando que continua;
- a fila de triagem ficou mais compacta;
- no laboratório, selecionar um item em tela estreita leva direto ao detalhe, que fica abaixo da lista.

## 6. Suíte E2E e build

| Verificação | Resultado |
| --- | --- |
| ESLint | Sem erros. |
| TypeScript (`tsc --noEmit`, após `next typegen`) | Sem erros. |
| `next build` | Concluído; 18 rotas geradas. |
| Suíte E2E completa (`npm run test:e2e`) | Na última execução completa: 22 aprovados, 1 ignorado (o roteiro de capturas, sem `UI_SNAPSHOTS`) e 1 falha de ambiente. O comando `docker exec` que prepara os dados do comprador estourou o tempo limite de 30 s (`spawnSync docker ETIMEDOUT`); o mesmo teste passou ao rodar de novo. |
| Após o último ajuste (rolagem até o detalhe no laboratório) | `lab.spec.ts` e `layout.spec.ts`: 5 aprovados. |
| Testes Django | Não executados: nenhum arquivo do backend mudou. |

**Ajuste em um teste existente.** Em `donor.spec.ts`, o passo "Home, catálogo e detalhes" passou a esperar a busca entrar na URL (`?q=`) antes de abrir os filtros. O item procurado é o mais recente e já aparece no catálogo sem filtro. Por isso o teste podia clicar em "Filtros" antes de a busca ser aplicada. Quando a URL mudava, o formulário era remontado (`key={urlQuery}`) e o painel se fechava sozinho. A corrida já existia no código original. Com a página nova ela passou a se manifestar com frequência, em 390 e 1440 px. Um teste de diagnóstico registrou a ordem dos eventos (clique em "Filtros" antes da navegação para `?q=`). A verificação funcional continua a mesma e ficou mais rigorosa.

**Rolagem suave descartada.** Cheguei a usar `scroll-behavior: smooth` global, mas removi. O Next.js recomenda não usá-la sem o atributo `data-scroll-behavior`, porque ela anima a rolagem automática das navegações.

**Instabilidades do ambiente observadas**, todas aprovadas ao repetir:
- falhas logo após reiniciar o serviço `web`, enquanto as rotas compilam pela primeira vez (login sem redirecionar em 15 s; teste longo do laboratório passando de 120 s);
- estouro de 30 s no `docker exec` dos dados de QA.

## 7. Limitações e pendências

- **Django Admin**: sem mudanças visuais, pelos motivos da seção 2.
- **Tela de triagem da doação** (`triagem/[id]`), com cerca de 450 linhas: recebeu só a padronização de cabeçalho, carregamento e erros. Reorganizar os formulários de laudo e itens exige mexer em vários seletores do `lab.spec.ts`; fica para um PR próprio.
- **Laboratório**: a tela continua fazendo a própria checagem de função (redireciona quem não é técnico). Unificar com `TechnicianOnly` mudaria o comportamento para não técnicos, que hoje são redirecionados em vez de verem um aviso.
- **Next.js de desenvolvimento no Windows**: o serviço `web` do Compose de QA não percebe mudanças nos arquivos montados. É preciso reiniciá-lo (`docker compose … restart web` ou `npm run qa:up`) antes de capturar ou testar. Isso já estava registrado no relatório do PR #57.
- **Laboratório sem paginação**: a API de itens devolve a lista inteira. Com a base de QA acumulada (mais de 100 itens), a lista fica longa. No desktop ela rola num painel próprio; paginar exige mudar a API, fora do escopo visual.
- **Tempo limite dos testes longos**: o teste do técnico em `lab.spec.ts` fica perto do limite de 120 s quando o servidor de desenvolvimento ainda está compilando. Pode valer subir esse limite só para ele.
- **Estados vazios e carregamentos**: ganharam componentes padronizados, mas não há esqueletos (skeletons) nas listas; o indicador é textual.
