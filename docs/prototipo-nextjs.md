# Interface adaptada do protótipo reHard

A interface usa a paleta verde-lima, preto e papel do `rehard-nextjs.zip`. A tipografia Barlow Condensed, DM Sans e IBM Plex Mono é servida pelo próprio frontend com Fontsource. As imagens de abertura, bancada e acesso e o ícone `rH` vieram do protótipo. Navegação, títulos, botões e indicadores de status compartilham os mesmos componentes.

| Área | Integração |
| --- | --- |
| Início `/` | Página pública com informações de doação e acesso ao formulário e ao acompanhamento. |
| Login e cadastro | Abas de navegação, confirmação de senha no cadastro, consentimento LGPD e autenticação pela API Django. Após o acesso, o usuário volta à rota protegida que tentou abrir quando o destino está dentro do painel. |
| `/painel/` | Perfil da sessão, doações recentes, contagem de registros e saldo da carteira. |
| `/painel/doacoes/nova/` | Formulário em quatro etapas, prévias locais, estimativa e termo da API, revisão e confirmação com o número da doação criada. |
| `/painel/doacoes/` e `/painel/doacoes/<id>/` | Lista com filtro por status, detalhe, histórico e fotos privadas da conta autenticada. |
| `/painel/carteira/` | Saldo e extrato de pontos da conta autenticada, com filtro por tipo de movimentação. |

A lista de doações e a carteira são paginadas. `GET /api/donations/`, `GET /api/donations/<id>/` e `GET /api/wallet/` exigem sessão Django e retornam dados apenas da conta autenticada. A estimativa de doação segue a política vigente. O ponto de entrega permanece configurável em `DONATION_DELIVERY_INSTRUCTIONS` com os dados confirmados pela equipe. [Fluxo de cadastro e API de doações](rh-04-doacoes.md)

O extrato usa as movimentações já registradas pelo domínio. `GET /api/wallet/` retorna `balance`, `count`, `next_page`, `previous_page` e `results`. Os parâmetros `page` e `kind` permitem navegar e consultar créditos de doação ou débitos já registrados. Para contas sem carteira, a API retorna saldo zero e extrato vazio.

O ZIP também fornece referências de interface para catálogo, pedidos e Pix, laboratório e administração. Esses fluxos requerem integrações próprias de domínio e permissões.
