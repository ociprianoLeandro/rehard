# Histórico de mudanças

## Não publicado — preparação da v1.0.0

### Funcionalidades
- Cadastro e login, consentimento de privacidade e autorização por perfil.
- Doações com fotos privadas, acompanhamento, recebimento, triagem, reparo e reciclagem.
- Carteira de pontos, catálogo, publicação, checkout, reserva e Pix Asaas Sandbox.
- Integração de webhook transacional com tratamento de duplicidade e pagamento tardio.
- Área do administrador em `/gestao/`: visão geral da operação, doações, pedidos e Pix e movimentações de pontos de todos os usuários, publicação de itens com preço e Meu perfil (nome e senha) (RH-18).
- Publicação exige texto público separado do laudo interno (RH-18).
- Removida a faixa de demonstração do topo do site (RH-18).
- Técnico com início e menu só do laboratório (Triagem, Reparos e reciclagem, Catálogo); páginas de doação, carteira e pedidos levam de volta ao laboratório (RH-18, RN15).

### Qualidade e operação
- Testes Django e Playwright, QA isolado, revisão visual responsiva e correções de regressão.
- Ambiente Railway HTTPS com PostgreSQL persistente e bucket privado.
- Evidências de homologação Sandbox no domínio anterior; revalidação no domínio atual pendente.
- Auditoria Python revelou 42 apontamentos no Pillow 12.3.0; faixa atualizada para 13.x e nova auditoria aprovada. Os testes de regressão da versão final ainda devem passar.
- Correção de recuperação de cobrança: intenção persistente antes do POST, bloqueio de tentativas ambíguas e migração conservadora de reservas anteriores ao deploy.
- Backup criptografado e restauração isolada registrados pelo responsável no PR #67.
- Melhorias desta revisão: retentativas limitadas de QR, feedback de cópia, filtro administrativo de conciliação, metadados e páginas de erro.

### Antes da versão final
- Revalidar webhook no novo domínio, validar regressões da recuperação de cobrança ambígua, aceite com usuários e revisão cruzada.
- Registrar a CI e os testes da revisão final. Não declarar SLA ou operação comercial.

Consulte [issues](https://github.com/ociprianoLeandro/rehard/issues) e [relatórios](docs/QA-RAILWAY-REPORT.md).
