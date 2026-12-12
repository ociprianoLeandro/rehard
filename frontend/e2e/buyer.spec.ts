import { expect, test, type APIRequestContext, type Page, type TestInfo } from "@playwright/test";

import { login, qa, type Account } from "./support";

type BuyerFixture = {
  itemId: number;
  name: string;
  buyer: Account;
  other: Account;
};

type PaymentState = { id: string; status: string; amount: string; confirmed: boolean };

type BuyerState = {
  itemStatus: string;
  orders: {
    id: number;
    buyer: string;
    status: string;
    points: number;
    total: string;
    reservedSeconds: number;
    paid: boolean;
    paymentCount: number;
    payment: PaymentState | null;
    debits: number[];
  }[];
  wallets: Record<string, number>;
};

const ordersPage = "/painel/pedidos/";
const catalogPage = "/catalogo/";
const reserveLabel = "Reservar e continuar";
const copyCodeLabel = "Pix copia e cola (Sandbox)";
const mockCustomer = "cus_qa_e2e_mock";

function fixture() {
  return qa<BuyerFixture>("buyer_fixture");
}

function state(data: BuyerFixture) {
  return qa<BuyerState>("buyer_state", {
    itemId: data.itemId,
    emails: [data.buyer.email, data.other.email],
  });
}

function expire(data: BuyerFixture, orderId: number) {
  qa("buyer_expire", { itemId: data.itemId, orderId });
}

async function evidence(page: Page, testInfo: TestInfo, name: string) {
  const path = testInfo.outputPath(name + ".png");
  await page.screenshot({ path, fullPage: true });
  await testInfo.attach(name, { path, contentType: "image/png" });
}

async function searchAndOpen(page: Page, data: BuyerFixture) {
  await page.goto(catalogPage);
  const card = page.getByRole("article").filter({ has: page.getByRole("link", { name: data.name }) });
  await page.getByRole("searchbox", { name: "Buscar produtos" }).fill(data.name);
  await page.getByText("Filtros", { exact: true }).click();
  await page.getByLabel("Categoria", { exact: true }).selectOption("placa-de-video");
  await page.getByRole("checkbox", { name: /A: funcionando/ }).check();
  await page.getByLabel("Mínimo", { exact: true }).fill("340");
  await page.getByLabel("Máximo", { exact: true }).fill("360");
  await page.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(page).toHaveURL(/category=placa-de-video&condition=A&min_price=340&max_price=360/);
  await expect(page.getByRole("article")).toHaveCount(1);
  await card.getByRole("link", { name: "Ver detalhes" }).click();
  await expect(page.getByRole("heading", { name: data.name })).toBeVisible();
  await expect(page.getByText("Placa de vídeo revisada para teste de compra.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Laudo técnico" })).toBeVisible();
}

async function startCheckout(page: Page, data: BuyerFixture) {
  await page.goto(catalogPage + data.itemId + "/");
  await page.getByRole("link", { name: "Comprar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Resumo da compra" })).toBeVisible();
}

async function reserve(page: Page, points: number) {
  await page.getByRole("spinbutton", { name: /Pontos a usar/ }).fill(String(points));
  await page.getByRole("button", { name: reserveLabel }).click();
  await expect(page).toHaveURL(/\/painel\/pedidos\/\d+\/?$/);
  await expect(page.getByText("Aguardando pagamento", { exact: true })).toBeVisible();
}

async function cancel(page: Page) {
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Cancelar pedido" }).click();
  await expect(page.getByText("Cancelado", { exact: true })).toBeVisible();
}

async function generatePix(page: Page, data: BuyerFixture) {
  await page.getByRole("button", { name: "Gerar Pix Sandbox" }).click();
  await expect(page.getByRole("textbox", { name: copyCodeLabel })).toHaveValue("REHARD QA ONLY");
  const qr = page.getByRole("img", { name: "QR Code Pix de teste" });
  await expect(qr).toBeVisible();
  await expect.poll(() => qr.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  const order = state(data).orders[0];
  expect(order.paymentCount).toBe(1);
  expect(order.payment).toMatchObject({ status: "PENDING", amount: order.total, confirmed: false });
  return order;
}

async function webhook(
  request: APIRequestContext,
  order: BuyerState["orders"][number],
  options: { event?: string; value?: string; token?: string } = {},
) {
  const token = options.token ?? process.env.ASAAS_WEBHOOK_TOKEN;
  if (!token || !order.payment) throw new Error("O teste requer token local de webhook e Pix simulado.");
  return request.post("/api/orders/webhooks/asaas/", {
    headers: { "asaas-access-token": token },
    data: {
      id: "evt_rehard_qa_" + order.id,
      event: options.event ?? "PAYMENT_RECEIVED",
      payment: {
        id: order.payment.id,
        value: options.value ?? order.total,
        externalReference: "rehard-order-" + order.id,
        billingType: "PIX",
        status: options.event === "PAYMENT_OVERDUE" ? "OVERDUE" : "RECEIVED",
        customer: mockCustomer,
      },
    },
  });
}

async function wallet(page: Page) {
  await page.getByRole("navigation", { name: "Área do doador" }).getByRole("link", { name: "Carteira" }).click();
  await expect(page.getByRole("heading", { name: "Carteira de pontos" })).toBeVisible();
}

test("comprador busca e filtra, aplica pontos, reserva por 30 minutos e cancela", async ({ page }, testInfo) => {
  const data = fixture();
  await login(page, data.buyer);
  await searchAndOpen(page, data);
  await page.getByRole("link", { name: "Comprar", exact: true }).click();

  const points = page.getByRole("spinbutton", { name: /Pontos a usar/ });
  const total = page.getByText("Total via Pix", { exact: true }).locator("..");
  await expect(points).toHaveAttribute("max", "1050");
  await expect(page.getByText(/fica reservado por 30 minutos/)).toBeVisible();
  await points.fill("1051");
  await page.getByRole("button", { name: reserveLabel }).click();
  expect(await points.evaluate((input: HTMLInputElement) => input.validity.rangeOverflow)).toBe(true);
  await points.fill("-1");
  await page.getByRole("button", { name: reserveLabel }).click();
  expect(await points.evaluate((input: HTMLInputElement) => input.validity.rangeUnderflow)).toBe(true);
  expect(state(data).orders).toEqual([]);
  await page.getByRole("button", { name: "Usar o máximo" }).click();
  await expect(points).toHaveValue("1050");
  await expect(total).toContainText(/R\$\s*245,00/);
  await points.fill("500");
  await expect(total).toContainText(/R\$\s*300,00/);

  await reserve(page, 500);
  const pending = state(data);
  expect(pending.itemStatus).toBe("RESERVED");
  expect(pending.orders).toEqual([expect.objectContaining({
    buyer: data.buyer.email, status: "AWAITING_PAYMENT", points: 500, total: "300.00", paid: false, debits: [],
  })]);
  expect(pending.orders[0].reservedSeconds).toBe(1800);
  expect(pending.wallets[data.buyer.email]).toBe(1500);
  const orderId = pending.orders[0].id;
  await expect(page.getByText("Reserva expira em")).toBeVisible();
  await expect(page.getByText(/^(?:30:00|29:[0-5]\d)$/)).toBeVisible();
  await evidence(page, testInfo, "reserva-30-minutos");

  await wallet(page);
  await expect(page.getByText(/1\.000 disponíveis para compras/)).toBeVisible();
  await expect(page.getByText(/500 comprometidos em reserva/)).toBeVisible();
  await page.getByRole("navigation", { name: "Área do doador" }).getByRole("link", { name: "Meus pedidos" }).click();
  await page.getByRole("link", { name: new RegExp("^#" + orderId + "\\b") }).click();
  await cancel(page);
  await expect(page.getByText(/O item voltou ao catálogo/)).toBeVisible();
  expect(state(data)).toMatchObject({
    itemStatus: "LISTED", orders: [{ status: "CANCELLED", debits: [] }], wallets: { [data.buyer.email]: 1500 },
  });

  await wallet(page);
  await expect(page.getByText(/1\.500 disponíveis para compras/)).toBeVisible();
  await expect(page.getByText(/comprometidos em reserva/)).toHaveCount(0);
  await page.goto(catalogPage + data.itemId + "/");
  await expect(page.getByRole("link", { name: "Comprar", exact: true })).toBeVisible();
});

test("dois compradores disputam a mesma reserva e o saldo limita o desconto", async ({ browser, page, baseURL }, testInfo) => {
  const data = fixture();
  const other = await browser.newPage({ baseURL });
  let releaseBoth: () => void = () => {};
  try {
    await Promise.all([login(page, data.buyer), login(other, data.other)]);
    await Promise.all([startCheckout(page, data), startCheckout(other, data)]);
    const otherPoints = other.getByRole("spinbutton", { name: /Pontos a usar/ });
    await expect(otherPoints).toHaveAttribute("max", "80");
    await otherPoints.fill("81");
    await other.getByRole("button", { name: reserveLabel }).click();
    expect(await otherPoints.evaluate((input: HTMLInputElement) => input.validity.rangeOverflow)).toBe(true);
    expect(state(data).orders).toEqual([]);
    await other.getByRole("button", { name: "Usar o máximo" }).click();

    const tabs = [page, other];
    const barrier = new Promise<void>((resolve) => { releaseBoth = resolve; });
    let posts = 0;
    await Promise.all(tabs.map((tab) => tab.route(
      (url) => url.pathname === "/api/orders/",
      async (route) => {
        if (route.request().method() === "POST") {
          posts++;
          if (posts === tabs.length) releaseBoth();
          await barrier;
        }
        await route.continue();
      },
    )));
    const outcomes = await Promise.all(tabs.map(async (tab) => {
      const response = tab.waitForResponse((result) =>
        new URL(result.url()).pathname === "/api/orders/" && result.request().method() === "POST"
      );
      await tab.getByRole("button", { name: reserveLabel }).click();
      return (await response).status();
    }));
    expect([...outcomes].sort()).toEqual([201, 400]);
    const winner = outcomes.indexOf(201);
    const loser = tabs[1 - winner];
    await expect(tabs[winner].getByText("Aguardando pagamento", { exact: true })).toBeVisible();
    await expect(loser.locator("main").getByRole("alert")).toContainText("Este item está reservado ou já foi vendido.");
    await evidence(loser, testInfo, "segunda-reserva-recusada");

    const reserved = state(data);
    expect(reserved).toMatchObject({
      itemStatus: "RESERVED",
      wallets: { [data.buyer.email]: 1500, [data.other.email]: 80 },
    });
    expect(reserved.orders).toEqual([expect.objectContaining({
      buyer: [data.buyer.email, data.other.email][winner],
      status: "AWAITING_PAYMENT",
      points: [0, 80][winner],
      debits: [],
    })]);
    await loser.goto(ordersPage + reserved.orders[0].id + "/");
    await expect(loser.getByText("Pedido ou item não encontrado.")).toBeVisible();
    await loser.goto(catalogPage + data.itemId + "/");
    await expect(loser.getByText(/reservado por outro comprador/)).toBeVisible();
    await expect(loser.getByRole("link", { name: "Comprar", exact: true })).toHaveCount(0);
  } finally {
    releaseBoth();
    await other.close();
  }
});

test("Pix simulado rejeita webhook inválido, confirma o válido e ignora a repetição", async ({ page, request }, testInfo) => {
  const data = fixture();
  await login(page, data.buyer);
  await startCheckout(page, data);
  await reserve(page, 200);
  const order = await generatePix(page, data);
  await evidence(page, testInfo, "pix-simulado");

  const denied = await webhook(request, order, { token: "token-invalido-de-teste" });
  expect(denied.status()).toBe(403);
  const wrongAmount = await webhook(request, order, { value: "1.00" });
  expect(wrongAmount.status()).toBe(400);
  await expect(page.getByText("Aguardando pagamento", { exact: true })).toBeVisible();
  expect(state(data)).toMatchObject({
    itemStatus: "RESERVED",
    orders: [{ status: "AWAITING_PAYMENT", payment: { status: "PENDING" }, debits: [] }],
    wallets: { [data.buyer.email]: 1500 },
  });

  const valid = await webhook(request, order);
  expect(valid.ok()).toBe(true);
  expect(await valid.json()).toEqual({ result: "paid" });
  await expect(page.getByText(/Pagamento confirmado em/)).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("textbox", { name: copyCodeLabel })).toHaveCount(0);
  await evidence(page, testInfo, "pix-confirmado-pelo-webhook-simulado");
  const duplicate = await webhook(request, order);
  expect(duplicate.ok()).toBe(true);
  expect(await duplicate.json()).toEqual({ result: "duplicate" });
  expect(state(data)).toMatchObject({
    itemStatus: "SOLD",
    orders: [{
      status: "PAID", paid: true, paymentCount: 1, payment: { status: "CONFIRMED", confirmed: true }, debits: [200],
    }],
    wallets: { [data.buyer.email]: 1300 },
  });

  await wallet(page);
  await expect(page.getByText(/1\.300 disponíveis para compras/)).toBeVisible();
  await page.getByRole("button", { name: "Débitos" }).click();
  await expect(page.getByText("Compra paga: pedido #" + order.id + ".")).toHaveCount(1);
  await page.goto(catalogPage + data.itemId + "/");
  await expect(page.getByRole("heading", { name: "Produto indisponível" })).toBeVisible();
});

test("reserva expirada libera o item e os pontos e oculta o Pix", async ({ page, request }, testInfo) => {
  const data = fixture();
  await login(page, data.buyer);
  await startCheckout(page, data);
  await reserve(page, 200);
  const order = await generatePix(page, data);
  // Leave the order page before backdating, so its five-second refresh cannot race the fixture.
  await wallet(page);
  await expect(page.getByText(/200 comprometidos em reserva/)).toBeVisible();
  expire(data, order.id);
  const overdue = await webhook(request, order, { event: "PAYMENT_OVERDUE" });
  expect(overdue.ok()).toBe(true);
  expect(await overdue.json()).toEqual({ result: "ignored" });

  await page.goto(ordersPage + order.id + "/");
  await expect(page.getByText(/A reserva expirou/)).toBeVisible();
  await expect(page.getByRole("textbox", { name: copyCodeLabel })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Gerar Pix Sandbox" })).toHaveCount(0);
  await evidence(page, testInfo, "reserva-expirada");
  expect(state(data)).toMatchObject({
    itemStatus: "LISTED",
    orders: [{ status: "EXPIRED", paid: false, payment: { status: "PENDING", confirmed: false }, debits: [] }],
    wallets: { [data.buyer.email]: 1500 },
  });

  await wallet(page);
  await expect(page.getByText(/1\.500 disponíveis para compras/)).toBeVisible();
  await page.goto(catalogPage + data.itemId + "/");
  await expect(page.getByRole("link", { name: "Comprar", exact: true })).toBeVisible();
});

test("resposta de atualização atrasada não reabre o Pix de pedido cancelado", async ({ page }, testInfo) => {
  const data = fixture();
  await login(page, data.buyer);
  await startCheckout(page, data);
  await reserve(page, 200);
  const order = await generatePix(page, data);
  const path = "/api/orders/" + order.id + "/";
  let release!: () => void;
  const holdResponse = new Promise<void>((resolve) => { release = resolve; });
  let intercepted = false;
  let heldStatus = "";
  await page.route((url) => url.pathname === path, async (route) => {
    if (intercepted || route.request().method() !== "GET") {
      await route.continue();
      return;
    }
    intercepted = true;
    const actualResponse = await route.fetch();
    heldStatus = (await actualResponse.json()).status;
    await holdResponse;
    await route.fulfill({ response: actualResponse });
  });

  try {
    await expect.poll(() => heldStatus).toBe("AWAITING_PAYMENT");
    await cancel(page);
    await expect(page.getByRole("textbox", { name: copyCodeLabel })).toHaveCount(0);
    expect(state(data)).toMatchObject({
      itemStatus: "LISTED",
      orders: [{ status: "CANCELLED", paid: false, debits: [] }],
    });

    const delayed = page.waitForResponse((response) => new URL(response.url()).pathname === path);
    release();
    const response = await delayed;
    expect(response.ok()).toBe(true);
    expect(await response.finished()).toBeNull();
    const reopened = await page.getByRole("textbox", { name: copyCodeLabel })
      .waitFor({ state: "visible", timeout: 1500 }).then(() => true, () => false);
    expect(reopened, "Uma resposta antiga trouxe de volta o código Pix cancelado").toBe(false);
    await expect(page.getByText("Cancelado", { exact: true })).toBeVisible();
    await evidence(page, testInfo, "pix-oculto-apos-resposta-atrasada");
  } finally {
    release();
  }
});

for (const scenario of [
  { label: "vencimento", status: "EXPIRED" },
  { label: "cancelamento", status: "CANCELLED" },
]) {
  test("Pix simulado após " + scenario.label + " sinaliza conciliação manual sem débito", async ({ page, request }, testInfo) => {
    const data = fixture();
    await login(page, data.buyer);
    await startCheckout(page, data);
    await reserve(page, 200);
    const order = await generatePix(page, data);
    if (scenario.status === "CANCELLED") {
      await cancel(page);
    }
    await wallet(page);
    if (scenario.status === "EXPIRED") {
      expire(data, order.id);
      expect(state(data).orders[0].status).toBe("AWAITING_PAYMENT");
    }
    const late = await webhook(request, order);
    expect(late.ok()).toBe(true);
    expect(await late.json()).toEqual({ result: "manual_review" });

    await page.goto(ordersPage + order.id + "/");
    await expect(page.getByText(/Este pagamento precisa de conciliação ou estorno/)).toBeVisible();
    await expect(page.getByRole("textbox", { name: copyCodeLabel })).toHaveCount(0);
    await evidence(page, testInfo, "pix-simulado-tardio-" + scenario.status.toLowerCase());
    expect(state(data)).toMatchObject({
      itemStatus: "LISTED",
      orders: [{
        status: scenario.status, paid: false, payment: { status: "CONFIRMED", confirmed: true }, debits: [],
      }],
      wallets: { [data.buyer.email]: 1500 },
    });
    await wallet(page);
    await expect(page.getByText(/1\.500 disponíveis para compras/)).toBeVisible();
  });
}


test("QR pendente é consultado novamente sem duplicar a cobrança", async ({ page }) => {
  const data = fixture();
  await login(page, data.buyer);
  await startCheckout(page, data);
  await reserve(page, 100);
  let requests = 0;
  await page.route((url) => /\/api\/orders\/\d+\/pix\/$/.test(url.pathname), async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    requests++;
    const response = await route.fetch();
    if (requests === 1) {
      const order = await response.json();
      await route.fulfill({ response, json: { ...order, payment: {
        ...order.payment, pix_copy_paste: "", pix_qr_code: "",
      } } });
    } else {
      await route.fulfill({ response });
    }
  });
  await page.getByRole("button", { name: "Gerar Pix Sandbox" }).click();
  await expect(page.getByText("Preparando QR Code.", { exact: false })).toBeVisible();
  await expect(page.getByRole("textbox", { name: copyCodeLabel })).toHaveValue("REHARD QA ONLY", { timeout: 15000 });
  expect(requests).toBe(2);
  expect(state(data).orders[0].paymentCount).toBe(1);
});
