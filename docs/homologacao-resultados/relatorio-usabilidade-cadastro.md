# Relatório: teste de cadastro de doação com usuários representativos (RH-13)

> **Status: NÃO EXECUTADO.** Este arquivo é o modelo para registrar a sessão. Todos os campos `a preencher` dependem de pessoas reais usando o sistema. Nenhum número aqui foi medido. Não preencha com estimativas.

**Meta:** pelo menos 4 de 5 participantes concluem o cadastro de doação em até 180 s, sem ajuda.
Protocolo completo em [`../homologacao.md`](../homologacao.md), seção 4. Este relatório não deve conter nome, e-mail, telefone, foto do rosto nem captura de tela com dados pessoais.

## Antes de começar

- [ ] Ambiente publicado de homologação, com contas de doador **fictícias** (uma por participante).
- [ ] Equipamento e fotos fictícios para a tarefa. Nada de dados reais de doadores.
- [ ] Ninguém da equipe de desenvolvimento participa como testador.
- [ ] Consentimento verbal para anotar tempo e observações, sem identificação.
- [ ] Hash do commit testado e se a correção de alvos de toque (`homologacao.md`, 3.3) já estava publicada.

## Identificação da rodada

| Campo | Valor |
|---|---|
| Data | a preencher |
| Commit / ambiente | a preencher |
| Quem facilitou e quem cronometrou | a preencher |
| Latência externa (rede e região de quem testou) | a preencher |

## Tarefa entregue em cartão

> Você tem um notebook antigo que não liga mais e a tela está trincada. Faça login com os dados do cartão e doe o notebook pelo site. Tire as fotos que o formulário pedir.

Cronômetro: do início do formulário até a confirmação com o número da doação. Sem orientação durante a tarefa. Se a pessoa pedir ajuda, registre e **não conta como sucesso**. Interromper em 5 min.

## Registro por participante

Copie as mesmas linhas para `scripts/homologacao/registro_cadastro_doacao.csv` (colunas: `participante, perfil, faixa_etaria, experiencia_digital, dispositivo, largura_tela_px, duracao_s, concluiu, ajuda_do_facilitador, erros_de_validacao, observacoes`).

| Cód. | Perfil | Dispositivo e navegador | Largura (px) | Duração (s) | Concluiu | Ajuda | Erros de validação | Onde hesitou ou errou |
|---|---|---|---:|---:|:---:|:---:|---:|---|
| P01 | a preencher | | | | | | | |
| P02 | | | | | | | | |
| P03 | | | | | | | | |
| P04 | | | | | | | | |
| P05 | | | | | | | | |

Cobertura mínima: pelo menos 1 participante em desktop e pelo menos 2 em celular (largura em torno de 360 px).

## Resultado

```bash
python3 scripts/homologacao/calcular_meta_cadastro.py scripts/homologacao/registro_cadastro_doacao.csv --minimo 5
```

| Campo | Valor |
|---|---|
| Sucessos / total (concluiu, sem ajuda, ≤ 180 s) | a preencher |
| Mediana e maior tempo | a preencher |
| Meta atendida (≥ 4 de 5)? | a preencher |
| Principais pontos de atrito | a preencher |
| Correções ou melhorias decorrentes | a preencher |

Com 5 pessoas o resultado indica viabilidade, não prova estatística.

## Verificação de exposição de credenciais

Conferir durante e depois da sessão (critério de aceite "não expõe senhas, secrets ou fotos privadas"):

- [ ] Nenhuma chave, token ou credencial aparece nas telas percorridas pelos participantes.
- [ ] Nenhuma chave ou senha aparece no console do navegador nem nas respostas da API (aba Rede) durante o cadastro.
- [ ] Os logs do servidor da sessão não contêm senha, `DJANGO_SECRET_KEY` nem chaves do provedor de pagamento.
- [ ] As fotos enviadas só abrem logado como o dono ou como técnico; a URL direta, sem sessão, é negada.
- [ ] Doações e contas de teste removidas ao final.

Responsável e data da conferência: a preencher.
