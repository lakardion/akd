import { defineConfig } from '@playwright/test';

const database = process.env.TEST_UI_DATABASE_URL;
if (!database) throw new Error('Set TEST_UI_DATABASE_URL.');
/** The checks delete all the data of this database. `pg` takes the host of the query before the one of the address. */
const { hostname, searchParams } = new URL(database);
if (!['127.0.0.1', 'localhost'].includes(hostname) || searchParams.has('host'))
  throw new Error('TEST_UI_DATABASE_URL must be a local database.');

const port = 5299;

export default defineConfig({
  testDir: 'test/ui',
  globalSetup: './test/ui/setup.ts',
  /** The checks write to one database. */
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${port}`,
    timezoneId: 'America/Argentina/Buenos_Aires',
    trace: 'retain-on-failure',
    /** axe must not see the colors of a popup that fades in. */
    contextOptions: { reducedMotion: 'reduce' },
  },
  webServer: {
    command: `pnpm dev --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    /** A server that already runs can have another database. */
    reuseExistingServer: false,
    /** These win over `.env`. The long email must not widen a page. */
    env: {
      CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: database,
      DEV_USER_EMAIL:
        'una.direccion.de.correo.muy.larga.para.probar@academia-de-prueba.example.com',
    },
  },
});
