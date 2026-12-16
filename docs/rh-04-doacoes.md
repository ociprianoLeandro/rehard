# RH-04 Cadastro de doações em João Pessoa

No painel, **Registrar doação** abre `/painel/doacoes/nova/`. O cadastro tem quatro etapas: equipamento, defeito e fotos, estimativa e termo, e revisão. As prévias das fotos usam os arquivos selecionados no navegador até a confirmação. A confirmação mostra o número da doação, o status **Cadastrada** e o link para o detalhe. Em **Minhas doações**, o doador consulta seus registros, acompanha o histórico e baixa as fotos associadas.

## Estimativa, aceite e recebimento

A estimativa usa a regra aprovada na RH-02. O Django consulta a política e a referência vigentes e simula o aproveitamento do equipamento inteiro no nível B. Com os valores iniciais, o preço sugerido equivale a 50% da referência. Após arredondar esse preço para o real mais próximo, a estimativa soma 50 pontos base a 1 ponto por real. Um notebook com referência de R$ 800 tem estimativa de 450 pontos. O servidor recalcula e grava a estimativa quando registra a doação. A triagem determina os pontos finais. [Política de pontos e categorias iniciais](modelo-dados.md#9-decisões-de-modelagem)

O aceite exige marcar a caixa do termo. A API valida a versão apresentada e grava `terms_version` e `terms_accepted_at` com a data e hora do servidor. Ao publicar uma revisão do termo, atualize também `DONATION_TERMS_VERSION`. O cadastro cria a primeira entrada do histórico com o status `REGISTERED` (**Cadastrada**). A propriedade é transferida no recebimento físico, quando o fluxo de recebimento registra a data e a pessoa responsável.

## API e fotos

As rotas usam a sessão do Django. Envie também `X-CSRFToken` no `POST`. [Autenticação e sessão](autenticacao.md)

| Método e rota | Comportamento |
| --- | --- |
| `GET /api/donations/registration/` | Retorna categorias ativas com estimativas, versão e texto do termo, instruções de entrega e limites das fotos. Uma categoria sem referência ou sem política vigente tem estimativa `null`. |
| `GET /api/donations/` | Lista paginada das doações da sessão, ordenada da mais recente para a mais antiga. Aceita o filtro `status`. |
| `POST /api/donations/` | Recebe `multipart/form-data` e responde `201` com a doação, o status, a estimativa, os dados do aceite e os endereços privados das fotos. |
| `GET /api/donations/<donation_id>/` | Consulta a doação do usuário autenticado, incluindo histórico de status, fotos e instruções de entrega para doações cadastradas. |
| `POST /api/donations/<donation_id>/cancel/` | Cancela a doação do usuário autenticado enquanto ela está **Cadastrada** e devolve o detalhe atualizado. Doação já recebida, em triagem, finalizada ou já cancelada recebe `400` sem alteração. Doação de outra conta recebe `404`. |
| `GET /api/donations/<donation_id>/photos/<photo_id>/` | Entrega o arquivo ao doador autenticado como download. Uma conta diferente recebe `404` e uma requisição sem sessão recebe `403`. |

No `POST`, envie `category` (ID), `description`, `reported_defect`, `terms_accepted=true`, `terms_version` e um campo `photos` para cada arquivo. A descrição e o defeito têm até 2.000 caracteres cada. `declared_condition` é opcional e aceita até 255 caracteres. A API define o doador, a estimativa, a data do aceite e o status a partir da sessão e dos dados do servidor. Campos inválidos, termos desatualizados ou categoria sem estimativa resultam em `400`.

São aceitas de uma a cinco fotos JPEG (`.jpg`, `.jpeg`), PNG ou WebP, com até 5 MiB e 24 megapixels por foto. O servidor verifica a extensão, o formato real e se o arquivo pode ser lido como imagem. Os arquivos ficam em armazenamento privado e são associados à mesma transação que cria a doação e o primeiro registro histórico. Se uma gravação falhar, a API responde `503`, reverte o cadastro e limpa os arquivos daquela tentativa. A área administrativa mostra o nome do arquivo armazenado.

## Cancelamento

O doador pode cancelar a própria doação enquanto ela está **Cadastrada**, pelo botão **Cancelar doação** no detalhe, que pede confirmação. A partir do recebimento físico a propriedade é do reHard e o cancelamento é recusado (RN03, RN04). O cancelamento usa `Donation.change_status()`, que trava a linha: se o laboratório registrar o recebimento ao mesmo tempo, só uma das operações vence. O histórico grava a transição, a data e o autor.

## Configuração do ambiente

- Defina `DONATION_DELIVERY_INSTRUCTIONS` no ambiente da API com o ponto de entrega, endereço e horários confirmados pelo laboratório. A instrução padrão orienta o doador a combinar o local e o horário com a equipe antes de se deslocar em João Pessoa (PB).
- Use `DONATION_PHOTO_ROOT` para definir o diretório privado de fotos. O caminho padrão é `backend/private_media/`, dentro da montagem persistente do backend no Compose. Em outros ambientes, monte um volume persistente acessível para leitura e escrita pela API e fora das rotas de arquivos públicos.
- A migração `donations.0002_private_donation_photos` preserva os registros e as chaves dos arquivos. A API também lê fotos antigas em `MEDIA_ROOT/donations/` após verificar a sessão e o doador. Mantenha esse caminho fora de qualquer publicação estática ou mova os arquivos existentes para `DONATION_PHOTO_ROOT/donations/`, preservando a estrutura de pastas.
- O Next.js usa `API_INTERNAL_URL` para encaminhar `/api/` ao Django. O padrão do Compose é `http://api:8000`. O proxy aceita corpos de até 27 MiB para acomodar cinco fotos e o restante do formulário. Se houver um proxy na frente do Next.js, configure nele um limite compatível.
- O frontend compila os estilos Tailwind pelo PostCSS. A configuração gera as classes responsivas usadas no formulário e as classes que as telas existentes já declaram.

## Como validar

Com o `.env` configurado a partir de `.env.example`, inicie os serviços e aplique as migrações.

```bash
docker compose up -d --build
docker compose exec api python manage.py migrate
```

Execute as verificações do backend e do frontend.

```bash
docker compose run --rm api python manage.py check
docker compose run --rm api python manage.py makemigrations --check --dry-run
docker compose run --rm api python manage.py test
cd frontend
npm ci
npm run lint
npm run build
```

1. Entre com uma conta comum e abra **Registrar doação**. Em uma tela de 360 px, todos os campos e botões devem caber sem rolagem horizontal.
2. Selecione **Notebook** e descreva o equipamento. Na etapa de fotos, tente anexar um arquivo de tipo inválido e depois anexe uma foto válida. Confira a prévia.
3. Com as referências iniciais, confira os 450 pontos estimados e as instruções de entrega. Tente avançar sem marcar o termo. Em seguida, aceite o termo, revise os dados e confirme.
4. Abra o detalhe e confira o status **Cadastrada**, a linha do tempo e o download privado da foto. Tente abrir o detalhe e a foto em sessões de outro usuário e sem autenticação.
