# Interface adaptada do protótipo reHard

A interface usa a paleta verde-lima, preto e papel do `rehard-nextjs.zip`. A tipografia Barlow Condensed, DM Sans e IBM Plex Mono é servida pelo próprio frontend com Fontsource. As imagens de abertura, bancada e acesso e o ícone `rH` vieram do protótipo. Navegação, títulos, botões e indicadores de status compartilham os mesmos componentes.

| Área | Integração |
| --- | --- |
| Início `/` | Página pública com informações de doação e acesso ao formulário e ao acompanhamento. |
| Login e cadastro | Abas de navegação, confirmação de senha no cadastro, consentimento LGPD e autenticação pela API Django. Após o acesso, o usuário volta à rota protegida que tentou abrir quando o destino está dentro do painel. |
| `/painel/` | Perfil da sessão, doações recentes, contagem de registros e saldo da carteira. |
| `/painel/doacoes/nova/` | Formulário em quatro etapas, prévias locais, estimativa e termo da API, revisão e confirmação com o número da doação criada. |
| `/painel/doacoes/` e `/painel/doacoes/<id>/` | Lista com filtro por status, detalhe, histórico e fotos privadas da conta autenticada. |
| `/catalogo/` e `/catalogo/<id>/` | Páginas públicas com os itens disponíveis e os detalhes de cada um, com laudo técnico. [Catálogo (RH-10)](catalogo.md) |
| `/painel/carteira/` | Saldo e extrato de pontos da conta autenticada, com filtro por tipo de movimentação. |

A lista de doações e o extrato são paginados. As APIs de doações e carteira exigem sessão Django e retornam dados apenas da conta autenticada. A estimativa de doação segue a política vigente. O ponto de entrega é configurável em `DONATION_DELIVERY_INSTRUCTIONS` com os dados confirmados pela equipe. [Fluxo de cadastro e API de doações](rh-04-doacoes.md)

A carteira segue o contrato da RH-08. `GET /api/wallet/` consulta o saldo. `GET /api/wallet/transactions/` consulta o extrato paginado e aceita o filtro `kind` para créditos de doação ou débitos já registrados. Para contas sem carteira, a API retorna saldo zero e extrato vazio. [Carteira e pontos](carteira-pontos.md#3-api)

O ZIP também fornece referências de interface para catálogo, pedidos e Pix, laboratório e administração. Esses fluxos requerem integrações próprias de domínio e permissões.
