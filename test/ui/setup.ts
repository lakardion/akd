import { execFileSync } from 'node:child_process';

/** Makes the tables and replaces all the data with the demo data of today. */
export default function setup() {
  const env = {
    ...process.env,
    MIGRATION_DATABASE_URL: process.env.TEST_UI_DATABASE_URL,
  };
  for (const args of [
    ['scripts/migrate.ts'],
    ['scripts/seed-demo.ts', '--reset'],
  ])
    execFileSync(process.execPath, args, { env, stdio: 'inherit' });
}
