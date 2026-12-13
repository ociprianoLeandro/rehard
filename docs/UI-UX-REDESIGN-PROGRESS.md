# Reconstrução da experiência do reHard

## Base e preservação

A branch `feat/rehard-product-redesign` parte de `origin/develop` em `ad5ef481634ff4050a3b28f28f6a6874735f302c` (#71). A referência já contém #65–#70, inclusive recuperação de cobrança, intenção persistente para Pix, backup e testes de homologação. A revisão anterior e suas capturas ficaram na branch local `feat/rehard-product-experience` no commit `d0b060b`. Esta branch transfere apenas o trabalho de interface compatível com a base atual.

## Pesquisa e direção

| Direção | Composição | Aplicação |
| --- | --- | --- |
| Oficina editorial | Fotografia de hardware em escala, fundo petróleo, papel quente e ações âmbar. A abertura apresenta a proposta, seguida pelo acervo e pelas etapas de recuperação. | Escolhida por oferecer escala de produto no site público e superfícies claras para leitura e operação no painel. |
| Manual técnico | Página predominantemente branca e azul, com imagens de componentes isolados, legendas e navegação por módulos. | A estrutura de consulta inspirou o laudo e a classificação A–D. Na abertura, dava mais peso às especificações do que à decisão de doar ou explorar. |

- No Chromium, a página do Mac mini e suas especificações mostraram como separar fotografia, proposta e detalhes. O guia de troca da placa-mãe do iFixit mostrou como posicionar instruções perto da operação. [Apple](https://www.apple.com/mac-mini/specs/) · [iFixit](https://www.ifixit.com/Guide/Framework+Laptop+13+Mainboard+Replacement/208496)
- Framework e Back Market serviram à análise textual de categorias, condição e fotografias. Houve restrições de acesso no Chromium nessa rodada. [Framework Marketplace](https://frame.work/marketplace/parts) · [Back Market](https://www.backmarket.com/en-us)
- Stripe Checkout foi aberto no navegador para examinar o resumo de compra e a hierarquia dos campos. [Stripe](https://stripe.com/br/checkout)

## Andamento

| Entrega | Situação |
| --- | --- |
| Reconciliação | Base atualizada e trabalho anterior preservado. |
| Baseline | Compose da revisão de referência separado da branch de desenvolvimento. |
| Design system, identidade e recursos visuais | Direção escolhida. Em produção. |
| Home, catálogo, conta, pedidos, laboratório e administração | Transferência seletiva e reconstrução em andamento. |
| QA, documentação final e pull request | Pendentes de execução nesta base. |

## Próximo checkpoint

Registrar a baseline em Chromium, aplicar a identidade e integrar as áreas preservando os contratos de `ad5ef48`. O aceite humano e a entrega autenticada do webhook no domínio publicado têm evidências próprias.