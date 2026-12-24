import { bindings, defineConfig } from 'cf/config';

export default defineConfig(({ mode }) => ({
  worker: {
    name: 'akd',
    compatibilityDate: '2026-12-23',
    compatibilityFlags: ['nodejs_compat'],
    entrypoint: 'src/server/index.ts',
    observability: { enabled: true },
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*'],
    },
    env: {
      ACCESS_TEAM_DOMAIN: bindings.text(
        'https://aged-salad-f2fe.cloudflareaccess.com',
      ),
      ACCESS_AUD: bindings.text(
        'c4f9d23a9443b08be688ab353b6b3bb24404136ff9bc97b71b263a00d805db32',
      ),
      /** Declared in development only: a deploy must not require it. */
      DEV_USER_EMAIL: mode === 'development' && bindings.secret(),
      HYPERDRIVE: bindings.hyperdrive({
        id: 'cb7413f1180a4b9fb73cb5340dd12b5f',
      }),
    },
  },
}));
