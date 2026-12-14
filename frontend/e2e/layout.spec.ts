import { expect, test, type Locator, type Page, type TestInfo } from "@playwright/test";
import { adminURL, login, qa, type Account } from "./support";

const widths = [360, 390, 768, 1024, 1440];

async function checkViewport(page: Page, control: Locator) {
  await expect(control).toBeVisible();
  await control.scrollIntoViewIfNeeded();
  const bounds = await control.boundingBox();
  const viewport = page.viewportSize();
  expect(bounds).not.toBeNull();
  expect(viewport).not.toBeNull();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(viewport!.width + 1);
  const sizes = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    viewport: document.documentElement.clientWidth,
  }));
  expect(sizes.content).toBeLessThanOrEqual(sizes.viewport + 1);
}

async function checkWidths(page: Page, control: Locator, name: string, info: TestInfo) {
  for (const width of widths) {
    await test.step(`${name} em ${width}px`, async () => {
      await page.setViewportSize({ width, height: 900 });
      await checkViewport(page, control);
      await info.attach(`${name}-${width}.png`, {
        body: await page.screenshot(),
        contentType: "image/png",
      });
    });
  }
}

test("checkout e pedido Pix se ajustam às cinco larguras", async ({ page }, info) => {
  const { buyer, itemId } = qa<{ buyer: Account; itemId: number }>("buyer_fixture");
  await login(page, buyer);
  await page.goto(`/painel/compra/${itemId}/`);

  const points = page.getByRole("spinbutton", { name: /Pontos a usar/ });
  const max = page.getByRole("button", { name: "Usar o máximo" });
  await page.setViewportSize({ width: 360, height: 900 });
  await points.focus();
  await page.keyboard.press("Tab");
  await expect(max).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(points).toHaveValue("1050");
  const reserve = page.getByRole("button", { name: "Reservar e continuar" });
  await checkWidths(page, reserve, "checkout", info);

  await reserve.click();
  await page.getByRole("button", { name: /Gerar Pix/ }).click();
  const code = page.getByRole("textbox", { name: "Pix copia e cola (Sandbox)" });
  await expect(code).toHaveValue("REHARD QA ONLY");
  await expect(page.getByRole("img", { name: "QR Code Pix de teste" })).toBeVisible();
  await checkWidths(page, code, "pedido-pix", info);
});

test("fila do laboratório e entrada administrativa se ajustam às cinco larguras", async ({ page }, info) => {
  const technician = qa<Account>("account", { profile: "technician" });
  await login(page, technician);
  await page.goto("/painel/laboratorio/triagem/");

  const filter = page.getByRole("button", { name: "Recebidas", exact: true });
  await page.setViewportSize({ width: 360, height: 900 });
  await filter.focus();
  await page.keyboard.press("Space");
  await expect(filter).toHaveAttribute("aria-pressed", "true");
  await checkWidths(page, filter, "fila-laboratorio", info);

  await page.context().clearCookies();
  await page.goto(adminURL("/admin/"));
  const email = page.getByLabel(/^E-mail:/i);
  await expect(email).toBeEditable();
  await checkWidths(page, page.getByRole("button", { name: "Acessar" }), "entrada-admin", info);
});
