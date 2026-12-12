# Backup e restauração do Railway (RH-16)

O script `scripts/backup_railway.py` gera uma cópia criptografada do PostgreSQL e das fotos da homologação e testa a restauração em um ambiente descartável. Ele só lê a homologação: não cria proxy público do banco, não usa serviço pago e nunca restaura sobre o ambiente publicado.

> **Situação em 12/12/2026:** ferramenta testada em ensaio local com dados fictícios. A exportação real do Railway **ainda não foi executada**. Veja [Pendência](#pendência).

## Pré-requisitos

- Docker em execução, Python 3.12 ou superior e GnuPG (no Windows, o gpg que vem com o Git já serve).
- Acesso ao projeto no Railway, dado por quem o administra.
- Railway CLI instalado e conectado. Na raiz do repositório:

```bash
npm i -g @railway/cli
railway login
railway link          # escolher o projeto e o ambiente de homologação
railway ssh keys add  # registrar a chave SSH, se ainda não houver uma
```

## Exportar

```bash
python scripts/backup_railway.py exportar --destino backups
```

O gpg pede uma senha para a cópia. Use uma senha longa e guarde-a em um gerenciador de senhas: **sem ela, a cópia não abre**. Para não digitar, use `--arquivo-senha ARQUIVO`, com o arquivo fora do repositório e pelo menos 16 caracteres.

Se os serviços tiverem outro nome ou ambiente, informe `--servico-banco`, `--servico-backend` e `--ambiente`.

O resultado são dois arquivos. A pasta `backups/` é ignorada pelo Git.

| Arquivo | Conteúdo |
| --- | --- |
| `rehard-railway-DATA.tar.gpg` | Dump do banco, fotos, manifesto com totais e hashes e `SHA256SUMS`, tudo em AES-256 |
| `rehard-railway-DATA.tar.gpg.sha256` | Hash da cópia criptografada |

Guarde os dois juntos, fora do Railway, com acesso restrito. Não anexe a cópia em issue, PR ou chat. Apague cópias antigas quando não forem mais necessárias.

## Testar a restauração

```bash
python scripts/backup_railway.py restaurar backups/rehard-railway-DATA.tar.gpg
```

O comando sobe um PostgreSQL da mesma versão em uma rede Docker sem acesso à internet, restaura a cópia, confere e remove tudo no final, mesmo em caso de erro. Ele verifica:

- o SHA-256 da cópia e de cada arquivo dentro dela;
- quantidade de linhas e hash do conteúdo de cada tabela, iguais aos da origem;
- chaves estrangeiras e o gatilho que torna o extrato imutável;
- saldo de cada carteira contra o extrato;
- cada foto registrada no banco: existe, abre como imagem e tem o mesmo hash.

Qualquer diferença aparece como `FALHA` e o comando termina com código 1. A saída tem só totais e identificadores numéricos, então pode ser usada como evidência.

## Como funciona

- O `pg_dump` roda dentro do serviço Postgres, por `railway ssh`. O dump e o manifesto usam o mesmo snapshot do banco, então correspondem mesmo com o sistema em uso.
- As fotos são lidas do bucket por um contêiner local. O `railway run` injeta as credenciais, que não aparecem no comando nem são gravadas.
- Os arquivos abertos ficam em uma pasta temporária, apagada ao final.

## Limites

- As sessões de login ficam fora da cópia: depois de uma restauração real, todos entram de novo.
- As variáveis e os segredos do Railway não são copiados. Guarde-os separadamente.
- A cópia é manual. Não há agendamento nem retenção automática.
- O comando `restaurar` só testa a cópia. Recuperar a homologação de verdade exige decisão da equipe e um banco novo, nunca o atual.

## Evidência do ensaio local

Em 12/12/2026, com dados fictícios, PostgreSQL 17, um emulador de S3 e o Railway CLI simulado:

| Cenário | Resultado |
| --- | --- |
| Exportar e restaurar | 25 tabelas, 204 linhas, 38 chaves estrangeiras, 1 gatilho, 7 movimentações e 7 fotos conferidos |
| Cópia alterada | Recusada pelo SHA-256; com o hash recalculado, recusada pelo gpg |
| Senha errada | Recusada |
| Tabela e foto diferentes da origem | Apontadas como `FALHA` |
| Foto registrada no banco e ausente no bucket | Exportação interrompida, sem gerar cópia |
| Banco inacessível | Exportação interrompida, sem gerar cópia |

Nenhum contêiner, rede ou arquivo temporário sobrou depois dos testes.

## Pendência

Falta executar `exportar` e `restaurar` com a homologação real. O que impede hoje é o acesso: a exportação precisa de alguém com permissão no projeto do Railway e com o CLI conectado. Também falta confirmar dois pontos que a documentação do Railway não informa: se o plano atual permite `railway ssh` no serviço Postgres e se as variáveis `POSTGRES_*` ficam disponíveis nessa sessão. Se não ficarem, o script para com `unbound variable`, sem gerar cópia.

Alternativas, sem custo e sem expor o banco:

1. Quem administra o projeto executa os dois comandos acima e registra a saída.
2. Se o `railway ssh` não estiver disponível no plano, registrar aqui a mensagem exata e usar o backup de volume do painel, se o plano oferecer. Esse backup cobre só o banco: as fotos do bucket continuam dependendo da exportação.

Depois da execução real, registrar data, totais e resultado nesta página e na issue, sem anexar a cópia.

Referências: https://docs.railway.com/cli/ssh ; https://docs.railway.com/storage-buckets ; https://docs.railway.com/volumes/backups .
