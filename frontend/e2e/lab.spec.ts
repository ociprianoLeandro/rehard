import { expect, test, type Page } from "@playwright/test";
import { adminURL, login, qa, uploadPNG, type Account } from "./support";

const queueURL = "/painel/laboratorio/triagem/";
const adminItems = "/admin/laboratory/item/";

type LabSnapshot = {
  description: string;
  donorEmail: string;
  report: string | null;
  items: {
    id: number;
    level: string;
    description: string;
    suggestedPrice: string;
    publicDescription: string;
  }[];
};

async function finishTriage(page: Page) {
  await page.getByRole("button", { name: "Concluir triagem", exact: true }).click();
  const confirmation = page.getByRole("dialog", { name: "Concluir a triagem?" });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole("button", { name: "Confirmar conclusão", exact: true }).click();
}

async function openPublication(page: Page, itemId: number) {
  await page.goto(adminURL(adminItems));
  const row = page.getByRole("row").filter({
    has: page.getByRole("link", { name: String(itemId), exact: true }),
  });
  await row.getByRole("checkbox").check();
  const actions = page.locator("#changelist-form .actions");
  await actions.getByRole("combobox").selectOption("publish_item");
  await actions.getByRole("button").click();
  await expect(page.getByRole("heading", { name: "Definir preço e publicar", exact: true }).last()).toBeVisible();
}

test("clicar novamente no filtro ativo mantém a fila de triagem disponível", async ({ page }) => {
  const technician = qa<Account>("account", { profile: "technician" });
  await login(page, technician);
  await page.getByRole("link", { name: "Fila de triagem", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Triagem de doações" })).toBeVisible();
  const loading = page.getByRole("status").filter({ hasText: "Carregando fila…" });
  const count = page.getByText(/^\d[\d.]* doaç(?:ão|ões) · a mais antiga primeiro$/);
  await expect(count).toBeVisible();

  const active = page.getByRole("button", { name: "Em aberto", exact: true });
  await expect(active).toHaveAttribute("aria-pressed", "true");
  await active.click();
  await expect(loading).toHaveCount(0);
  await expect(count).toBeVisible();
});

test("técnico recebe, classifica, apaga dados, conclui a triagem e registra reparo", async ({ browser, baseURL, page }, testInfo) => {
  test.setTimeout(120_000);
  const donor = qa<Account>("account", { profile: "user" });
  const technician = qa<Account>("account", { profile: "technician" });
  const donorContext = await browser.newContext({ baseURL });
  const donorPage = await donorContext.newPage();
  const description = `Equipamento para triagem ${donor.email}`;
  const report = "Testes de bancada concluídos, com quatro componentes classificados.";
  const recycleParts = "Cabos danificados enviados à reciclagem.";
  const wipeNotes = "Apagamento seguro QA registrado com verificação da mídia.";
  const expectedPoints = 280;

  const donationId = await test.step("Cadastra a doação com fotos e confirma acesso restrito à triagem", async () => {
    await login(donorPage, donor);
    await donorPage.getByRole("link", { name: "Registrar doação", exact: true }).click();
    await donorPage.getByLabel("Categoria", { exact: true }).selectOption({ label: "Computador desktop" });
    await donorPage.getByLabel("Descrição do equipamento").fill(description);
    await donorPage.getByRole("button", { name: "Continuar" }).click();
    await donorPage.getByLabel("Defeito relatado").fill("Equipamento liga e desliga durante o teste.");
    await donorPage.getByLabel("Fotografias do equipamento").setInputFiles(uploadPNG("doacao.png"));
    await donorPage.getByRole("button", { name: "Continuar" }).click();
    await donorPage.getByRole("checkbox", { name: /aceito o termo de doação/ }).check();
    await donorPage.getByRole("button", { name: "Continuar" }).click();
    await donorPage.getByRole("button", { name: "Confirmar doação" }).click();
    const confirmation = donorPage.getByRole("heading", { name: /Doação nº \d+ cadastrada/ });
    await expect(confirmation).toBeVisible();
    const id = Number((await confirmation.innerText()).match(/\d+/)?.[0]);

    await donorPage.goto(queueURL);
    await expect(donorPage.getByRole("main").getByRole("alert")).toContainText("exclusiva da equipe técnica");
    await expect(donorPage.getByRole("heading", { name: "Triagem de doações" })).toHaveCount(0);
    return id;
  });

  const triageDetailURL = `${queueURL}${donationId}/`;
  const snapshot = () => qa<LabSnapshot>("lab_snapshot", { donationId });

  await test.step("Registra recebimento, inicia a triagem e grava o laudo", async () => {
    await login(page, technician);
    await page.getByRole("link", { name: "Fila de triagem", exact: true }).click();
    await page.getByRole("button", { name: "Aguardando entrega" }).click();
    const donationRow = page.locator(`a[href='${triageDetailURL}']`);
    const donationCount = page.getByText(/^\d[\d.]* doaç(?:ão|ões)$/);
    const next = page.getByRole("button", { name: "Próxima", exact: true });
    await expect(donationCount).toBeVisible();
    while (!(await donationRow.isVisible()) && await next.isVisible() && await next.isEnabled()) {
      await next.click();
      await expect(donationCount).toBeVisible();
    }
    await expect(donationRow).toBeVisible();
    await page.getByRole("searchbox", { name: "Buscar doação" }).fill(`#${donationId}`);
    await page.getByRole("button", { name: "Buscar", exact: true }).click();
    await expect(donationRow).toBeVisible();
    await donationRow.click();
    await expect(page.getByRole("heading", { name: `Doação #${donationId}`, exact: true })).toBeVisible();
    await page.getByRole("link", { name: "Fila de triagem", exact: true }).click();
    await expect(page.getByRole("searchbox", { name: "Buscar doação" })).toHaveValue(`#${donationId}`);
    await expect(page.getByRole("button", { name: "Aguardando entrega" })).toHaveAttribute("aria-pressed", "true");
    await expect(donationRow).toBeVisible();
    await donationRow.click();
    await expect(page.getByRole("link", { name: "Foto 1", exact: true })).toHaveAttribute("download", "");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: "Foto 1", exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^doacao-\d+-foto-\d+\.png$/);
    expect(await download.failure()).toBeNull();

    await expect(page.getByRole("button", { name: "Iniciar triagem" })).toHaveCount(0);
    await page.getByRole("button", { name: "Registrar recebimento" }).click();
    await expect(page.getByRole("status")).toHaveText("Recebimento registrado.");
    await page.getByRole("button", { name: "Iniciar triagem" }).click();
    await expect(page.getByRole("status")).toHaveText("Triagem iniciada.");
    await expect(page.getByRole("button", { name: "Concluir triagem" })).toBeDisabled();
    await page.getByLabel("Laudo técnico do equipamento").fill(report);
    await page.getByRole("button", { name: "Salvar laudo" }).click();
    await expect(page.getByRole("status")).toHaveText("Laudo salvo.");
    await finishTriage(page);
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Registre ao menos um item");
    await page.getByLabel("Partes enviadas à reciclagem", { exact: false }).fill(recycleParts);
    await page.getByRole("button", { name: "Atualizar laudo" }).click();
    await expect(page.getByRole("status")).toHaveText("Laudo salvo.");
  });

  await test.step("Registra itens A a D e bloqueia conclusão sem apagamento", async () => {
    const parts = [
      { category: "Monitor", level: "A", label: "Monitor funcional pouco usado" },
      { category: "Memória RAM", level: "B", label: "Memória funcional com marcas" },
      { category: "HD", level: "C", label: "Disco com defeito reparável" },
      { category: "SSD", level: "D", label: "SSD irrecuperável" },
    ];
    await expect(page.getByRole("button", { name: "Adicionar item" })).toBeVisible();
    const form = page.locator("form").filter({
      has: page.getByRole("heading", { name: "Registrar item aproveitável" }),
    });
    for (const width of [360, 390, 768, 1024, 1440, 1920]) {
      await test.step(`Confere os controles de triagem a ${width}px`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await expect(form.getByLabel("Categoria", { exact: true })).toBeVisible();
        await expect(form.getByLabel(/^Fotos/)).toBeVisible();
        await expect(form.getByRole("button", { name: "Adicionar item" })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      });
    }
    await form.getByLabel(/^Fotos/).setInputFiles({ name: "registro.txt", mimeType: "text/plain", buffer: Buffer.from("arquivo inválido") });
    await expect(form.getByRole("alert")).toContainText("extensão inválida");
    for (const { category, level, label } of parts) {
      await form.getByLabel("Categoria", { exact: true }).selectOption({ label: category });
      await form.getByLabel("Nível de conservação").selectOption(level);
      await form.getByLabel("Descrição", { exact: true }).fill(label);
      await form.getByLabel(/^Fotos/).setInputFiles(uploadPNG(`item-${level}.png`));
      await form.getByRole("button", { name: "Adicionar item" }).click();
      await expect(page.getByRole("status")).toHaveText("Item registrado.");
      await expect(page.getByText(label, { exact: true })).toBeVisible();
    }

    await finishTriage(page);
    await expect(page.getByRole("main").getByRole("alert")).toContainText(/Registre o apagamento seguro/);
    expect(snapshot()).toMatchObject({ status: "IN_TRIAGE", credits: [], balance: 0 });

    const ssd = page.getByRole("listitem").filter({ has: page.getByText("SSD irrecuperável", { exact: true }) });
    await ssd.getByRole("button", { name: "Corrigir item" }).click();
    await ssd.getByLabel("Apagamento seguro de dados").fill(wipeNotes);
    await ssd.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Evidências de apagamento seguro" })).toBeVisible();
    await expect(ssd.getByText(wipeNotes, { exact: false })).toBeVisible();
  });

  await test.step("Impede crédito duplo em outra aba e verifica a carteira do doador", async () => {
    const stalePage = await page.context().newPage();
    await stalePage.goto(triageDetailURL);
    await expect(stalePage.getByRole("button", { name: "Concluir triagem" })).toBeEnabled();
    await finishTriage(page);
    await expect(page.getByRole("status")).toHaveText(`Triagem concluída. ${expectedPoints} pontos creditados ao doador.`);
    await expect(page.getByRole("button", { name: "Concluir triagem" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Corrigir item" })).toHaveCount(0);

    await finishTriage(stalePage);
    await expect(stalePage.getByRole("main").getByRole("alert")).toHaveText("A triagem desta doação já foi concluída.");
    await stalePage.close();

    await donorPage.goto("/painel/carteira/");
    await expect(donorPage.getByText(`${expectedPoints} disponíveis para compras`)).toBeVisible();
    await donorPage.getByRole("button", { name: "Créditos", exact: true }).click();
    const credit = donorPage.getByRole("listitem").filter({
      has: donorPage.getByRole("link", { name: `Doação #${donationId}`, exact: true }),
    });
    await expect(credit).toHaveCount(1);
    await expect(credit).toContainText(`+${expectedPoints}`);
    await donorContext.close();

    expect(snapshot()).toMatchObject({
      status: "COMPLETED",
      states: ["REGISTERED", "RECEIVED", "IN_TRIAGE", "COMPLETED"],
      donorPhotos: 1,
      report,
      reportCompleted: true,
      balance: expectedPoints,
      credits: [expectedPoints],
      items: [
        { level: "A", status: "IN_STOCK", suggestedPrice: "175.00", photos: 1 },
        { level: "B", status: "IN_STOCK", suggestedPrice: "40.00", photos: 1 },
        { level: "C", status: "IN_REPAIR", suggestedPrice: "15.00", photos: 1 },
        { level: "D", status: "RECYCLED", suggestedPrice: "0.00", photos: 1, wipe: wipeNotes },
      ],
      recycling: ["Item nível D na triagem: SSD irrecuperável", recycleParts],
    });
    await testInfo.attach("triagem-concluida", { body: await page.screenshot(), contentType: "image/png" });
  });

  await test.step("Registra andamento e conclusão do reparo, com o histórico de reciclagem", async () => {
    const items = snapshot().items;
    const repairId = items.find((item) => item.level === "C")!.id;
    const recycleId = items.find((item) => item.level === "D")!.id;
    await page.getByRole("link", { name: "Painel", exact: true }).click();
    await page.getByRole("link", { name: "Reparos e reciclagem", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Laboratório", exact: true })).toBeVisible();
    await page.getByRole("button", { name: new RegExp(`^#${repairId} ·`) }).click();
    const note = page.getByLabel("Observação do reparo");
    const save = page.getByRole("button", { name: "Registrar andamento" });
    const complete = page.getByRole("button", { name: "Reparo concluído" });
    const repairNote = "Troca do conector e bancada de testes.";
    const completionNote = "Teste final de leitura concluído.";
    await expect(complete).toBeDisabled();

    const updatePath = `/api/laboratory/items/${repairId}/repair-updates/`;
    const pending = Promise.withResolvers<void>();
    await page.route(`**${updatePath}`, async (route) => {
      await pending.promise;
      await route.continue();
    }, { times: 1 });
    await note.fill(repairNote);
    try {
      const request = page.waitForRequest((candidate) => candidate.url().endsWith(updatePath));
      await save.click();
      await request;
      await expect(save).toBeDisabled();
      await note.fill(completionNote);
    } finally {
      pending.resolve();
    }
    await expect(page.getByRole("listitem").filter({ hasText: repairNote })).toBeVisible();
    await expect(note).toHaveValue(completionNote);
    await complete.click();
    await expect(page.getByText(`Nível C · Em estoque · Doação #${donationId}`)).toBeVisible();
    await expect(complete).toHaveCount(0);

    await page.getByRole("tab", { name: "Reciclados", exact: true }).click();
    await page.getByRole("button", { name: new RegExp(`^#${recycleId} ·`) }).click();
    await expect(page.getByText(/Reciclagem: enviado em.*SSD irrecuperável/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Enviar à reciclagem" })).toHaveCount(0);
    await expect(page.getByText(wipeNotes, { exact: false })).toBeVisible();

    const final = snapshot();
    expect(final.items.find((item) => item.level === "C")).toMatchObject({
      status: "IN_STOCK",
      repairNotes: ["Troca do conector e bancada de testes.", "Reparo concluído: Teste final de leitura concluído."],
    });
    await testInfo.attach("banco-triagem-reparo", { body: JSON.stringify(final, null, 2), contentType: "application/json" });
  });
});

test("administrador consulta registros somente leitura e publica apenas item elegível", async ({ browser, baseURL, page }, testInfo) => {
  test.setTimeout(120_000);
  const admin = qa<Account>("account", { profile: "admin" });
  const donor = qa<Account>("account", { profile: "user" });
  const technician = qa<Account>("account", { profile: "technician" });
  const { donationId, reportId, itemId, repairId, storageId } = qa<{
    donationId: number; reportId: number; itemId: number; repairId: number; storageId: number;
  }>("lab_prepare_admin", {
    donorEmail: donor.email,
    technicianEmail: technician.email,
    photo: uploadPNG().buffer.toString("base64"),
  });
  const snapshot = () => qa<LabSnapshot>("lab_snapshot", { donationId });
  const prepared = snapshot();
  const item = prepared.items.find((candidate) => candidate.id === itemId)!;
  const publicName = `Monitor recondicionado QA ${itemId}`;
  const publicDescription = `${publicName}\nBase e cabo de energia revisados.`;
  const publicReport = "Testado em bancada, com imagem estável em todas as entradas.";
  const justification = "Acessórios incluídos e revisados no laboratório.";

  await test.step("Faz login e confere doações, laudos, itens e preços no Admin", async () => {
    await page.goto(adminURL("/admin/"));
    await page.getByLabel(/e-mail/i).fill(technician.email);
    await page.getByLabel(/senha/i).fill(technician.password);
    await page.getByRole("button", { name: "Acessar", exact: true }).click();
    await expect(page.getByText(/conta de equipe/)).toBeVisible();

    await page.getByLabel(/e-mail/i).fill(admin.email);
    await page.getByLabel(/senha/i).fill(admin.password);
    await page.getByRole("button", { name: "Acessar", exact: true }).click();
    await expect(page).toHaveURL(adminURL("/admin/"));
    const records = [
      { path: "/admin/donations/donation/", id: donationId, description: prepared.description, photo: "doacao-admin-qa" },
      { path: "/admin/laboratory/technicalreport/", id: reportId, description: prepared.report! },
      { path: adminItems, id: itemId, description: item.description, photo: "publicacao-qa" },
    ];
    for (const { path, id, description, photo } of records) {
      await page.locator(`a[href='${path}']`).first().click();
      if (path === adminItems) {
        const row = page.getByRole("row").filter({
          has: page.getByRole("link", { name: String(id), exact: true }),
        });
        await expect(row).toContainText("Em estoque");
        await expect(row).toContainText(item.suggestedPrice.replace(".", ","));
      }
      await page.locator(`a[href='${path}${id}/change/']`).click();
      await expect(page.getByText(description, { exact: true })).toBeVisible();
      if (photo) await expect(page.getByText(new RegExp(`^${photo}.*\\.png$`))).toBeVisible();
      await expect(page.locator("#content-main").getByRole("textbox")).toHaveCount(0);
      await expect(page.locator("#content-main").getByRole("combobox")).toHaveCount(0);
      await expect(page.locator("#content-main").getByRole("button", { name: /Salvar/ })).toHaveCount(0);
      await expect(page.locator("#content-main").getByRole("link", { name: /Excluir/ })).toHaveCount(0);
      await page.goto(adminURL("/admin/"));
    }
  });

  const fillText = async () => {
    await page.getByLabel(/Descrição pública aprovada/).fill(publicDescription);
    await page.getByLabel(/Resumo técnico público aprovado/).fill(publicReport);
  };
  const publish = () => page.getByRole("button", { name: "Publicar", exact: true }).click();

  await test.step("Rejeita item em reparo e armazenamento sem apagamento", async () => {
    await openPublication(page, repairId);
    await fillText();
    await publish();
    await expect(page.getByText(/Transição de item inválida/)).toBeVisible();

    await openPublication(page, storageId);
    await fillText();
    await publish();
    await expect(page.getByText(/Registre o apagamento seguro dos dados/)).toBeVisible();
    expect(snapshot()).toEqual(prepared);
  });

  await test.step("Exige revisão pública, preço positivo e justificativa para alteração do preço", async () => {
    await page.goto(adminURL(adminItems));
    const stockRow = page.getByRole("row").filter({
      has: page.getByRole("link", { name: String(itemId), exact: true }),
    });
    await stockRow.getByRole("link", { name: "Revisar publicação", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Definir preço e publicar", exact: true })).toBeVisible();
    const preview = page.locator(".rehard-publication-photos img").first();
    await expect.poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    expect(snapshot()).toEqual(prepared);
    const price = page.getByLabel(/Preço de venda/);
    const publicText = page.getByLabel(/Descrição pública aprovada/);
    const approvedReport = page.getByLabel(/Resumo técnico público aprovado/);
    await price.fill("");
    await publish();
    await expect(price).toHaveJSProperty("required", true);
    expect(await price.evaluate((input: HTMLInputElement) => input.validity.valueMissing)).toBe(true);
    await price.fill("180.00");
    await publish();
    expect(await publicText.evaluate((input: HTMLTextAreaElement) => input.validity.valueMissing)).toBe(true);
    await publicText.fill(publicDescription);
    await publish();
    expect(await approvedReport.evaluate((input: HTMLTextAreaElement) => input.validity.valueMissing)).toBe(true);
    await approvedReport.fill(publicReport);

    await price.fill("0");
    await publish();
    expect(await price.evaluate((input: HTMLInputElement) => input.validity.rangeUnderflow)).toBe(true);
    await price.fill("180.00");
    await publish();
    await expect(page.getByText(/Informe a justificativa ao definir um preço diferente/)).toBeVisible();
    expect(snapshot()).toEqual(prepared);

    await page.getByLabel(/Justificativa/).fill(justification);
    await publish();
    await expect(page.getByText(`Item #${itemId} publicado no catálogo.`, { exact: true })).toBeVisible();
    const published = snapshot();
    const publishedItem = published.items.find((candidate) => candidate.id === itemId);
    expect(publishedItem).toMatchObject({
      status: "LISTED", salePrice: "180.00", publicReport, publicationNotes: [justification],
    });
    expect(publishedItem?.publicDescription.replaceAll("\r\n", "\n")).toBe(publicDescription);
    await testInfo.attach("banco-publicacao", { body: JSON.stringify(published, null, 2), contentType: "application/json" });
  });

  await test.step("Confere catálogo e detalhes em sessão anônima", async () => {
    const publicContext = await browser.newContext({ baseURL });
    const publicPage = await publicContext.newPage();
    for (const id of [repairId, storageId]) {
      await publicPage.goto(`/catalogo/${id}/`);
      await expect(publicPage.getByRole("heading", { name: "Produto indisponível" })).toBeVisible();
    }
    await publicPage.goto("/catalogo/");
    await publicPage.getByRole("searchbox", { name: "Buscar produtos" }).fill(publicName);
    await publicPage.getByRole("button", { name: "Buscar", exact: true }).click();
    await publicPage.getByRole("link", { name: publicName, exact: true }).click();
    await expect(publicPage.getByRole("heading", { name: publicName, exact: true })).toBeVisible();
    await expect(publicPage.getByText(/R\$\s*180,00/)).toBeVisible();
    await expect(publicPage.getByText("Base e cabo de energia revisados.", { exact: false })).toBeVisible();
    await expect(publicPage.getByText(publicReport, { exact: true })).toBeVisible();
    await expect(publicPage.getByText(prepared.report!, { exact: false })).toHaveCount(0);
    await expect(publicPage.getByText(item.description, { exact: false })).toHaveCount(0);
    await expect(publicPage.getByText(prepared.donorEmail, { exact: false })).toHaveCount(0);
    const photo = publicPage.getByRole("img", { name: publicName });
    await expect(photo).toBeVisible();
    await expect.poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await testInfo.attach("produto-publicado", { body: await publicPage.screenshot(), contentType: "image/png" });
    await publicContext.close();
  });
});
