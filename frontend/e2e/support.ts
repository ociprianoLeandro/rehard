import { execFileSync } from "node:child_process";
import { expect, type Page } from "@playwright/test";

export type Account = { email: string; password: string };

export function qa<T>(action: string, payload: object = {}): T {
  if (!/^rehard-e2e-[0-9a-f]{12}$/.test(process.env.QA_E2E_PROJECT ?? "")) {
    throw new Error("Inicie o ambiente com npm run qa:up e use npm run test:e2e.");
  }
  const result = execFileSync(
    "docker",
    [
      "compose", "--env-file", ".env.qa-e2e", "-f", "compose.qa-e2e.yaml",
      "-p", process.env.QA_E2E_PROJECT!,
      "exec", "-T", "api", "python", "manage.py", "qa_e2e", action,
    ],
    {
      cwd: process.env.QA_E2E_ROOT,
      input: JSON.stringify(payload),
      encoding: "utf8",
      timeout: 30_000,
    },
  );
  return JSON.parse(result) as T;
}

export async function login(page: Page, account: Account) {
  await page.goto("/login/");
  await page.getByLabel("E-mail", { exact: true }).fill(account.email);
  await page.getByLabel("Senha", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/painel\//);
}

export function adminURL(path: string) {
  return new URL(path, "http://localhost:8000/admin/").toString();
}

export function uploadPNG(name = "equipamento.png") {
  return {
    name,
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAF0lEQVR4nGOQjcgkCTGMahjVkDlsNQAAuu3eAXXKQkgAAAAASUVORK5CYII=",
      "base64",
    ),
  };
}
