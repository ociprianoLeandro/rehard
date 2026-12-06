#!/usr/bin/env node
/**
 * Verificação de responsividade do reHard (RH-13): 360 px de largura em diante.
 *
 * Para cada rota e largura, o script confere:
 *   1. rolagem horizontal da página (a página não pode ser mais larga que a tela);
 *   2. elementos que ultrapassam a borda direita da tela (lista os culpados);
 *   3. alvos de toque: < 24 px é falha (WCAG 2.2, 2.5.8); < 44 px é aviso;
 *   4. campos de texto com fonte < 16 px (o iOS dá zoom ao focar);
 *   5. erros de console, exceções da página e respostas HTTP >= 400 inesperadas.
 * Também grava uma captura de tela da página inteira por rota e largura.
 *
 * Uso (com o sistema no ar, ver docs/homologacao.md):
 *   cd scripts/homologacao && npm install && npx playwright install chromium
 *   REHARD_USER=doador@example.com REHARD_PASSWORD='...' \
 *     node responsividade.mjs --base-url http://localhost:3000 --out ../../docs/homologacao-resultados
 *
 * Sem REHARD_USER/REHARD_PASSWORD só as rotas públicas são verificadas.
 * Em `next dev` a 1ª visita a cada rota é lenta: use --timeout 300 se ainda estourar o tempo.
 * O script NÃO envia o formulário de doação (não cria dados); ele preenche e
 * percorre as etapas para medir cada tela. Código de saída: 0 sem falhas, 1 com falhas.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const args = parseArgs(process.argv.slice(2));
const BASE = (args["base-url"] ?? "http://localhost:3000").replace(/\/$/, "");
const OUT = args.out ?? "resultados-responsividade";
const WIDTHS = (args.widths ?? "360,390,768,1280").split(",").map(Number);
const HEIGHTS = { 360: 740, 390: 844, 768: 1024, 1280: 800 };
const USER = process.env.REHARD_USER;
const PASSWORD = process.env.REHARD_PASSWORD;
const PUBLIC_ROUTES = args.routes ? args.routes.split(",") : ["/", "/catalogo/", "/login/", "/cadastro/"];
const MIN_TARGET = 24;
const GOOD_TARGET = 44;

function parseArgs(list) {
  const out = {};
  for (let i = 0; i < list.length; i += 2) out[list[i].replace(/^--/, "")] = list[i + 1];
  return out;
}

/** Roda dentro do navegador: devolve as medições da página atual. */
function measure({ min, good }) {
  const viewport = document.documentElement.clientWidth;
  const visible = (el) => {
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    return style.visibility !== "hidden" && style.display !== "none" && box.width > 0 && box.height > 0;
  };
  const label = (el) =>
    `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${el.getAttribute("name") ? `[name=${el.getAttribute("name")}]` : ""}` +
    ` "${(el.innerText || el.getAttribute("aria-label") || el.getAttribute("href") || "").trim().replace(/\s+/g, " ").slice(0, 40)}"`;

  const overflowing = [];
  for (const el of document.body.querySelectorAll("*")) {
    if (!visible(el)) continue;
    const box = el.getBoundingClientRect();
    if (box.right > viewport + 1) {
      // Só o elemento mais externo que estoura interessa, não toda a árvore dele.
      if (!overflowing.some((item) => item.el.contains(el))) overflowing.push({ el, right: Math.round(box.right) });
    }
  }
  // Elementos dentro de um contêiner com rolagem própria (tabelas, código) não contam.
  const trulyOverflowing = overflowing.filter(({ el }) => {
    for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      const overflowX = getComputedStyle(parent).overflowX;
      if (overflowX === "auto" || overflowX === "scroll" || overflowX === "hidden") return false;
    }
    return true;
  });

  const interactive = [...document.querySelectorAll("a[href], button, select, textarea, summary, input:not([type=hidden])")];
  const targets = [];
  const smallFonts = [];
  for (const el of interactive) {
    if (!visible(el) || el.disabled) continue;
    const style = getComputedStyle(el);
    // Campo coberto por um elemento transparente (ex.: upload de fotos) usa o contêiner como alvo.
    const isOverlayInput = el.tagName === "INPUT" && el.type === "file";
    const isCheck = el.tagName === "INPUT" && (el.type === "checkbox" || el.type === "radio");
    const holder = isCheck ? el.closest("label") : isOverlayInput ? el.parentElement : null;
    const box = (holder ?? el).getBoundingClientRect();
    const inline = el.tagName === "A" && style.display === "inline" && !el.classList.length;
    // Link dentro de uma frase é isento (WCAG 2.5.8, exceção "em linha").
    const inSentence = inline && el.parentElement && /^(p|li|span)$/i.test(el.parentElement.tagName);
    if (!inSentence) {
      const size = Math.round(Math.min(box.width, box.height));
      if (size < good) targets.push({ what: label(el), width: Math.round(box.width), height: Math.round(box.height), level: size < min ? "falha" : "aviso" });
    }
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && !["checkbox", "radio", "file", "submit", "button"].includes(el.type)) {
      if (parseFloat(style.fontSize) < 16) smallFonts.push({ what: label(el), fontSize: style.fontSize });
    }
  }
  return {
    viewport,
    pageWidth: document.documentElement.scrollWidth,
    horizontalScroll: document.documentElement.scrollWidth > viewport + 1,
    overflowing: trulyOverflowing.slice(0, 8).map(({ el, right }) => ({ what: label(el), right })),
    targets,
    smallFonts,
  };
}

const results = [];
const failures = [];
const record = (route, width, step, data, issues) => {
  results.push({ route, width, step, ...data, issues });
  for (const issue of issues) failures.push(`${route}${step ? ` (${step})` : ""} @${width}px: ${issue}`);
};

async function audit(page, route, width, step, shots) {
  await page.waitForLoadState("networkidle").catch(() => {});
  const data = await page.evaluate(measure, { min: MIN_TARGET, good: GOOD_TARGET });
  const issues = [];
  if (data.horizontalScroll) issues.push(`rolagem horizontal (página com ${data.pageWidth}px em tela de ${data.viewport}px)`);
  for (const item of data.overflowing) issues.push(`estoura a tela: ${item.what} (borda direita em ${item.right}px)`);
  for (const item of data.targets.filter((t) => t.level === "falha")) issues.push(`alvo de toque pequeno (${item.width}×${item.height}px): ${item.what}`);
  record(route, width, step, data, issues);
  const name = `${route.replace(/\W+/g, "_").replace(/^_|_$/g, "") || "inicio"}${step ? "-" + step.replace(/\W+/g, "_") : ""}-${width}.png`;
  await page.screenshot({ path: join(shots, name), fullPage: true });
}

async function main() {
  mkdirSync(join(OUT, "capturas"), { recursive: true });
  const shots = join(OUT, "capturas");
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  const consoleProblems = [];

  for (const width of WIDTHS) {
    const context = await browser.newContext({
      viewport: { width, height: HEIGHTS[width] ?? 800 },
      deviceScaleFactor: 1,
      hasTouch: width < 768,
      isMobile: width < 768,
      locale: "pt-BR",
    });
    const page = await context.newPage();
    // `next dev` compila cada rota na primeira visita (no Docker/Windows pode passar de 1 min).
    // --timeout muda o limite de navegação, em segundos (padrão: 180).
    const NAV_TIMEOUT = Number(args.timeout ?? 180) * 1000;
    page.setDefaultNavigationTimeout(NAV_TIMEOUT);
    page.setDefaultTimeout(Math.min(NAV_TIMEOUT, 60000));
    const watch = (where) => {
      page.removeAllListeners("console");
      page.removeAllListeners("pageerror");
      page.removeAllListeners("response");
      page.on("console", (msg) => msg.type() === "error" && consoleProblems.push(`${where} @${width}px: console.error: ${msg.text().slice(0, 200)}`));
      page.on("pageerror", (error) => consoleProblems.push(`${where} @${width}px: exceção: ${String(error).slice(0, 200)}`));
      page.on("response", (response) => {
        // 401/403 antes do login é esperado; qualquer outro erro HTTP não é.
        if (response.status() >= 400 && ![401, 403].includes(response.status())) {
          consoleProblems.push(`${where} @${width}px: HTTP ${response.status()} em ${new URL(response.url()).pathname}`);
        }
      });
    };

    // --- Rotas públicas ---
    const routes = [...PUBLIC_ROUTES];
    if (!args.routes) {
      const list = await page.request.get(`${BASE}/api/catalog/items/?page_size=1`).then((r) => (r.ok() ? r.json() : null)).catch(() => null);
      const first = list?.results?.[0]?.id;
      if (first) routes.push(`/catalogo/${first}/`);
      else console.warn("Catálogo vazio: o detalhe do produto não foi verificado (rode seed_dev ou seed_catalog_perf).");
    }
    for (const route of routes) {
      watch(route);
      await page.goto(BASE + route);
      await audit(page, route, width, "", shots);
    }

    // --- Rotas autenticadas e formulário de doação ---
    if (USER && PASSWORD && !args.routes) {
      watch("/login/");
      const loginResponse = await page.goto(`${BASE}/login/`);
      try {
        await page.waitForSelector("#email", { timeout: 20000 });
      } catch {
        // Diagnóstico: mostra o que o navegador realmente recebeu no lugar do formulário.
        const file = join(OUT, "capturas", `falha-login-${width}.png`);
        await page.screenshot({ path: file, fullPage: true }).catch(() => {});
        const text = await page.locator("body").innerText().catch(() => "(sem corpo)");
        throw new Error(
          `A tela de login não mostrou o campo de e-mail.\n  URL final: ${page.url()}\n  HTTP: ${loginResponse?.status()}\n` +
            `  Título: ${await page.title()}\n  Texto da página: ${text.slice(0, 300).replace(/\s+/g, " ")}\n  Captura: ${file}`,
        );
      }
      await page.fill("#email", USER);
      await page.fill("#password", PASSWORD);
      await page.locator("form button[type=submit]").first().click();
      try {
        // 60 s: no `next dev` a primeira visita a /painel/ compila a rota na hora.
        await page.waitForURL(/\/painel\//, { timeout: 60000 });
      } catch {
        const file = join(OUT, "capturas", `falha-login-envio-${width}.png`);
        await page.screenshot({ path: file, fullPage: true }).catch(() => {});
        const alerts = await page.locator("[role=alert]").allInnerTexts().catch(() => []);
        throw new Error(
          `O login não levou ao painel.\n  URL final: ${page.url()}\n` +
            `  Mensagem na tela: ${alerts.join(" | ") || "(nenhuma: provável lentidão do servidor)"}\n` +
            `  Se a mensagem for "E-mail ou senha inválidos", confira REHARD_USER e REHARD_PASSWORD.\n  Captura: ${file}`,
        );
      }

      for (const route of ["/painel/", "/painel/doacoes/", "/painel/carteira/", "/painel/pedidos/"]) {
        watch(route);
        await page.goto(BASE + route);
        await audit(page, route, width, "", shots);
      }

      watch("/painel/doacoes/nova/");
      await page.goto(`${BASE}/painel/doacoes/nova/`);
      await page.waitForSelector("#category", { timeout: 15000 });
      await audit(page, "/painel/doacoes/nova/", width, "etapa 1", shots);

      const next = async () => {
        await page.getByRole("button", { name: "Continuar" }).click();
        await page.waitForTimeout(250);
      };
      await page.selectOption("#category", { index: 1 });
      await page.fill("#description", "Notebook de teste de responsividade, 8 GB de RAM.");
      await next();
      await audit(page, "/painel/doacoes/nova/", width, "etapa 2", shots);

      await page.fill("#reported_defect", "Sem defeito aparente.");
      // JPEG mínimo válido (1×1), só para liberar a etapa; nada é enviado ao servidor.
      const jpeg = Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=", "base64");
      await page.setInputFiles("#photos", { name: "teste.jpg", mimeType: "image/jpeg", buffer: jpeg });
      await next();
      await audit(page, "/painel/doacoes/nova/", width, "etapa 3", shots);

      await page.check("#terms_accepted");
      await next();
      await audit(page, "/painel/doacoes/nova/", width, "etapa 4 (revisão)", shots);
    }
    await context.close();
  }
  await browser.close();

  // --- Relatório ---
  const rows = results.map((r) => {
    const warnings = r.targets.filter((t) => t.level === "aviso").length;
    const status = r.issues.length ? "**falha**" : warnings || r.smallFonts.length ? "ok, com avisos" : "ok";
    return `| \`${r.route}\`${r.step ? ` (${r.step})` : ""} | ${r.width} | ${r.horizontalScroll ? "sim" : "não"} | ${r.issues.length} | ${warnings} | ${r.smallFonts.length} | ${status} |`;
  });
  const report = [
    "# Responsividade (gerado por responsividade.mjs)",
    "",
    `- Data: ${new Date().toLocaleString("pt-BR")}`,
    `- Alvo: ${BASE}`,
    `- Larguras: ${WIDTHS.join(", ")} px`,
    `- Telas autenticadas: ${USER && !args.routes ? "sim" : "não (sem REHARD_USER/REHARD_PASSWORD)"}`,
    "",
    "| Rota | Largura (px) | Rolagem horizontal | Falhas | Alvos < 44 px | Campos < 16 px | Resultado |",
    "|---|---:|:---:|---:|---:|---:|---|",
    ...rows,
    "",
    "## Falhas",
    "",
    ...(failures.length ? failures.map((f) => `- ${f}`) : ["Nenhuma."]),
    "",
    "## Erros de console e de rede",
    "",
    ...(consoleProblems.length ? [...new Set(consoleProblems)].map((p) => `- ${p}`) : ["Nenhum."]),
    "",
    "## Avisos de alvo de toque (24 a 43 px) e de fonte",
    "",
    ...results.flatMap((r) => [
      ...r.targets.filter((t) => t.level === "aviso").map((t) => `- ${r.route}${r.step ? ` (${r.step})` : ""} @${r.width}px: ${t.what}, ${t.width}×${t.height}px`),
      ...r.smallFonts.map((f) => `- ${r.route}${r.step ? ` (${r.step})` : ""} @${r.width}px: fonte de ${f.fontSize} em ${f.what}`),
    ]).filter((line, index, all) => all.indexOf(line) === index),
    "",
  ].join("\n");

  writeFileSync(join(OUT, "responsividade.md"), report);
  writeFileSync(join(OUT, "responsividade.json"), JSON.stringify({ base: BASE, results, failures, consoleProblems }, null, 2));
  console.log(report);
  process.exit(failures.length || consoleProblems.length ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(2);
});
