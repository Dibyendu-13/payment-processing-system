import { spawnSync } from 'node:child_process';
import { createConnection } from 'node:net';

function run(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, { stdio: 'inherit', shell: false, ...opts });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function waitForPort(host, port, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const socket = createConnection({ host, port }, () => {
        socket.end();
        resolve(true);
      });
      socket.on('error', () => {
        socket.destroy();
        if (Date.now() > deadline) {
          reject(new Error(`Timed out waiting for ${host}:${port}`));
          return;
        }
        setTimeout(attempt, 1000);
      });
    };
    attempt();
  });
}

async function main() {
  run('docker', ['compose', '-f', 'docker-compose.test.yml', 'up', '-d', 'postgres', 'redis']);
  await waitForPort('127.0.0.1', 5432);
  await waitForPort('127.0.0.1', 6379);
  run('npm', ['run', 'prisma:generate']);
  run('npm', ['run', 'prisma:migrate']);
  run('npm', ['run', 'test:integration']);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
