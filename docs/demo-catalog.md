# Catálogo demonstrativo reproduzível (RH-17)

O comando não é executado automaticamente. Prepara 20 itens publicados, um ou dois em cada uma das 11 categorias, com as classes A, B e C. Cria também 23 doações em estados variados, um item C ainda em reparo e um D reciclado. Os itens C do catálogo passam pelo reparo antes da publicação. Usa os serviços de triagem, roteamento, crédito e publicação, preços da política vigente e histórico de status. Não cria pedido, pagamento, conta acessível nem altera registros anteriores.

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

O comando recusa execução fora de DEBUG ou do ambiente Railway homologacao explicitamente confirmado. Não execute em produção. A segunda execução preserva as doações já existentes, inclusive itens que tenham sido reservados ou vendidos. Cada doação é reconhecida pelo código `DEMO-RH17-NN`, então rodar a versão nova onde a anterior já rodou cria só os itens que faltam. Não apagar dados para tentar repovoar. As três contas de autoria de fixture possuem senha inutilizável e são inativas; não são contas para login ou para acesso administrativo.

## Itens e fotos

Os itens aparecem como produtos comuns: nome, descrição e laudo público não trazem rótulo de demonstração. O site é apresentado como em uso real e não exibe mais a faixa "Ambiente acadêmico de demonstração" (RH-18, #75). Os exemplos continuam identificáveis pela equipe: o código `DEMO-RH17-NN` fica nos registros internos da doação e do item, visíveis na área do administrador e no Django Admin.

As fotos ficam em `backend/core/demo_photos/`. São fotos de equipamentos parecidos, com licença livre, e não dos itens cadastrados, que são fictícios. Origem, autor, licença e alteração de cada uma estão em [CREDITOS.md](../backend/core/demo_photos/CREDITOS.md). Toda descrição pública termina com "Foto ilustrativa" e, quando a licença exige, com autor e licença. Na foto do HD de 3,5 pol., o número de série foi desfocado. Para trocar uma foto, use outra com licença livre e atualize o arquivo de créditos; o teste confere os dois.

Para uso real, os itens precisam vir de equipamentos avaliados pelo fluxo normal do laboratório.

## Verificação

- 20 itens publicados nas 11 categorias, com as classes A, B e C; 23 doações; crédito registrado uma vez por conclusão.
- O item C em reparo e o D reciclado não aparecem no catálogo.
- As imagens públicas estão acessíveis somente pela API do catálogo.
- Nenhuma cobrança ou alteração de carteira existente.
- Reexecução não duplica registros.
- O Playwright roda em ambiente isolado e, com UI_SNAPSHOTS, exporta capturas como artefato GitHub Actions. Capturas não constituem teste de usabilidade humano.

Não publicar senhas ou backups. Registrar a execução autorizada real e as limitações na issue #64.
