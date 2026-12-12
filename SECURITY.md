# Segurança do reHard

O reHard é um projeto acadêmico em homologação. Não é um serviço financeiro nem está aprovado para operação comercial.

## Reportar vulnerabilidades

Não publique credenciais, dados de usuários, códigos Pix ou detalhes exploráveis em issues públicas. Comunique uma pessoa mantenedora pelo canal privado já estabelecido pela equipe. Inclua versão/commit, ambiente, passos mínimos de reprodução, impacto e evidências sanitizadas. Não teste com dados de terceiros nem com pagamentos reais.

## Controles

- Autorização por perfil e titularidade no backend, sessões e CSRF.
- Fotos privadas servidas exclusivamente por rotas autorizadas; bucket sem URLs públicas.
- Segredos exclusivamente em variáveis do ambiente, nunca em Git ou frontend.
- Pagamentos exclusivamente no Asaas Sandbox, webhook autenticado, validação de referência e valor, transações e proteção contra repetição.
- Movimentações de pontos imutáveis; operações críticas auditáveis.

## Operação

Revise permissões, dependências, logs, credenciais de demonstração e backups antes da entrega. Revogue chaves comprometidas no provedor e rotacione os segredos afetados. Não exponha banco de dados nem bucket para facilitar testes. Pagamentos tardios exigem conciliação manual; não realizar operações financeiras reais.

Acompanhe as limitações e evidências em [homologação](docs/QA-RAILWAY-REPORT.md) e [deploy](docs/deploy-railway.md).
