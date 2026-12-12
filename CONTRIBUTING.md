# Contribuindo com o reHard

## Fluxo

1. Consulte a issue e alinhe escopo e dependências.
2. Crie uma branch a partir de develop (por exemplo, feat/RH-15-pix-recovery).
3. Faça commits pequenos, com descrição clara.
4. Execute testes relevantes e verifique migrations, lint e build.
5. Abra PR para develop, vincule a issue e descreva mudanças, riscos, testes e evidências.
6. Solicite revisão de outra pessoa. Não faça merge com CI falhando nem marque critérios não demonstrados como concluídos.

## Ambiente

Siga o [README](README.md). Use dados fictícios, Docker Compose local e ambiente QA isolado. Nunca execute seed_dev no Railway nem use credenciais comerciais.

## Regras

- Não altere estados financeiros, estoque ou saldo diretamente para simular sucesso.
- Alterações nas regras de negócio exigem testes negativos e de concorrência quando aplicável.
- Novas migrations devem funcionar em banco vazio e em atualização.
- Mantenha a identidade visual, acessibilidade, linguagem pt-BR e responsividade.
- Não adicione segredos, dumps, fotos privadas ou artefatos com informações sensíveis ao Git.
- Atualize documentação e evidências; declare limites dos testes.

## Entrega

A main recebe versões revisadas. Use versionamento semântico e mantenha o [CHANGELOG](CHANGELOG.md). Uma release de homologação não significa autorização para comercialização.
