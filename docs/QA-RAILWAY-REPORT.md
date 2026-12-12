# Relatório de homologação Railway — 12/12/2026

**Ambiente acadêmico com dados fictícios. Não utilizar para pagamentos ou doações reais.**

- URL: https://frontend-homologacao-23749a91.up.railway.app/
- Projeto: [Railway reHard](https://railway.com/project/1c5cff4d-0f73-47bd-8aec-f8b470fed7a1)
- Código homologado: `c2e5d51817abb8890bb2d1b64219a347e0ddbbed`, PR #59 integrado à develop; [CI aprovada](https://github.com/ociprianoLeandro/rehard/actions/runs/48998308275).
- Três serviços, uma réplica por serviço, um volume PostgreSQL e bucket S3 privado. Nenhuma contratação de plano pago.
- Backend: deploy `2917d8c7-2542-4f7b-870f-aa92867b5be1` com healthcheck aprovado, migrations e agendador funcionando.
- Frontend: deploy `6b7b3048-a589-4bd6-b9b1-5c37e231d321` aprovado.

## Evidências de execução

Testes HTTP executados a partir de uma tarefa temporária no próprio ambiente Railway. Não equivalem a um teste de navegador realizado por usuários externos.

| Verificação | Resultado |
| --- | --- |
| Home, API health/ready, catálogo, Django Admin e CSS | HTTP 200 |
| Login, logout, CSRF e cookie de sessão Secure | Aprovado |
| Armazenamento de fotos de doações e itens | Escrita, leitura e exclusão no bucket S3 aprovadas |
| Webhook Asaas sem autenticação | HTTP 403 |
| Catálogo vazio, 60 requisições sequenciais | p95 57 ms |
| Catálogo com um item, 40 requisições, até quatro concorrentes | p95 227 ms |
| Cadastro de doação fictícia com fotografia | HTTP 201 |
| Foto privada do doador e acesso do técnico | HTTP 200 |
| Outro usuário e visitante tentando obter foto privada | HTTP 404 e 403 |
| Recebimento, laudo, triagem e criação de item | Aprovado |
| Crédito de pontos e bloqueio da conclusão duplicada | 400 pontos, segunda tentativa HTTP 400 |
| Publicação pelo administrador e foto do item público | Aprovado; laudo interno não divulgado |
| Reserva com pontos e bloqueio de segunda reserva do item | HTTP 201 e 400 |
| Cancelamento e liberação de reserva | Aprovado |
| Expiração após simulação de prazo vencido | Aprovado; saldo preservado |

Logs das verificações: backend `a18b0e97-389e-49a8-b98a-022a1deced96` (infraestrutura) e `a4aa23d4-14df-4aa7-b5c3-e6849f927949` (fluxo). Dados fictícios: doação #1, item #1 e pedidos #1 (cancelado) e #2 (expirado).

A remoção do volume redundante do backend interrompeu o serviço temporariamente. O teste pré-deploy de leitura pública sofreu timeout; o comando temporário foi retirado e o backend voltou a passar no healthcheck. PostgreSQL e bucket S3 foram preservados. A validação de persistência após a alteração e a restauração de backup devem ser registradas separadamente.

## Contas de demonstração

Foram criadas contas exclusivamente fictícias, sem senhas no Git:

| Perfil | E-mail |
| --- | --- |
| Administrador | demo-admin@rehard.example |
| Técnico | demo-tecnico@rehard.example |
| Doador | demo-doador@rehard.example |
| Comprador | demo-comprador@rehard.example |

As senhas iniciais individuais estão nas variáveis privadas do backend, com prefixo REHARD_DEMO_. O responsável deve trocar as senhas e excluir as variáveis temporárias após recuperá-las. Não compartilhar conta administrativa com visitantes.

## Pendências e limites

- Obter credenciais reais do **ambiente Sandbox** Asaas e validar cobrança, webhook autenticado, duplicidade, expiração e conciliação de pagamento tardio.
- Realizar validação com usuários representativos (80% concluem doação em até três minutos), incluindo acesso externo, dispositivos reais e latência de rede.
- Validar persistência após reinício e restauração isolada de backup do PostgreSQL e do bucket. Disponibilidade de 99% exige monitoramento pelo período definido.
- As medições de desempenho são de uma amostra acadêmica pequena, não uma certificação de capacidade ou SLA.
- A gratuidade depende dos créditos disponíveis; suspensões podem interromper o agendador. Não contratar plano pago sem autorização.
- Manter issues #15, #16 e #17 abertas e não publicar release final em main até os critérios de homologação serem atendidos.
