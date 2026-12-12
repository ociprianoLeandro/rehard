import { expect, test } from "@playwright/test";

test("Django Admin e seus arquivos estáticos são acessíveis pela origem do frontend", async ({ page, request }) => {
  await page.goto("/admin/");
  await expect(page.locator("form#login-form")).toBeVisible();
  const css = await request.get("/static/admin/css/base.css");
  expect(css.ok()).toBeTruthy();
  expect(css.headers()["content-type"]).toContain("text/css");
  expect(await css.text()).toContain("body");
});
