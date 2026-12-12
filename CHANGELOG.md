# Histórico de mudanças

## Não publicado — preparação da v1.0.0

### Funcionalidades
- Cadastro e login, consentimento de privacidade e autorização por perfil.
- Doações com fotos privadas, acompanhamento, recebimento, triagem, reparo e reciclagem.
- Carteira de pontos, catálogo, publicação, checkout, reserva e Pix Asaas Sandbox.
- Integração de webhook transacional com tratamento de duplicidade e pagamento tardio.

### Qualidade e operação
- Testes Django e Playwright, QA isolado, revisão visual responsiva e correções de regressão.
- Ambiente Railway HTTPS com PostgreSQL persistente e bucket privado.
- Evidências de homologação Sandbox no domínio anterior; revalidação no domínio atual pendente.
- Auditoria Python revelou 42 apontamentos no Pillow 12.3.0; faixa atualizada para 13.x e nova auditoria aprovada. Os testes de regressão da versão final ainda devem passar.
- Melhorias propostas neste PR: retentativas limitadas de QR, feedback de cópia, filtro administrativo de conciliação, metadados e páginas de erro.

### Antes da versão final
- Revalidar webhook no novo domínio, recuperação de cobrança ambígua, backup e restauração isolada, aceite com usuários e revisão cruzada.
- Registrar a CI e os testes da revisão final. Não declarar SLA ou operação comercial.

Consulte [issues](https://github.com/ociprianoLeandro/rehard/issues) e [relatórios](docs/QA-RAILWAY-REPORT.md).
