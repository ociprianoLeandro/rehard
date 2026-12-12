# Catálogo demonstrativo reproduzível (RH-17)

O comando não é executado automaticamente. Prepara 12 itens A/B publicáveis com especificações fictícias, 15 doações em estados variados, um item C em reparo e um D reciclado. Usa os serviços de triagem, roteamento, crédito e publicação, preços da política vigente e histórico de status. Não cria pedido, pagamento, conta acessível nem altera registros anteriores.

## Prévia sem gravação

```sh
docker compose exec api python manage.py seed_demo_catalog
```

## Desenvolvimento local

```sh
docker compose exec api python manage.py seed_demo_catalog --apply
```

## Homologação Railway

Somente após CI e revisão, em terminal autorizado do backend **do ambiente homologacao**:

```sh
python manage.py seed_demo_catalog
python manage.py seed_demo_catalog --apply --homologacao
```

O comando recusa execução fora de DEBUG ou do ambiente Railway homologacao explicitamente confirmado. Não execute em produção. A segunda execução preserva as doações já existentes, inclusive itens que tenham sido reservados ou vendidos. Não apagar dados para tentar repovoar. As três contas de autoria de fixture possuem senha inutilizável e são inativas; não são contas para login ou para acesso administrativo.

## Imagens

São ilustrações originais geradas programaticamente com Pillow, identificadas no próprio arquivo e na descrição/laudo público como **demonstração, não foto de equipamento real**. Nenhuma foto privada anterior é reutilizada. Não confundir com a direção de arte da reformulação visual nem com laudos/inspeções físicas. Para utilização real, substituir cenários fictícios por registros de equipamentos efetivamente avaliados via fluxo normal.

## Verificação

- 12 itens novos A/B, 15 doações, crédito registrado uma vez por conclusão.
- Um item C e um D não aparecem como publicáveis.
- As imagens públicas estão acessíveis somente pela API do catálogo.
- Nenhuma cobrança ou alteração de carteira existente.
- Reexecução não duplica registros.
- O Playwright roda em ambiente isolado e, com UI_SNAPSHOTS, exporta capturas como artefato GitHub Actions. Capturas não constituem teste de usabilidade humano.

Não publicar senhas ou backups. Registrar a execução autorizada real e as limitações na issue #64.
