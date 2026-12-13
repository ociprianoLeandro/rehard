import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { login, qa, uploadPNG, type Account } from "./support";

type Product = { id: number; name: string; publicReport: string; internalReport: string };
type CatalogFixture = { token: string; gpu: Product; monitor: Product };
type WalletFixture = { creditedDonationId: number; receivedDonationId: number };

const privateDonation = (id: number) => `/painel/doacoes/${id}/`;
const productDetail = (id: number) => `/catalogo/${id}/`;

async function expectImageLoaded(image: Locator) {
  await image.scrollIntoViewIfNeeded();
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
}

async function showCatalogFilters(main: Locator) {
  const toggle = main.getByRole("button", { name: /^Filtros/ });
  if (await toggle.isVisible()) await toggle.click();
  await expect(main.getByRole("combobox", { name: "Categoria", exact: true })).toBeVisible();
}

test("visitante navega, pesquisa, filtra e confere detalhes e galeria públicos", async ({ page }, testInfo) => {
  const { token, gpu, monitor } = qa<CatalogFixture>("donor_catalog");
  const main = page.getByRole("main");
  await page.goto("/");
  await expect(main.getByRole("heading", { name: "Tecnologia em circulação.", exact: true })).toBeVisible();
  await expectImageLoaded(main.getByRole("img", { name: "Computador compacto, gabinete aberto e componentes em uma composição ilustrativa" }));
  await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("link", { name: "Catálogo" }).click();
  await expect(main.getByRole("heading", { name: "Catálogo" })).toBeVisible();

  const search = main.getByRole("searchbox", { name: "Buscar produtos" });
  await search.fill(token);
  await search.press("Enter");
  await expect(page).toHaveURL(new RegExp(`q=${token}`));
  await expect(main.getByRole("link", { name: gpu.name })).toBeVisible();
  await expect(main.getByRole("link", { name: monitor.name })).toBeVisible();
  await expect(main.getByText("2 produtos encontrados")).toBeVisible();

  await showCatalogFilters(main);
  await main.getByRole("combobox", { name: "Categoria", exact: true }).selectOption("placa-de-video");
  await main.getByRole("checkbox", { name: "A: funcionando, pouco uso" }).check();
  await main.getByLabel("Mínimo").fill("240");
  await main.getByLabel("Máximo").fill("230");
  await main.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(main.getByText("O preço mínimo não pode ser maior que o máximo.")).toBeVisible();
  await main.getByLabel("Mínimo").fill("200");
  await main.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(page).toHaveURL(/category=placa-de-video.*condition=A.*min_price=200.*max_price=230/);
  await expect(main.getByText("1 produto encontrado")).toBeVisible();
  await expect(main.getByRole("link", { name: monitor.name })).toHaveCount(0);
  await main.getByRole("link", { name: gpu.name }).click();

  await expect(page).toHaveURL(new RegExp(`${productDetail(gpu.id)}$`));
  await expect(main.getByRole("heading", { name: gpu.name })).toBeVisible();
  await expect(main.getByText("R$ 229,90", { exact: true })).toBeVisible();
  await expect(main.getByText("Revisado para uso em bancada.", { exact: false })).toBeVisible();
  await expect(main.getByText(gpu.publicReport)).toBeVisible();
  await expect(main.getByText(gpu.internalReport)).toHaveCount(0);

  const productPhoto = main.getByRole("img", { name: gpu.name });
  const firstPhoto = main.getByRole("button", { name: "Ver foto 1 de 2" });
  const secondPhoto = main.getByRole("button", { name: "Ver foto 2 de 2" });
  await expectImageLoaded(productPhoto);
  const firstSource = await productPhoto.getAttribute("src");
  await expect(firstPhoto).toHaveAttribute("aria-pressed", "true");
  await secondPhoto.focus();
  await secondPhoto.press("Enter");
  await expect(secondPhoto).toHaveAttribute("aria-pressed", "true");
  await expect(firstPhoto).toHaveAttribute("aria-pressed", "false");
  await expect(productPhoto).not.toHaveAttribute("src", firstSource ?? "");
  await expectImageLoaded(productPhoto);
  await testInfo.attach("catálogo-detalhe-segunda-foto", { body: await page.screenshot(), contentType: "image/png" });
  const zoom = main.getByRole("button", { name: "Ampliar foto" });
  await zoom.click();
  const photoDialog = main.getByRole("dialog", { name: `Foto de ${gpu.name}` });
  await expect(photoDialog.getByRole("button", { name: "Fechar" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(photoDialog).toBeHidden();
  await expect(zoom).toBeFocused();

  await page.goBack();
  await expect(main.getByText("1 produto encontrado")).toBeVisible();
  await main.getByRole("button", { name: "Limpar tudo" }).click();
  await expect(page).toHaveURL(/\/catalogo\/$/);
  await search.fill(`sem-resultado-${token}`);
  await main.getByRole("button", { name: "Buscar", exact: true }).click();
  await expect(main.getByRole("heading", { name: "Nenhum produto encontrado" })).toBeVisible();
});

test("visitante vê validações no login e no cadastro, com consentimento obrigatório", async ({ page }, testInfo) => {
  await page.goto("/login/");
  const email = page.getByLabel("E-mail", { exact: true });
  const password = page.getByLabel("Senha", { exact: true });
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAttribute("aria-invalid", "true");
  await expect(email).toHaveAccessibleDescription(/campo/i);

  await email.fill("endereco-invalido");
  await password.fill(`Q4!${randomUUID()}`);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(email).toHaveAccessibleDescription(/válido/i);
  await email.fill(`inexistente-${randomUUID()}@example.invalid`);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByText("E-mail ou senha inválidos.")).toBeVisible();

  await page.getByRole("link", { name: "Criar conta", exact: true }).click();
  const create = page.getByRole("button", { name: "Criar minha conta" });
  const name = page.getByLabel("Nome completo");
  const confirmation = page.getByLabel("Confirmar senha");
  const consent = page.getByRole("checkbox", { name: /Autorizo o tratamento/ });
  const candidateEmail = `validacao-${randomUUID()}@example.invalid`;
  await create.click();
  await expect(consent).toBeFocused();
  await expect(consent).toHaveAccessibleDescription("É preciso aceitar o termo para criar a conta.");
  await consent.check();
  await create.click();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(password).toHaveAttribute("aria-invalid", "true");

  await name.fill("Pessoa Validação");
  await email.fill(candidateEmail);
  await password.fill("1234");
  await confirmation.fill("1235");
  await create.click();
  await expect(confirmation).toBeFocused();
  await expect(confirmation).toHaveAccessibleDescription("As senhas não coincidem.");
  await confirmation.fill("1234");
  await create.click();
  await expect(password).toHaveAccessibleDescription(/curta|comum|numérica/);
  expect(qa("donor_account_state", { email: candidateEmail })).toBeNull();
  await testInfo.attach("cadastro-validação", { body: await page.screenshot(), contentType: "image/png" });
});

test("visitante é redirecionado ao login ao abrir páginas privadas", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("banner").getByRole("link", { name: "Quero doar" }).click();
  await expect(page).toHaveURL(/\/login\/\?next=%2Fpainel%2Fdoacoes%2Fnova%2F$/);
  for (const path of ["/painel/", "/painel/doacoes/", "/painel/carteira/", "/painel/pedidos/", "/painel/laboratorio/"]) {
    await test.step(path, async () => {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: "Entrar no reHard" })).toBeVisible();
      expect(new URL(page.url()).searchParams.get("next")).toBe(path);
    });
  }
});

test("doador cria conta na UI, mantém sessão, sai e entra novamente", async ({ page }, testInfo) => {
  const email = `cadastro-${randomUUID()}@example.invalid`;
  const password = `Kv6!${randomUUID()}`;
  await page.goto("/painel/doacoes/");
  await page.getByRole("link", { name: "Criar conta", exact: true }).click();
  await page.getByLabel("Nome completo").fill("Doadora QA");
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  const passwordInput = page.getByLabel("Senha", { exact: true });
  await passwordInput.fill(password);
  await page.getByRole("button", { name: "Mostrar senha" }).click();
  await expect(passwordInput).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Ocultar senha" }).click();
  await expect(passwordInput).toHaveAttribute("type", "password");
  await page.getByLabel("Confirmar senha").fill(password);
  await page.getByRole("checkbox", { name: /Autorizo o tratamento/ }).check();
  await page.getByRole("button", { name: "Criar minha conta" }).click();
  await expect(page).toHaveURL(/\/painel\/doacoes\/$/);
  await expect(page.getByRole("heading", { name: "Minhas doações" })).toBeVisible();
  expect(qa("donor_account_state", { email })).toEqual({
    name: "Doadora QA", role: "USER", consented: true, consentVersion: "1.0",
  });

  await page.reload();
  await expect(page.getByRole("heading", { name: "Minhas doações" })).toBeVisible();
  const secondTab = await page.context().newPage();
  await secondTab.goto("/painel/");
  await expect(secondTab.getByRole("heading", { name: "Olá, Doadora." })).toBeVisible();
  await expect(secondTab.getByText(email, { exact: false })).toBeVisible();
  await secondTab.close();
  await testInfo.attach("sessão-doador", { body: await page.screenshot(), contentType: "image/png" });

  await page.getByRole("button", { name: "Sair" }).click();
  await expect(page.getByRole("heading", { name: "Entrar no reHard" })).toBeVisible();
  await page.goto("/painel/doacoes/");
  await expect(page).toHaveURL(/\/login\/\?next=/);
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/painel\/doacoes\/$/);
  await expect(page.getByRole("heading", { name: "Minhas doações" })).toBeVisible();
});

test("doador valida fotos e versões do termo, acompanha e cancela a própria doação", async ({ page, browser }, testInfo) => {
  const owner = qa<Account>("account");
  const other = qa<Account>("account");
  const version = qa<string>("donor_terms_version");
  const description = `Monitor doado ${randomUUID()}`;
  const main = page.getByRole("main");
  const next = main.getByRole("button", { name: "Continuar" });
  const submit = main.getByRole("button", { name: "Confirmar doação" });
  const terms = main.getByRole("checkbox", { name: "Li e aceito o termo de doação." });
  const photos = main.getByLabel("Fotografias do equipamento");

  await login(page, owner);
  // Simula um formulário aberto antes da troca do termo. O Django rejeita o envio da versão antiga.
  let serveStaleTerms = true;
  await page.route("**/api/donations/registration/", async (route) => {
    if (!serveStaleTerms) return route.continue();
    const response = await route.fetch();
    const registration = await response.json();
    await route.fulfill({ status: response.status(), json: { ...registration, terms: { ...registration.terms, version: "qa-antiga" } } });
  });
  await page.getByRole("link", { name: "Registrar doação" }).click();
  await expect(main.getByRole("heading", { name: "Equipamento", exact: true })).toBeVisible();
  serveStaleTerms = false;
  await next.click();
  await expect(main.getByText("Selecione uma categoria.")).toBeVisible();
  await expect(main.getByText("Descreva o equipamento.")).toBeVisible();
  const category = main.getByLabel("Categoria", { exact: true });
  await expect(category).toBeFocused();
  await expect(category).toHaveAccessibleDescription("Selecione uma categoria.");
  await category.selectOption({ label: "Monitor" });
  await main.getByLabel("Descrição do equipamento").fill(description);
  await next.click();
  await next.click();
  await expect(main.getByText("Selecione pelo menos uma foto.")).toBeVisible();
  await expect(main.getByLabel("Defeito relatado")).toHaveAttribute("aria-invalid", "true");
  await main.getByRole("button", { name: "Informar que não há defeito aparente" }).click();
  await expect(main.getByLabel("Defeito relatado")).toHaveValue("Sem defeito aparente");
  await main.getByLabel("Condição declarada").fill("Marcas superficiais no suporte do monitor.");

  await photos.setInputFiles({ name: "manual.txt", mimeType: "text/plain", buffer: Buffer.from("fixture") });
  await expect(main.getByText("O arquivo manual.txt tem uma extensão inválida.")).toBeVisible();
  await photos.setInputFiles({ name: "vazia.png", mimeType: "image/png", buffer: Buffer.alloc(0) });
  await expect(main.getByText("O arquivo vazia.png está vazio.")).toBeVisible();
  await photos.setInputFiles({ name: "grande.png", mimeType: "image/png", buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  await expect(main.getByText("O arquivo grande.png excede 5 MiB.")).toBeVisible();
  await photos.setInputFiles(Array.from({ length: 6 }, (_, index) => uploadPNG(`quantidade-${index}.png`)));
  await expect(main.getByText("Envie até 5 fotos.")).toBeVisible();

  const dragged = uploadPNG("arrastada.png");
  const dataTransfer = await page.evaluateHandle(({ name, mimeType, bytes }) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([Uint8Array.from(bytes)], name, { type: mimeType }));
    return transfer;
  }, { name: dragged.name, mimeType: dragged.mimeType, bytes: [...dragged.buffer] });
  await photos.dispatchEvent("dragover", { dataTransfer });
  await photos.dispatchEvent("drop", { dataTransfer });
  await dataTransfer.dispose();
  await expect(main.getByText("1 de 5")).toBeVisible();
  await main.getByRole("button", { name: "Remover arrastada.png" }).click();
  await photos.setInputFiles([uploadPNG("frente.png"), uploadPNG("verso.png")]);
  await expect(main.getByText("2 de 5")).toBeVisible();
  await next.click();
  await expect(main.getByText("Versão qa-antiga")).toBeVisible();
  await next.click();
  await expect(terms).toHaveAccessibleDescription("Aceite o termo de doação para continuar.");
  await terms.check();
  await next.click();
  await submit.click();
  await expect(main.getByText("O termo de doação foi atualizado. Leia e aceite a nova versão.")).toBeVisible();
  await expect(main.getByText(`Versão ${version}`, { exact: true })).toBeVisible();
  await expect(terms).not.toBeChecked();
  expect(qa("donor_donation_count", { email: owner.email })).toBe(0);
  await testInfo.attach("termo-atualizado", { body: await page.screenshot(), contentType: "image/png" });

  await main.getByRole("button", { name: "Voltar" }).click();
  await main.getByRole("button", { name: "Remover verso.png" }).click();
  await photos.setInputFiles({ name: "corrompida.png", mimeType: "image/png", buffer: Buffer.from("arquivo de teste sem imagem") });
  await next.click();
  await terms.check();
  await next.click();
  await submit.click();
  await expect(main.getByText(/corrompida ou o conteúdo não corresponde/)).toBeVisible();
  expect(qa("donor_donation_count", { email: owner.email })).toBe(0);
  await main.getByRole("button", { name: "Remover corrompida.png" }).click();
  await photos.setInputFiles(uploadPNG("verso.png"));
  await expect(main.getByText("2 de 5")).toBeVisible();
  await next.click();
  await expect(terms).toBeChecked();
  await next.click();
  await expect(main.getByText(`Aceito · versão ${version}`, { exact: true })).toBeVisible();
  await submit.click();
  await expect(main.getByRole("heading", { name: /Doação nº \d+ cadastrada/ })).toBeFocused();
  await main.getByRole("link", { name: "Ver detalhes da doação" }).click();
  await expect(main.getByRole("heading", { name: /Doação #\d+/ })).toBeVisible();
  const donationId = Number(new URL(page.url()).pathname.split("/").at(-2));
  await expect(main.getByText(description)).toBeVisible();
  await expect(main.getByText("Marcas superficiais no suporte do monitor.", { exact: true })).toBeVisible();
  const timeline = main.getByRole("heading", { name: "Linha do tempo" }).locator("..");
  await expect(timeline.getByText("Cadastrada")).toBeVisible();
  const downloadLink = main.getByRole("link", { name: "Baixar foto 1" });
  const downloadUrl = await downloadLink.getAttribute("href");
  const downloadPromise = page.waitForEvent("download");
  await downloadLink.click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(new RegExp(`^doacao-${donationId}-foto-\\d+\\.png$`));
  expect(await download.failure()).toBeNull();
  const expectedState = {
    email: owner.email, description, status: "REGISTERED", termsVersion: version,
    termsAccepted: true, photoCount: 2, history: ["REGISTERED"],
  };
  expect(qa("donor_donation_state", { id: donationId })).toEqual(expectedState);

  const otherContext = await browser.newContext({ baseURL: new URL(page.url()).origin });
  try {
    const otherPage = await otherContext.newPage();
    await login(otherPage, other);
    await otherPage.getByRole("link", { name: "Minhas doações" }).click();
    await expect(otherPage.getByRole("heading", { name: "Minhas doações" })).toBeVisible();
    await expect(otherPage.getByText(description)).toHaveCount(0);
    await otherPage.goto(privateDonation(donationId));
    await expect(otherPage.getByText("Doação não encontrada.")).toBeVisible();
    await expect(otherPage.getByRole("button", { name: "Cancelar doação" })).toHaveCount(0);
    expect((await otherPage.goto(downloadUrl!))?.status()).toBe(404);
    expect(qa("donor_donation_state", { id: donationId })).toEqual(expectedState);
  } finally {
    await otherContext.close();
  }

  const cancel = main.getByRole("button", { name: "Cancelar doação" });
  const confirmation = page.getByRole("dialog", { name: "Cancelar esta doação?" });
  await cancel.click();
  await expect(confirmation.getByRole("button", { name: "Manter doação" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirmation).toBeHidden();
  await expect(cancel).toBeFocused();
  expect(qa("donor_donation_state", { id: donationId })).toEqual(expectedState);
  await cancel.click();
  await confirmation.getByRole("button", { name: "Confirmar cancelamento" }).click();
  await expect(confirmation).toBeHidden();
  await expect(timeline.getByText("Cancelada")).toBeVisible();
  await expect(cancel).toHaveCount(0);
  expect(qa("donor_donation_state", { id: donationId })).toEqual({
    ...expectedState, status: "CANCELLED", history: ["REGISTERED", "CANCELLED"],
  });
  await main.getByRole("link", { name: "Minhas doações" }).click();
  await main.getByRole("button", { name: "Canceladas" }).click();
  await expect(main.getByRole("link", { name: new RegExp(description) })).toBeVisible();
  await testInfo.attach("doação-cancelada", { body: await page.screenshot(), contentType: "image/png" });
});

test("doador confere saldo total, comprometido, disponível, extrato e histórico após recebimento", async ({ page }, testInfo) => {
  const account = qa<Account>("account");
  const fixture = qa<WalletFixture>("donor_wallet_seed", { email: account.email });
  await login(page, account);
  const main = page.getByRole("main");
  const dashboardWallet = main.getByRole("region", { name: "Carteira de pontos" });
  await expect(dashboardWallet.getByText("80 pts", { exact: true })).toBeVisible();
  await expect(dashboardWallet.getByText("120 pts", { exact: true })).toBeVisible();
  await expect(dashboardWallet.getByText("40 pts", { exact: true })).toBeVisible();
  await expect(main.getByRole("region", { name: "Próximas ações" }).getByRole("link", { name: "Ver pedido" })).toHaveAttribute("href", /\/painel\/pedidos\/\d+\//);
  await expect(main.getByRole("region", { name: "Pedidos recentes" }).getByText("Aguardando pagamento", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Carteira" }).click();
  await expect(main.getByRole("heading", { name: "Carteira de pontos" })).toBeVisible();
  const balance = main.getByText("Saldo total de pontos", { exact: true }).locator("..");
  await expect(balance.getByText("120", { exact: true })).toBeVisible();
  await expect(main.getByText("80 disponíveis para compras", { exact: false })).toBeVisible();
  await expect(main.getByText("40 comprometidos em reserva", { exact: false })).toBeVisible();
  const credits = main.getByRole("button", { name: "Créditos" });
  await credits.click();
  await expect(credits).toHaveAttribute("aria-pressed", "true");
  await expect(main.getByText(`Triagem da doação #${fixture.creditedDonationId} concluída`, { exact: false })).toBeVisible();
  await expect(main.getByText("+120", { exact: true })).toBeVisible();
  await testInfo.attach("carteira-com-reserva", { body: await page.screenshot(), contentType: "image/png" });
  await main.getByRole("button", { name: "Débitos" }).click();
  await expect(main.getByText("Nenhuma movimentação neste filtro.")).toBeVisible();
  expect(qa("donor_wallet_state", { email: account.email })).toEqual({
    balance: 120, committed: 40, available: 80,
    movements: [{ kind: "DONATION_CREDIT", points: 120, donation_id: fixture.creditedDonationId }],
  });

  await main.getByRole("button", { name: "Todos" }).click();
  await main.getByRole("link", { name: `Doação #${fixture.creditedDonationId}` }).click();
  await expect(main.getByRole("heading", { name: `Doação #${fixture.creditedDonationId}` })).toBeVisible();
  await expect(main.getByRole("button", { name: "Cancelar doação" })).toHaveCount(0);
  await main.getByRole("link", { name: "Minhas doações" }).click();
  await main.getByRole("link", { name: /Equipamento QA já recebido/ }).click();
  await expect(main.getByRole("heading", { name: `Doação #${fixture.receivedDonationId}` })).toBeVisible();
  await expect(main.getByText("Recebimento físico", { exact: true })).toBeVisible();
  await expect(main.getByRole("button", { name: "Cancelar doação" })).toHaveCount(0);
  expect(qa("donor_donation_state", { id: fixture.receivedDonationId })).toMatchObject({
    status: "RECEIVED", history: ["REGISTERED", "RECEIVED"],
  });
});

async function expectFits(page: Page, controls: Locator[]) {
  for (const control of controls) await expect(control).toBeVisible();
  const { width, scrollWidth } = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(scrollWidth, `Rolagem horizontal em ${new URL(page.url()).pathname}`).toBeLessThanOrEqual(width);
  for (const control of controls) {
    const bounds = await control.boundingBox();
    expect(bounds, `Limites de ${control}`).not.toBeNull();
    if (bounds) {
      expect(bounds.x, `Limite esquerdo de ${control}`).toBeGreaterThanOrEqual(-1);
      expect(bounds.x + bounds.width, `Limite direito de ${control}`).toBeLessThanOrEqual(width + 1);
    }
  }
}

test.describe("Responsividade e acessibilidade básica do site e painel doador", () => {
  let catalog: CatalogFixture;
  test.beforeAll(() => {
    catalog = qa<CatalogFixture>("donor_catalog");
  });

  for (const width of [360, 390, 430, 768, 1024, 1440, 1920]) {
    test(`${width}px`, async ({ page }, testInfo) => {
      const account = qa<Account>("account");
      const main = page.getByRole("main");
      await page.setViewportSize({ width, height: 900 });

      await test.step("Home, catálogo e detalhes", async () => {
        await page.goto("/");
        const skip = page.getByRole("link", { name: "Ir para o conteúdo" });
        await page.keyboard.press("Tab");
        await expect(skip).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(main).toBeFocused();
        const catalogLink = page.getByRole("navigation", { name: "Navegação principal" }).getByRole("link", { name: "Catálogo" });
        await expectFits(page, [catalogLink, main.getByRole("link", { name: "Quero doar" })]);
        await catalogLink.click();
        const search = main.getByRole("searchbox", { name: "Buscar produtos" });
        const searchButton = main.getByRole("button", { name: "Buscar", exact: true });
        await expectFits(page, [search, searchButton]);
        await search.fill(catalog.token);
        await search.press("Tab");
        await expect(searchButton).toBeFocused();
        await searchButton.press("Enter");
        // O item mais recente já aparece sem filtro; esperar a busca entrar na URL evita
        // abrir os filtros antes de o formulário ser remontado com a nova consulta.
        await expect(page).toHaveURL(new RegExp(`[?&]q=${catalog.token}`));
        const details = main.getByRole("link", { name: catalog.gpu.name });
        await expect(details).toBeVisible();
        await showCatalogFilters(main);
        await expectFits(page, [
          main.getByRole("combobox", { name: "Categoria", exact: true }),
          main.getByLabel("Mínimo"),
          main.getByRole("button", { name: "Aplicar filtros" }),
        ]);
        await details.click();
        const buy = main.getByRole("link", { name: "Comprar" });
        await expect(buy).toBeVisible();
        await expectFits(page, [buy, main.getByRole("button", { name: "Ver foto 2 de 2" })]);
      });

      await test.step("Login, cadastro e mensagens", async () => {
        await page.goto("/login/");
        const email = main.getByLabel("E-mail", { exact: true });
        const signIn = main.getByRole("button", { name: "Entrar", exact: true });
        await expectFits(page, [email, signIn]);
        await signIn.click();
        await expect(email).toHaveAccessibleDescription(/campo/i);
        await expectFits(page, [main.locator("#email-error")]);
        await main.getByRole("link", { name: "Criar conta", exact: true }).click();
        const consent = main.getByRole("checkbox", { name: /Autorizo o tratamento/ });
        const create = main.getByRole("button", { name: "Criar minha conta" });
        await expectFits(page, [main.getByLabel("Nome completo"), consent, create]);
        await create.press("Enter");
        await expect(consent).toBeFocused();
        await expectFits(page, [main.getByText("É preciso aceitar o termo para criar a conta.")]);
      });

      await test.step("Painel, doações, formulário e carteira", async () => {
        await login(page, account);
        const navigation = page.getByRole("navigation", { name: "Área do doador" });
        const donations = navigation.getByRole("link", { name: "Minhas doações" });
        await expectFits(page, [donations, main.getByRole("link", { name: "Registrar doação" }), page.getByRole("button", { name: "Sair" })]);
        await donations.click();
        const startDonation = main.getByRole("link", { name: "Nova doação", exact: true });
        await expect(startDonation).toBeVisible();
        await expect(donations).toHaveAttribute("aria-current", "page");
        await expectFits(page, [startDonation]);
        await startDonation.click();
        const category = main.getByLabel("Categoria", { exact: true });
        const description = main.getByLabel("Descrição do equipamento");
        await expect(category).toBeVisible();
        await expectFits(page, [category, description, main.getByRole("button", { name: "Continuar" })]);
        await category.focus();
        await category.press("Tab");
        await expect(description).toBeFocused();
        await testInfo.attach(`formulário-doação-${width}px`, { body: await page.screenshot(), contentType: "image/png" });
        await navigation.getByRole("link", { name: "Carteira" }).click();
        await expect(main.getByText("0 disponíveis para compras")).toBeVisible();
        await expectFits(page, [main.getByRole("heading", { name: "Carteira de pontos" }), main.getByRole("button", { name: "Débitos" })]);
      });
    });
  }
});
