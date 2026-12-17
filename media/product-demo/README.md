# Vídeo de apresentação do reHard

Demonstração de 72 segundos em português, com a aplicação real em Chromium. A edição segue o percurso de um equipamento da doação à revenda, passando pela triagem, pela carteira de pontos e pela gestão. O filme usa a grade, a paleta e as fontes do reHard, com cortes sincronizados à trilha instrumental original **Circuito**.

## Arquivos

| Caminho | Conteúdo |
| --- | --- |
| `export/rehard.mp4` | Vídeo horizontal, 1920 × 1080, H.264 a 60 fps, áudio AAC |
| `export/rehard-linkedin.mp4` | Composição 4:5 para LinkedIn, 1080 × 1350, H.264 a 60 fps, áudio AAC |
| `export/rehard-thumbnail.png` | Capa horizontal para o vídeo |
| `recordings/raw/` | Quadros JPEG originais do Chromium, tempos e tomadas por cena |
| `public/captures/` | Clipes montados a partir das tomadas, usados pelo Remotion |
| `src/` | Composições, identidade visual, títulos e definição das cenas |
| `qa-evidence/` | Quadros e metadados para revisão dos arquivos exportados |

## Produção local

Instale Git, Node.js 24, Docker com Compose v2, `tar`, `ffmpeg` e `ffprobe`. Deixe as portas locais 3000 e 8000 disponíveis. A partir da raiz do repositório, execute:

```sh
npm --prefix frontend ci
cd frontend
npx playwright install chromium
cd ../media/product-demo
npm ci
node environment/run.mjs up
npm run capture
npm run audio
npm run render
node quality/check.mjs
```

No Windows, use `npm.cmd` e `npx.cmd` se o PowerShell bloquear os scripts `.ps1`. Se os binários estiverem fora do `PATH`, configure `FFMPEG_PATH` e `FFPROBE_PATH` com seus caminhos absolutos.

Na estação de produção, os binários auxiliares foram instalados no diretório ignorado `.qa/tools`. A partir de `media/product-demo`, é possível reutilizá-los nesta sessão do PowerShell.

```powershell
$env:FFMPEG_PATH = (Resolve-Path '.qa/tools/node_modules/ffmpeg-static/ffmpeg.exe').Path
$env:FFPROBE_PATH = (Resolve-Path '.qa/tools/node_modules/ffprobe-static/bin/win32/x64/ffprobe.exe').Path
```

O comando `up` extrai os arquivos rastreados da `main` local em `.qa/repo` e usa o Compose de QA do próprio projeto, com PostgreSQL e armazenamento privados dedicados. A revisão escolhida fica registrada em `.qa/source-commit`. O ambiente aplica as migrations, carrega os 20 anúncios do catálogo demonstrativo e acrescenta ao conjunto a segunda imagem da RX 5600 XT e um histórico fictício para a gestão. A cena Pix executa a reserva, a geração do QR e a confirmação por webhook na aplicação local. O servidor de QA substitui as chamadas externas ao Asaas por respostas do simulador já existente.

## Regravação e edição

```sh
npm run capture -- --scene 06-catalog
npm run capture -- --scene 09-desktop --scene 09-mobile
npm run studio
npm run render:wide
npm run render:linkedin
npm run render:thumbnail
```

Selecione uma cena para substituir seus clipes e manter as outras gravações. A lista de nomes está em `capture/record.mts`. As cenas que dependem de doação, triagem ou pontos executam a preparação das etapas anteriores. Regrave `03-donation`, `04-lab`, `05-wallet` e `08-admin` juntas para manter o mesmo identificador de doação nas quatro cenas.

Para comprar a mesma Radeon novamente, recrie o banco de gravação com `node environment/run.mjs down` e `node environment/run.mjs up`. A compra deixa esse exemplar vendido. O `down` remove o banco de QA e os volumes da cópia de gravação. Os arquivos renderizados e as capturas ficam fora desses volumes.

Use `src/timeline.ts` para ajustar textos, tempos de entrada, escala e posição de câmera. Abra as composições horizontal, LinkedIn e capa no Studio para conferir o enquadramento. A versão 4:5 reposiciona títulos, molduras e telas, e a cena de responsividade usa duas gravações do navegador em tamanhos diferentes.

A captura usa o screencast do Chromium via CDP. O `timestamps.json` de cada tomada registra a duração observada, os quadros que o compositor enviou e a mediana da cadência durante a movimentação. Na montagem para 60 fps, um quadro permanece na tela até a chegada do próximo segundo os tempos de origem. O Remotion compõe títulos, câmera e transições a 60 fps.

## Roteiro e créditos

- [Storyboard](STORYBOARD.md)
- [Licenças e créditos](CREDITS.md)
- [Trilha original e licença CC0](audio/CREDITS.md)
