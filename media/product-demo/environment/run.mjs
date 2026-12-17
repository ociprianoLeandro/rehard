import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const runtime = fileURLToPath(new URL('../.qa/', import.meta.url));
const checkout = join(runtime, 'repo');
const source = join(runtime, 'source-commit');
const manifest = join(checkout, '.env.qa-e2e');
const operation = process.argv[2];

function run(program, args, options = {}) {
  const result = spawnSync(program, args, {
    cwd: root,
    encoding: 'utf8',
    stdio: 'inherit',
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${program} terminou com código ${result.status}.`);
  return result.stdout;
}

function prepareCheckout() {
  if (existsSync(source)) return;
  if (existsSync(manifest)) throw new Error('O diretório .qa já contém outro ambiente de QA.');
  const commit = run('git', ['rev-parse', '--verify', 'main^{commit}'], {
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trim();
  mkdirSync(checkout, { recursive: true });
  const archive = join(runtime, 'source.tar');
  run('git', ['archive', '--format=tar', `--output=${archive}`, commit,
    'backend', 'frontend', 'compose.qa-e2e.yaml']);
  run('tar', ['-xf', archive, '-C', checkout]);
  unlinkSync(archive);
  writeFileSync(source, `${commit}\n`, { flag: 'wx' });
  console.log(`Ambiente de gravação baseado em ${commit}.`);
}

function seed() {
  const variables = parseEnv(readFileSync(manifest, 'utf8'));
  const setup = readFileSync(new URL('./seed.py', import.meta.url), 'utf8');
  run('docker', [
    'compose', '--env-file', '.env.qa-e2e', '-f', 'compose.qa-e2e.yaml',
    '-p', variables.QA_E2E_PROJECT, 'exec', '-T', 'api', 'python',
    'manage.py', 'shell', '--command', 'import sys; exec(compile(sys.stdin.read(), "seed.py", "exec"))',
  ], { cwd: checkout, input: setup, stdio: ['pipe', 'inherit', 'inherit'] });
}

try {
  if (!['up', 'seed', 'down'].includes(operation)) {
    throw new Error('Use environment/run.mjs com up, seed ou down.');
  }
  if (operation === 'up') prepareCheckout();
  if (!existsSync(source)) throw new Error('Execute environment/run.mjs up primeiro.');
  if (operation !== 'seed') {
    run(process.execPath, [join(checkout, 'frontend/e2e/environment.mjs'), operation]);
  }
  if (operation !== 'down') seed();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
