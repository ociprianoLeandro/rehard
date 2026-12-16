# Checklist de aceite e release v1.0.0

**Escopo:** versão acadêmica de homologação, com dados fictícios e Asaas Sandbox. Não autoriza transações comerciais.

## Antes do merge final

| Frente | Evidência exigida | Responsáveis |
| --- | --- | --- |
| Documentação | PR consolidado sucessor do #61, links para o domínio atual e CI aprovada | Equipe |
| Acabamento | PR #70 integrado; CI e auditorias aprovadas; capturas da próxima revisão em artefato de QA | Equipe |
| Pix | #70 integrou proteção e regressões; #62: confirmação real Sandbox pelo novo webhook e smoke do deploy | Ryan |
| Recuperação | #63/#67: backup protegido, manifesto e restauração isolada registrados pelo responsável | Luiz |
| Aceite | #64: catálogo fictício, teste humano, desempenho e acessibilidade | Ryan e Luiz |
| Segurança | Conferir segredo/credenciais fora do Git, fotos privadas, HTTPS, CSRF, dependências e permissões | Equipe |

Não marque uma linha como aprovada sem evidência. Não feche #15, #16 e #17 até seus critérios estarem atendidos. Registrar riscos remanescentes no relatório de homologação, inclusive estorno manual, limites do Railway e disponibilidade mensal não comprovada.

## Dados de demonstração

O comando [seed_demo_catalog](demo-catalog.md) cria apenas cenários fictícios mediante execução explícita; não roda no startup, não cria cobranças e não altera usuários ou registros existentes. As fotos têm licença livre e mostram equipamentos parecidos, não os itens fictícios; os créditos estão em `backend/core/demo_photos/CREDITOS.md`. Confira o catálogo e a lista de doações antes de iniciar o teste humano.

## Roteiro de aceite com pessoas

Use equipamento e fotografia fictícios. Não registrar nome, e-mail real ou outras informações pessoais de participantes. Entregar a tarefa "registre uma doação de equipamento" sem guiar durante a execução. Cronometrar do início do formulário à confirmação. Registrar navegador, tipo de dispositivo, sucesso, duração e dificuldades. Meta: quatro de cinco pessoas concluem em até 180 s.

| Participante anônimo | Dispositivo/navegador | Tempo (s) | Sucesso | Observações |
| --- | --- | --- | --- | --- |
| P1 | | | | |
| P2 | | | | |
| P3 | | | | |
| P4 | | | | |
| P5 | | | | |

Resultado: ___/5 em até 180 s. Medições não realizadas devem permanecer em branco.

### Smoke test online

- Home e catálogo em desktop e celular; GET /api/health/ e /api/ready/ retornam 200.
- Login de conta fictícia, sessão, logout e rejeição de ação de outro perfil.
- Cadastro de doação, upload e acesso privado; recepção, triagem, laudo, crédito e publicação.
- Reserva, QR Sandbox, simulação de recebimento pelo painel Asaas, pedido PAID, item SOLD, débito único.
- Cancelamento, expiração e webhook duplicado em cenário isolado. Não enviar dinheiro real.
- Administração: localizar pagamentos tardios sem modificar diretamente seus estados.
- Persistência e recuperação em ambiente separado.
- Catálogo: registrar tamanho da amostra, concorrência, origem, p95 e falhas. Não extrapolar para SLA.

## Release

1. Revisar todos os PRs, resolver conflitos e integrar na develop após checks verdes.
2. Abrir PR develop → main com resumo, evidências e limitações. Revisar o diff completo.
3. Confirmar CI na main e o deploy dos serviços a partir da revisão aprovada. Não alterar a origem do Railway até validar o commit escolhido.
4. Criar tag anotada v1.0.0 no commit da main aprovado e publicar GitHub Release, usando o CHANGELOG e os relatórios. Se algum critério acadêmico permanecer aberto, usar uma versão candidata explicitamente identificada, sem alegar aceite final.
5. Registrar links de release, commit, CI e URL https://rehard-lab.up.railway.app/ nas issues. Confirmar smoke test e documentar como reverter para o último commit saudável.

O site permanece um ambiente de demonstração; nenhuma compra ou doação real deve ser realizada.
