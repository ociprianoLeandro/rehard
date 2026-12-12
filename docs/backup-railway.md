# Backup e restauração do Railway (RH-16)

O script `scripts/backup_railway.py` gera uma cópia criptografada do PostgreSQL e das fotos da homologação e testa a restauração em um ambiente descartável. Ele só lê a homologação: não cria proxy público do banco, não usa serviço pago e nunca restaura sobre o ambiente publicado.

> **Situação em 12/12/2026:** backup da homologação exportado e restaurado com sucesso em ambiente isolado. Veja [Evidência](#evidência).

## Pré-requisitos

- Docker em execução, Python 3.12 ou superior e GnuPG (no Windows, o gpg que vem com o Git já serve).
- Acesso ao projeto no Railway, dado por quem o administra.
- Railway CLI instalado e conectado. Na raiz do repositório:

```bash
npm i -g @railway/cli
railway login
railway link          # escolher o projeto e o ambiente de homologação
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519_railway   # se ainda não houver chave
railway ssh keys add  # registrar a chave pública na conta
```

Na primeira vez, abra uma conexão com `railway ssh --service Postgres` para aceitar o servidor `ssh.railway.com` e depois saia com `exit`. Sem isso, o script para com `Host key verification failed`. A impressão digital vista em 12/12/2026 foi `SHA256:+S1xg92FrnHz6pY3bpkmh1OGtWQGNANXilPzlxA7B1g`. A Railway não a publica na página do comando; ela foi comparada com a chave fixada em projetos públicos independentes.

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

## Evidência

### Homologação real

Executado em 12/12/2026, às 20:36 UTC, no ambiente `homologacao`, com PostgreSQL 18. A cópia tem 81 KB e está guardada fora do Railway, com a senha em arquivo separado.

```
[OK] 25 tabelas e 222 linhas com conteúdo igual ao da origem
[OK] 38 chaves estrangeiras validadas
[OK] 1 gatilho(s) do banco preservado(s)
[OK] 2 carteiras conferidas com 3 movimentações e 6 fotos lidas com o mesmo nome e hash
Objetos no bucket: 6, sem registro no banco: 0
Restauração aprovada. O ambiente descartável foi removido.
```

A restauração do banco levou 0,6 s. Depois do teste, a página inicial e `/api/ready/` da homologação responderam HTTP 200. O plano atual permite `railway ssh` no serviço Postgres.

### Cenários de falha

Ensaio local em 12/12/2026, com dados fictícios, PostgreSQL 17, um emulador de S3 e o Railway CLI simulado:

| Cenário | Resultado |
| --- | --- |
| Cópia alterada | Recusada pelo SHA-256; com o hash recalculado, recusada pelo gpg |
| Senha errada | Recusada |
| Tabela e foto diferentes da origem | Apontadas como `FALHA` |
| Foto registrada no banco e ausente no bucket | Exportação interrompida, sem gerar cópia |
| Banco inacessível | Exportação interrompida, sem gerar cópia |

Nenhum contêiner, rede ou arquivo temporário sobrou depois dos testes.

Referências: https://docs.railway.com/cli/ssh ; https://docs.railway.com/storage-buckets ; https://docs.railway.com/volumes/backups .
