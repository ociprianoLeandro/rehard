import { expect, test } from "@playwright/test";
import { qa, type Account } from "./support";

test("Django Admin e seus arquivos estáticos são acessíveis pela origem do frontend", async ({ page, request, baseURL }) => {
  await page.goto("/admin/");
  await expect(page.locator("form#login-form")).toBeVisible();
  const css = await request.get("/static/admin/css/base.css");
  expect(css.ok()).toBeTruthy();
  expect(css.headers()["content-type"]).toContain("text/css");
  expect(await css.text()).toContain("body");
  const admin = qa<Account>("account", { profile: "admin" });
  await page.getByLabel(/e-mail/i).fill(admin.email);
  await page.getByLabel(/senha/i).fill(admin.password);
  await page.getByRole("button", { name: "Acessar", exact: true }).click();
  await expect(page).toHaveURL(new URL("/admin/", baseURL!).toString());
  await expect(page.locator("#content-main")).toBeVisible();
});
