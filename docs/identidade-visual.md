# Identidade visual do reHard

A direção Oficina editorial combina fotografia de hardware em escala, superfícies claras para operação e uma assinatura gráfica de circulação. Em páginas de tarefa, o foco permanece na ação, no estado e nos dados fornecidos pela aplicação.

| Uso | Sistema |
| --- | --- |
| Base | Petróleo `#102b2e`, papel quente `#f7f6f1`, branco para superfícies de trabalho e bordas discretas. |
| Ação | Âmbar `#ffc184` para iniciar ou confirmar. Ações secundárias usam contorno. Ações destrutivas usam vermelho e confirmação quando pertinente. |
| Estados | Menta em confirmações, azul em identificação, âmbar em atenção e vermelho em falhas. O texto identifica cada estado. |
| Tipografia | Space Grotesk nos títulos, Instrument Sans em leitura e formulário, IBM Plex Mono em códigos e valores técnicos. As famílias são distribuídas localmente pelo Fontsource sob SIL Open Font License. |
| Espaçamento e grid | Escala Tailwind de 4 px, contêiner de até 1280 px, ação de pelo menos 44 px nos botões compartilhados, barra lateral a partir de 1024 px. |
| Interação | Foco visível, atalho para o conteúdo, respeito ao movimento reduzido e confirmação nativa com retorno do foco. Formulários usam rótulos persistentes, validação contextual e feedback de envio. |

Os tokens estão em `frontend/src/app/globals.css`. Botões, títulos, paginação, indicadores e estados de carregamento usam `frontend/src/components/ui.tsx`. A seleção de fotos é compartilhada entre a doação e a triagem. A administração usa os mesmos papéis de cor no tema Django.

## Recursos

| Arquivo | Origem e uso |
| --- | --- |
| `frontend/public/art/circulation.webp` | ImageGen integrado. Composição editorial de um computador compacto sem marca, placa-mãe, memória e gabinete desmontado em superfície petróleo, luz de recorte âmbar, espaço negativo à esquerda. Ilustração institucional gerada para a abertura. |
| `frontend/public/art/workbench.webp` | ImageGen integrado. Cena de mãos instalando memória numa bancada de recuperação, computador aberto sobre manta antiestática, sem marcas, números de série ou rostos. Ilustração institucional da recuperação. |
| `frontend/src/app/opengraph-image.jpg` | Composição local de texto com a imagem de abertura. JPEG de 1200 × 630 para compartilhamento. |
| `frontend/src/app/icon.svg` | Símbolo vetorial original de dois movimentos de retorno, desenhado para o reHard. |
| Imagens de produtos demonstrativos | Ilustrações programáticas já fornecidas por `seed_demo_catalog`. Identificadas no anúncio como demonstração. [Dados demonstrativos](demo-catalog.md) |

As imagens institucionais foram produzidas sem fotos ou logotipos de terceiros e são servidas localmente. Elas aparecem identificadas como ilustrações. Produtos e doações continuam usando os arquivos dos próprios registros, servidos pelos mecanismos existentes de privacidade e publicação.
