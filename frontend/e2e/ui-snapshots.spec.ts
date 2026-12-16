import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test, type Page } from "@playwright/test";
import { login, qa, type Account } from "./support";

// Capturas de referência visual (antes/depois) do docs/UI-UX-IMPROVEMENTS.md.
// Só roda quando UI_SNAPSHOTS aponta para a pasta de saída:
//   UI_SNAPSHOTS=../docs/ui-ux/depois npm run test:e2e -- ui-snapshots.spec.ts
const output = process.env.UI_SNAPSHOTS;
const widths = [390, 1440];

test.skip(!output, "Defina UI_SNAPSHOTS para gerar as capturas.");
test.describe.configure({ mode: "serial" });
test.setTimeout(300_000);

async function capture(page: Page, name: string) {
  mkdirSync(output!, { recursive: true });
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(output!, `${name}-${width}.png`), fullPage: true });
  }
}

async function settle(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  await page.getByRole("status").filter({ hasText: /^Carregando/ }).waitFor({ state: "detached" }).catch(() => {});
}

test("áreas pública, do usuário e técnica", async ({ page, browser }) => {
  const catalog = qa<{ gpu: { id: number } }>("donor_catalog");

  for (const [name, path] of [
    ["home", "/"],
    ["catalogo", "/catalogo/"],
    ["produto", `/catalogo/${catalog.gpu.id}/`],
    ["login", "/login/"],
    ["cadastro", "/cadastro/"],
  ] as const) {
    await settle(page, path);
    await capture(page, name);
  }

  const user = qa<Account>("account", { profile: "user" });
  const seeded = qa<{ creditedDonationId: number; receivedDonationId: number }>("donor_wallet_seed", {
    email: user.email,
  });
  await login(page, user);
  for (const [name, path] of [
    ["painel", "/painel/"],
    ["doacoes", "/painel/doacoes/"],
    ["doacao-detalhe", `/painel/doacoes/${seeded.creditedDonationId}/`],
    ["doacao-nova", "/painel/doacoes/nova/"],
    ["carteira", "/painel/carteira/"],
    ["compra", `/painel/compra/${catalog.gpu.id}/`],
    ["pedidos", "/painel/pedidos/"],
  ] as const) {
    await settle(page, path);
    await capture(page, name);
  }
  const order = page.getByRole("main").getByRole("link", { name: /^#\d+/ }).first();
  if (await order.count()) {
    await order.click();
    await page.waitForURL(/\/painel\/pedidos\/\d+\/$/);
    await page.getByRole("heading", { level: 1, name: /^Pedido #/ }).waitFor();
    await capture(page, "pedido-detalhe");
  }

  const technician = qa<Account>("account", { profile: "technician" });
  const lab = await browser.newPage();
  await login(lab, technician);
  for (const [name, path] of [
    ["triagem-fila", "/painel/laboratorio/triagem/"],
    ["triagem-detalhe", `/painel/laboratorio/triagem/${seeded.receivedDonationId}/`],
    ["laboratorio", "/painel/laboratorio/"],
  ] as const) {
    await settle(lab, path);
    if (name === "laboratorio") {
      const all = lab.getByRole("tab", { name: "Todos", exact: true });
      await all.click();
      const first = lab.getByRole("button", { name: /^#\d+ ·/ }).first();
      await first.waitFor();
      await first.click();
      await lab.getByRole("heading", { level: 3, name: /Histórico/ }).waitFor();
    }
    await capture(lab, name);
  }
  await lab.close();
});
