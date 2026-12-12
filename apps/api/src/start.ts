import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';

const rootDir = process.cwd();
const prismaCli = path.resolve(rootDir, 'node_modules/prisma/build/index.js');
const schemaPath = path.resolve(rootDir, 'apps/api/prisma/schema.prisma');
const seedScript = path.resolve(rootDir, 'apps/api/dist/db/seed.js');
const workerScript = path.resolve(rootDir, 'apps/api/dist/worker.js');
const serverScript = path.resolve(rootDir, 'apps/api/dist/server.js');

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function runSyncStep(label: string, args: string[]): boolean {
  const result = spawnSync(process.execPath, args, {
    stdio: 'inherit',
    env: process.env,
  });
  if (result.error) {
    console.error(`[start] ${label} failed to spawn:`, result.error.message);
    return false;
  }
  if (result.status !== 0) {
    console.error(`[start] ${label} exited with code ${result.status ?? 1}`);
    return false;
  }
  return true;
}

async function runMigrateWithRetry(maxAttempts = 5): Promise<void> {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const ok = runSyncStep(`prisma migrate deploy (attempt ${attempt}/${maxAttempts})`, [
      prismaCli,
      'migrate',
      'deploy',
      `--schema=${schemaPath}`,
    ]);
    if (ok) {
      return;
    }
    if (attempt < maxAttempts) {
      await sleep(3000);
    }
  }
  process.exit(1);
}

async function main(): Promise<void> {
  await runMigrateWithRetry();

  if (!runSyncStep('database seed', [seedScript])) {
    process.exit(1);
  }

  let shuttingDown = false;

  const worker = spawn(process.execPath, [workerScript], {
    stdio: 'inherit',
    env: process.env,
  });
  const server = spawn(process.execPath, [serverScript], {
    stdio: 'inherit',
    env: process.env,
  });

  const shutdown = (signal: NodeJS.Signals) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    server.kill(signal);
    worker.kill(signal);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  server.on('exit', (code) => {
    if (!shuttingDown) {
      shuttingDown = true;
      worker.kill('SIGTERM');
    }
    process.exit(code ?? 1);
  });

  worker.on('exit', (code) => {
    if (!shuttingDown) {
      console.error(`[start] worker exited unexpectedly with code ${code ?? 1}`);
      shuttingDown = true;
      server.kill('SIGTERM');
      process.exit(code ?? 1);
    }
  });
}

void main().catch((err: unknown) => {
  console.error('[start] fatal startup error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
