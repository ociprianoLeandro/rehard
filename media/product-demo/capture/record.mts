import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { chromium, expect as playwrightExpect, type Browser, type Locator, type Page } from "../../../frontend/node_modules/@playwright/test/index.mjs";
import { login, qa, type Account } from "../../../frontend/e2e/support.ts";
import { aim, bring, click, park, ready, Recorder, scroll, visualSetup } from "./recorder.mts";

const expect = playwrightExpect.configure({ timeout: 25_000 });
const origin = "http://localhost:3000";
const folder = fileURLToPath(new URL("../", import.meta.url));
const repo = fileURLToPath(new URL("../../../", import.meta.url));
const sceneList = ["02-home", "03-donation", "04-lab", "05-wallet", "06-catalog", "07-pix", "08-admin", "09-desktop", "09-mobile"];
const productName = "Placa de vídeo Radeon RX 5600 XT | 6 GB";
const donationDescription = "Computador de bancada · Core i5, 16 GB RAM e SSD 240 GB";
const report = "Bancada: vídeo estável via HDMI, memória íntegra em teste e fonte com falha sob carga. Quatro componentes avaliados.";
const parts = [
  { category: "Monitor", level: "A", name: "Monitor LCD 19″ · imagem e entradas testadas", photo: "04-monitor.jpg" },
  { category: "Memória RAM", level: "B", name: "Memória DDR4 8 GB · aprovada em bancada", photo: "09-memoria-ram.jpg" },
  { category: "Fonte de alimentação", level: "C", name: "Fonte ATX · falha sob carga, reparo indicado", photo: "22-fonte.jpg" },
  { category: "SSD", level: "D", name: "SSD SATA 240 GB · condenado para reciclagem", photo: "11-ssd.jpg" },
] as const;

type Product = { id: number; name: string; category_slug: string; condition_level: string; photo_url: string | null };
type ProductDetail = Product & { photos: string[]; available: boolean };
type LabState = { status: string; balance: number; items: { id: number; level: string; status: string }[] };
type BuyerState = { itemStatus: string; orders: { id: number; status: string; total: string; points: number; debits: number[]; payment: { id: string; status: string } | null }[] };

function selectedScenes() {
  const args = process.argv.slice(2);
  if (!args.length) return new Set(sceneList);
  const requested = new Set<string>();
  while (args.length) {
    const flag = args.shift();
    const scene = args.shift();
    if (flag !== "--scene" || !scene || !sceneList.includes(scene)) {
      throw new Error(`Use --scene com um destes nomes: ${sceneList.join(", ")}.`);
    }
    requested.add(scene);
  }
  return requested;
}

async function configureEnvironment() {
  const workspace = join(folder, ".qa", "repo");
  const defaultRoot = existsSync(join(workspace, ".env.qa-e2e")) ? workspace : repo;
  const qaRoot = resolve(process.env.QA_E2E_ROOT || defaultRoot);
  const env = parseEnv(await readFile(join(qaRoot, ".env.qa-e2e"), "utf8"));
  const id = /^rehard-e2e-([0-9a-f]{12})$/.exec(env.QA_E2E_PROJECT ?? "")?.[1];
  if (!id || env.POSTGRES_DB !== `rehard_e2e_${id}` || !env.ASAAS_WEBHOOK_TOKEN) {
    throw new Error("Os dados do Compose isolado de QA são obrigatórios para a gravação.");
  }
  process.env.QA_E2E_ROOT = qaRoot;
  process.env.QA_E2E_PROJECT = env.QA_E2E_PROJECT;
  const readiness = await fetch(`${origin}/api/ready/`);
  if (!readiness.ok) throw new Error("Inicie o Compose de QA E2E e aguarde a API local.");
  return env.ASAAS_WEBHOOK_TOKEN;
}

async function newPage(browser: Browser, mobile = false) {
  const context = await browser.newContext({
    baseURL: origin, viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    deviceScaleFactor: 1, locale: "pt-BR", timezoneId: "America/Sao_Paulo", isMobile: mobile,
    hasTouch: mobile, serviceWorkers: "block",
  });
  await visualSetup(context);
  await context.route(/^https?:\/\//, (route) => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(25_000);
  return page;
}

function button(page: Page, name: string | RegExp) {
  return page.getByRole("button", { name, exact: typeof name === "string" });
}

function heading(page: Page, name: string | RegExp) {
  return page.getByRole("heading", { name, exact: typeof name === "string" });
}

function link(page: Page, name: string | RegExp) {
  return page.getByRole("link", { name, exact: typeof name === "string" });
}

async function changeName(page: Page, name: string) {
  const csrf = (await page.context().cookies(origin)).find((cookie) => cookie.name === "csrftoken");
  if (!csrf) throw new Error("A sessão local não forneceu proteção CSRF.");
  const response = await page.request.patch("/api/auth/me/", { headers: { "X-CSRFToken": csrf.value, Origin: origin }, data: { name } });
  expect(response.ok()).toBe(true);
}

async function signIn(page: Page, account: Account, name: string, admin = false) {
  if (admin) {
    await page.goto("/login/");
    await page.getByLabel("E-mail", { exact: true }).fill(account.email);
    await page.getByLabel("Senha", { exact: true }).fill(account.password);
    await button(page, "Entrar").click();
    await expect(page).toHaveURL(/\/gestao\//);
  } else {
    await login(page, account);
  }
  await changeName(page, name);
}

async function product(page: Page, forPurchase = false): Promise<ProductDetail> {
  const response = await page.request.get("/api/catalog/items/?category=placa-de-video");
  expect(response.ok()).toBe(true);
  const { results } = await response.json() as { results: Product[] };
  const candidate = results.find((item) => item.name === productName) ?? results.find((item) => item.photo_url);
  if (!candidate) throw new Error("Prepare o catálogo demonstrativo antes de gravar.");
  const detail = await page.request.get(`/api/catalog/items/${candidate.id}/`);
  expect(detail.ok()).toBe(true);
  const result = await detail.json() as ProductDetail;
  if (forPurchase && !result.available) throw new Error("O produto demonstrativo está reservado.");
  return result;
}

async function go(page: Page, path: string, marker: Locator) {
  const response = await page.goto(path, { waitUntil: "domcontentloaded" });
  expect(response?.ok()).toBe(true);
  await ready(page, marker);
}

async function recordHome(page: Page, recorder: Recorder) {
  const scene = "02-home";
  const title = heading(page, /Seu hardware.*ainda tem história/);
  await go(page, "/", title);
  await ready(page, page.getByRole("img", { name: /Placa de vídeo e placa-mãe sobre uma bancada/ }));
  await recorder.take(page, scene, "01-proposta", 6, async () => {
    await pause(2400);
    await park(page, .63, .67);
    await scroll(page, 520, 950);
    await ready(page, heading(page, "Do cadastro à triagem"));
  });
}

const photo = (name: string) => join(repo, "backend", "core", "demo_photos", name);

async function recordDonation(page: Page, recorder: Recorder, donor: Account) {
  const scene = "03-donation";
  await signIn(page, donor, "Marina Demo");
  await go(page, "/painel/doacoes/nova/", heading(page, "Equipamento"));
  const category = page.getByLabel("Categoria", { exact: true });
  const description = page.getByLabel("Descrição do equipamento");
  await park(page, .12, .52);
  await recorder.take(page, scene, "01-equipamento", 2.3, async () => {
    await aim(page, category);
    await category.selectOption({ label: "Computador desktop" });
    await pause(310);
    await click(page, description, 260);
    await description.fill(donationDescription);
  });
  await button(page, "Continuar").click();
  const photos = page.getByLabel("Fotografias do equipamento");
  await page.getByLabel("Defeito relatado").fill("Liga e apresenta instabilidade após alguns minutos.");
  await bring(page, heading(page, "Defeito e fotos"), 100);
  await park(page, .13, .49);
  await recorder.take(page, scene, "02-fotografias", 1.7, async () => {
    await aim(page, photos, 300);
    await pause(280);
    await photos.setInputFiles([photo("03-desktop.jpg"), photo("04-monitor.jpg")]);
    await ready(page, page.getByText("2 de 5", { exact: false }));
  });
  await button(page, "Continuar").click();
  const estimate = heading(page, "Estimativa e termo");
  await ready(page, estimate);
  await bring(page, estimate, 350);
  await recorder.take(page, scene, "03-estimativa", 1.7, async () => {
    await pause(380);
    const estimateCard = heading(page, "Estimativa preliminar");
    await aim(page, estimateCard, 420);
  });
  await page.getByRole("checkbox", { name: "Li e aceito o termo de doação." }).check();
  await button(page, "Continuar").click();
  await bring(page, button(page, "Confirmar doação"), 580);
  const confirmation = heading(page, /Doação nº \d+ cadastrada/);
  await recorder.take(page, scene, "04-confirmação", 2.3, async () => {
    await click(page, button(page, "Confirmar doação"), 300);
    await ready(page, confirmation);
    await scroll(page, 0, 0);
  });
  const id = Number((await confirmation.innerText()).match(/\d+/)?.[0]);
  expect(id).toBeGreaterThan(0);
  const state = qa<{ status: string; photoCount: number; termsAccepted: boolean }>("donor_donation_state", { id });
  expect(state).toMatchObject({ status: "REGISTERED", photoCount: 2, termsAccepted: true });
  return id;
}

async function recordLab(page: Page, recorder: Recorder, technician: Account, donationId: number) {
  const scene = "04-lab";
  await signIn(page, technician, "Caio Demo");
  const queue = "/painel/laboratorio/triagem/";
  const detail = `${queue}${donationId}/`;
  await go(page, queue, heading(page, "Triagem de doações"));
  const pending = button(page, "Aguardando entrega");
  await pending.click();
  const row = page.locator(`a[href='${detail}']`);
  const count = page.getByText(/^\d[\d.]* doaç(?:ão|ões)$/);
  await expect(count).toBeVisible();
  while (!(await row.isVisible()) && await button(page, "Próxima").isEnabled()) {
    await button(page, "Próxima").click();
    await expect(count).toBeVisible();
  }
  await park(page, .23, .45);
  await recorder.take(page, scene, "01-fila", 2.15, async () => {
    await aim(page, row, 420);
  });
  await row.click();
  await ready(page, heading(page, `Doação #${donationId}`));
  await button(page, "Registrar recebimento").click();
  await expect(page.getByRole("status")).toHaveText("Recebimento registrado.");
  await button(page, "Iniciar triagem").click();
  await expect(page.getByRole("status")).toHaveText("Triagem iniciada.");
  const reportInput = page.getByLabel("Laudo técnico do equipamento");
  await bring(page, heading(page, "Laudo técnico"), 190);
  await page.getByLabel(/Partes enviadas à reciclagem/).fill("Cabos com isolamento danificado destinados à reciclagem.");
  await park(page, .18, .58);
  await recorder.take(page, scene, "02-laudo", 2.6, async () => {
    await click(page, reportInput, 340);
    await reportInput.fill(report);
    await pause(420);
    await click(page, button(page, "Salvar laudo"), 320);
    await expect(page.getByRole("status")).toHaveText("Laudo salvo.");
  });
  const form = page.locator("form").filter({ has: heading(page, "Registrar item aproveitável") });
  for (const part of parts) {
    const level = form.getByLabel("Nível de conservação");
    await form.getByLabel("Categoria", { exact: true }).selectOption({ label: part.category });
    await form.getByLabel("Descrição", { exact: true }).fill(part.name);
    await form.getByLabel(/^Fotos/).setInputFiles(photo(part.photo));
    const add = async () => {
      await aim(page, level, 290);
      await level.selectOption(part.level);
      if (part.level === "D") await form.getByLabel(/^Apagamento seguro/).fill("Sanitização e verificação de leitura registradas em bancada.");
      await click(page, form.getByRole("button", { name: "Adicionar item" }), 310);
      await expect(page.getByRole("status")).toHaveText("Item registrado.");
      await expect(page.getByText(part.name, { exact: true })).toBeVisible();
    };
    if (part.level === "A") {
      await bring(page, form, 110);
      await park(page, .39, .45);
      await recorder.take(page, scene, "03-classificação", 2.45, add);
    } else {
      await add();
    }
  }
  page.once("dialog", (dialog) => dialog.accept());
  await button(page, "Concluir triagem").click();
  await expect(page.getByRole("status")).toContainText(/pontos creditados ao doador/);
  const classified = heading(page, "Itens aproveitáveis e classe");
  await bring(page, classified, 120);
  await ready(page, classified);
  await recorder.take(page, scene, "04-destinos", 2.8, async () => {
    await pause(620);
    const last = page.getByText(parts[3].name, { exact: true });
    const box = await last.boundingBox();
    if (box && box.y > 725) await scroll(page, await page.evaluate(() => window.scrollY) + box.y - 695, 550);
  });
  const state = qa<LabState>("lab_snapshot", { donationId });
  expect(state.status).toBe("COMPLETED");
  expect(state.items.map(({ level, status }) => [level, status])).toEqual([
    ["A", "IN_STOCK"], ["B", "IN_STOCK"], ["C", "IN_REPAIR"], ["D", "RECYCLED"],
  ]);
  expect(state.balance).toBeGreaterThan(0);
  return state;
}

async function recordWallet(page: Page, recorder: Recorder, donationId: number, points: number) {
  const scene = "05-wallet";
  const credit = page.getByRole("listitem").filter({ has: link(page, `Doação #${donationId}`) });
  await go(page, "/painel/carteira/", heading(page, "Carteira de pontos"));
  await expect(page.getByText(`${points.toLocaleString("pt-BR")} disponíveis para compras`, { exact: false })).toBeVisible();
  await expect(credit).toContainText(`+${points.toLocaleString("pt-BR")}`);
  await park(page, .68, .45);
  await recorder.take(page, scene, "01-crédito", 6, async () => {
    await pause(1100);
    await click(page, button(page, "Créditos"), 440);
    await expect(button(page, "Créditos")).toHaveAttribute("aria-pressed", "true");
    await ready(page, credit);
    await pause(950);
    await aim(page, credit.getByText(`+${points.toLocaleString("pt-BR")}`, { exact: true }), 450);
  });
}

async function recordCatalog(page: Page, recorder: Recorder, item: ProductDetail) {
  const scene = "06-catalog";
  const search = page.getByRole("searchbox", { name: "Buscar produtos" });
  const article = page.getByRole("article").first();
  await go(page, "/catalogo/", article);
  await park(page, .56, .33);
  await recorder.take(page, scene, "01-vitrine", 2.2, async () => {
    await pause(400);
    await scroll(page, 240, 690);
    await ready(page, article);
  });
  const filter = page.getByText(/^Filtros(?: \(\d+\))?$/).first();
  await park(page, .43, .27);
  await recorder.take(page, scene, "02-pesquisa-e-filtros", 4, async () => {
    await click(page, filter, 280);
    await search.fill(item.name.includes("5600") ? "Radeon RX 5600" : item.name);
    await page.getByLabel("Categoria", { exact: true }).selectOption(item.category_slug);
    await page.getByRole("checkbox", { name: new RegExp(`^${item.condition_level}:`) }).check();
    await pause(460);
    await click(page, button(page, "Aplicar filtros"), 290);
    await expect(page).toHaveURL(new RegExp(`category=${item.category_slug}`));
    await ready(page, link(page, item.name));
  });
  await link(page, item.name).click();
  const image = page.getByRole("img", { name: item.name, exact: true });
  await ready(page, image);
  await scroll(page, 180, 0);
  await park(page, .47, .61);
  await recorder.take(page, scene, "03-produto-e-galeria", 3.8, async () => {
    await pause(850);
    const nextPhoto = button(page, /^Ver foto 2 de /);
    if (item.photos.length > 1) {
      await click(page, nextPhoto, 420);
      await expect(nextPhoto).toHaveAttribute("aria-pressed", "true");
      await ready(page, image);
    }
    await pause(500);
    const reportHeading = heading(page, "Laudo técnico");
    const reportBox = await reportHeading.boundingBox();
    if (reportBox && reportBox.y > 705) await scroll(page, 365, 520);
  });
}

async function recordPix(page: Page, recorder: Recorder, item: ProductDetail, token: string) {
  const scene = "07-pix";
  const { buyer } = qa<{ buyer: Account }>("buyer_fixture");
  await signIn(page, buyer, "Rafa Demo");
  await go(page, `/painel/compra/${item.id}/`, heading(page, "Desconto em pontos"));
  const use = button(page, "Usar o máximo");
  const points = page.getByRole("spinbutton", { name: /Pontos a usar/ });
  await park(page, .73, .54);
  await recorder.take(page, scene, "01-checkout", 3.35, async () => {
    await click(page, use, 410);
    expect(Number(await points.inputValue())).toBeGreaterThan(0);
    await pause(850);
    await aim(page, button(page, "Reservar e continuar"), 390);
  });
  await button(page, "Reservar e continuar").click();
  await expect(page).toHaveURL(/\/painel\/pedidos\/\d+\/$/);
  const orderId = Number(new URL(page.url()).pathname.split("/").at(-2));
  const generate = button(page, "Gerar Pix Sandbox");
  const qr = page.getByRole("img", { name: "QR Code Pix de teste" });
  await ready(page, generate);
  await park(page, .8, .58);
  await recorder.take(page, scene, "02-qr-sandbox", 3.25, async () => {
    await pause(330);
    await click(page, generate, 400);
    await expect(page.getByRole("textbox", { name: "Pix copia e cola (Sandbox)" })).toHaveValue("REHARD QA ONLY");
    await ready(page, qr);
    await expect.poll(() => qr.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  });
  const state = () => qa<BuyerState>("buyer_state", { itemId: item.id, emails: [buyer.email] });
  const pending = state();
  const order = pending.orders.find(({ id }) => id === orderId);
  expect(pending.itemStatus).toBe("RESERVED");
  if (!order?.payment || order.payment.status !== "PENDING") throw new Error("Cobrança Sandbox pendente ausente.");

  // Exercise the QA provider's authenticated webhook, then let the order page poll naturally.
  const response = await page.request.post("/api/orders/webhooks/asaas/", {
    headers: { "asaas-access-token": token },
    data: {
      id: `evt_rehard_qa_${orderId}`,
      event: "PAYMENT_RECEIVED",
      payment: {
        id: order.payment.id, value: order.total, externalReference: `rehard-order-${orderId}`,
        billingType: "PIX", status: "RECEIVED", customer: "cus_qa_e2e_mock",
      },
    },
  });
  expect(response.ok()).toBe(true);
  await ready(page, page.getByText(/^Pagamento confirmado/));
  await expect(qr).toHaveCount(0);
  await recorder.take(page, scene, "03-pagamento-confirmado", 3.4);
  const paid = state();
  expect(paid.itemStatus).toBe("SOLD");
  expect(paid.orders.find(({ id }) => id === orderId)).toMatchObject({ status: "PAID", debits: [order.points] });
  return orderId;
}

async function recordAdmin(page: Page, recorder: Recorder, itemId: number) {
  const scene = "08-admin";
  const admin = qa<Account>("account", { profile: "admin" });
  await signIn(page, admin, "Lia Demo", true);
  const chart = heading(page, "Entradas e saídas por semana");
  await go(page, "/gestao/", chart);
  await park(page, .46, .64);
  await recorder.take(page, scene, "01-painel-e-gráfico", 3.3, async () => {
    await pause(700);
    await aim(page, chart, 400);
    await scroll(page, 120, 530);
  });
  await go(page, "/gestao/estoque/?status=IN_STOCK", heading(page, "Estoque e publicação"));
  const inventoryItem = page.locator(`a[href='/gestao/estoque/${itemId}/']`).first();
  await ready(page, inventoryItem);
  await park(page, .45, .44);
  await recorder.take(page, scene, "02-estoque", 1.65, async () => {
    await aim(page, inventoryItem, 430);
  });
  await inventoryItem.click();
  const publish = button(page, "Publicar no catálogo");
  await ready(page, publish);
  await page.getByLabel("Nome e descrição pública").fill("Monitor LCD 19″ recondicionado\nEntradas de vídeo, alimentação e imagem verificadas em bancada. Foto ilustrativa.");
  await page.getByLabel("Resumo técnico público").fill("Imagem estável, conectores íntegros e base em bom estado.");
  await bring(page, publish, 680);
  await park(page, .35, .55);
  await recorder.take(page, scene, "03-publicação", 3.05, async () => {
    await pause(440);
    await click(page, publish, 400);
    await ready(page, page.getByText("Item publicado no catálogo", { exact: true }));
    await scroll(page, 0, 0);
  });
  const published = await page.request.get(`/api/catalog/items/${itemId}/`);
  expect(published.ok()).toBe(true);
}

async function recordResponsive(page: Page, recorder: Recorder, mobile: boolean) {
  const scene = mobile ? "09-mobile" : "09-desktop";
  const firstCard = page.getByRole("article").first();
  await go(page, "/catalogo/?category=monitor", firstCard);
  const filters = page.locator("form[role='search'] details[open] summary");
  if (await filters.isVisible()) await filters.click();
  const firstPhoto = firstCard.locator("img");
  await expect(firstPhoto).toBeVisible();
  await expect.poll(() => firstPhoto.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await recorder.take(page, scene, "01-catálogo", 5, async () => {
    await pause(1020);
    await scroll(page, mobile ? 460 : 290, 880);
    await ready(page, firstCard);
    if (!mobile) await park(page, .42, .60);
  });
}

async function main() {
  const scenes = selectedScenes();
  const token = await configureEnvironment();
  const browser = await chromium.launch({ headless: true, args: ["--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
  const recorder = new Recorder(folder, scenes);
  const evidence: Record<string, number> = {};
  try {
    const visitor = await newPage(browser);
    if (scenes.has("02-home")) {
      await recordHome(visitor, recorder);
      await recorder.finish("02-home");
    }
    const requiresLab = ["04-lab", "05-wallet", "08-admin"].some((scene) => scenes.has(scene));
    let lab: LabState | undefined;
    if (requiresLab || scenes.has("03-donation")) {
      const donor = qa<Account>("account", { profile: "user" });
      const donorPage = await newPage(browser);
      evidence.donationId = await recordDonation(donorPage, recorder, donor);
      await recorder.finish("03-donation");
      if (requiresLab) {
        const technician = qa<Account>("account", { profile: "technician" });
        const labPage = await newPage(browser);
        lab = await recordLab(labPage, recorder, technician, evidence.donationId);
        evidence.creditedPoints = lab.balance;
        await recorder.finish("04-lab");
        await labPage.context().close();
      }
      if (lab && scenes.has("05-wallet")) {
        await recordWallet(donorPage, recorder, evidence.donationId, lab.balance);
        await recorder.finish("05-wallet");
      }
      await donorPage.context().close();
    }
    if (scenes.has("06-catalog")) {
      await recordCatalog(visitor, recorder, await product(visitor));
      await recorder.finish("06-catalog");
    }
    if (scenes.has("07-pix")) {
      const buyerPage = await newPage(browser);
      evidence.orderId = await recordPix(buyerPage, recorder, await product(visitor, true), token);
      await recorder.finish("07-pix");
      await buyerPage.context().close();
    }
    if (scenes.has("08-admin") && lab) {
      evidence.publishedItemId = lab.items.find(({ level }) => level === "A")!.id;
      const adminPage = await newPage(browser);
      await recordAdmin(adminPage, recorder, evidence.publishedItemId);
      await recorder.finish("08-admin");
      await adminPage.context().close();
    }
    if (scenes.has("09-desktop")) {
      await recordResponsive(visitor, recorder, false);
      await recorder.finish("09-desktop");
    }
    if (scenes.has("09-mobile")) {
      const mobile = await newPage(browser, true);
      await recordResponsive(mobile, recorder, true);
      await recorder.finish("09-mobile");
      await mobile.context().close();
    }
  } finally {
    await browser.close();
  }
  const evidencePath = join(folder, "recordings", "evidence.json");
  const previous = existsSync(evidencePath) ? JSON.parse(await readFile(evidencePath, "utf8")) : {};
  const recorded = new Set<string>([...(previous.scenes ?? []), ...scenes]);
  await writeFile(evidencePath, JSON.stringify({ ...previous, scenes: sceneList.filter((scene) => recorded.has(scene)), ...evidence }, null, 2) + "\n");
}

await main();
