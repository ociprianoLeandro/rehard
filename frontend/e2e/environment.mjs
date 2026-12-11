import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const root = fileURLToPath(new URL("../../", import.meta.url));
const frontend = join(root, "frontend");
const envFile = join(root, ".env.qa-e2e");
const [operation, ...args] = process.argv.slice(2);

function loadEnvironment() {
  if (operation === "up" && !existsSync(envFile)) {
    const id = randomBytes(6).toString("hex");
    const variables = {
      QA_E2E_PROJECT: `rehard-e2e-${id}`,
      POSTGRES_DB: `rehard_e2e_${id}`,
      POSTGRES_PASSWORD: randomBytes(24).toString("hex"),
      DJANGO_SECRET_KEY: randomBytes(32).toString("hex"),
      ASAAS_WEBHOOK_TOKEN: randomBytes(32).toString("hex"),
    };
    writeFileSync(
      envFile,
      Object.entries(variables).map(([key, value]) => `${key}=${value}\n`).join(""),
      { flag: "wx", mode: 0o600 },
    );
  }
  if (!existsSync(envFile)) {
    throw new Error("Inicie o ambiente com npm run qa:up.");
  }
  const variables = parseEnv(readFileSync(envFile, "utf8"));
  const id = /^rehard-e2e-([0-9a-f]{12})$/.exec(variables.QA_E2E_PROJECT)?.[1];
  if (!id || variables.POSTGRES_DB !== `rehard_e2e_${id}`) {
    throw new Error("Identificação inválida no arquivo .env.qa-e2e.");
  }
  return { ...process.env, ...variables, QA_E2E_ROOT: root };
}

function execute(command, args, { cwd = root, env } = {}) {
  const result = spawnSync(command, args, { cwd, env, stdio: "inherit" });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

function requireLocalDocker() {
  const context = spawnSync("docker", ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], {
    cwd: root,
    encoding: "utf8",
  });
  if (context.error) throw context.error;
  const configuredHost = process.env.DOCKER_CONTEXT ? undefined : process.env.DOCKER_HOST;
  const endpoint = configuredHost || context.stdout?.trim() || "";
  if (!/^(unix|npipe):\/\//.test(endpoint) &&
      !/^tcp:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(endpoint)) {
    throw new Error("O Compose de QA precisa de um Docker local para as portas 3000 e 8000.");
  }
}

async function waitFor(url) {
  for (let attempt = 0; attempt < 60; attempt++) {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) }).catch(() => null);
    if (response?.ok) {
      console.log(`${url} — HTTP ${response.status}`);
      await response.body?.cancel();
      return;
    }
    await response?.body?.cancel();
    await delay(1000);
  }
  throw new Error(`Serviço indisponível em ${url}`);
}

async function main() {
  if (!["up", "down", "test"].includes(operation)) {
    throw new Error("Use npm run qa:up, npm run test:e2e ou npm run qa:down.");
  }
  if (operation === "down" && !existsSync(envFile)) return 0;
  requireLocalDocker();
  const env = loadEnvironment();
  const composeArgs = [
    "compose", "--env-file", envFile, "-f", "compose.qa-e2e.yaml",
    "-p", env.QA_E2E_PROJECT,
  ];
  const compose = (...command) => execute("docker", [...composeArgs, ...command], { env });

  if (operation === "down") {
    const status = compose("down", "--volumes", "--rmi", "local");
    if (status === 0) unlinkSync(envFile);
    return status;
  }
  if (operation === "test") {
    const running = spawnSync("docker", [...composeArgs, "ps", "--status", "running", "--services"], {
      cwd: root,
      env,
      encoding: "utf8",
    });
    const services = running.stdout?.split(/\s+/) ?? [];
    if (running.status !== 0 || !["db", "api", "web"].every((service) => services.includes(service))) {
      throw new Error("O Compose isolado precisa estar ativo. Execute npm run qa:up.");
    }
    return execute(process.execPath, [
      join(frontend, "node_modules", "@playwright", "test", "cli.js"), "test", ...args,
    ], { cwd: frontend, env });
  }

  if (compose("config", "--quiet") || compose("build")) return 1;
  if (compose("up", "-d", "--wait", "db")) return 1;
  if (compose("run", "--rm", "api", "python", "manage.py", "migrate", "--noinput")) return 1;
  if (compose("run", "--rm", "api", "python", "manage.py", "collectstatic", "--noinput")) return 1;
  if (compose("up", "-d", "api", "web")) return 1;
  await waitFor("http://localhost:8000/api/health/");
  await waitFor("http://localhost:8000/api/ready/");
  await waitFor("http://localhost:3000/");
  await waitFor("http://localhost:3000/api/ready/");
  return 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
