# akd

The back office of a tutoring academy: students, teachers, prices, classes, payments and debts. The UI is in Spanish.

The app is a Vite and React single-page app with a tRPC API, in one Cloudflare Worker. The data is in a Neon Postgres database, which the Worker reaches through Hyperdrive. Cloudflare Access is the login: it emails a one-time code to the addresses on its list.

## Run it on your computer

You need Node 24.2 or later, pnpm 12 and a Postgres server.

1. Start a database. With Docker:

   ```sh
   docker run -d --name akd-db -p 5432:5432 -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=akd postgres:18
   ```

2. Install, make the settings file, and create the tables:

   ```sh
   pnpm install
   cp .env.example .env
   MIGRATION_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/akd pnpm migrate
   ```

   With another server, change the connection string in `.env` too. It must have a password.

3. Start the app with `pnpm dev`. There is no login: the user is `DEV_USER_EMAIL` of `.env`.

Checks: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`. The tests run in memory. The tests of simultaneous writes need a real server and are skipped without one. Set `TEST_DATABASE_URL` to an empty database for them.

Set the time zone of the computer to Argentina. The app saves the hour of a class in Argentine time, but some pages still show dates in the time zone of the browser.

### Browser checks

`pnpm test:ui` checks the screens in Chromium with Playwright and axe. Each run creates the tables, fills them with invented data, starts the app on its own port (5299) and runs the checks.

Install the browser once:

```sh
pnpm exec playwright install chromium
```

Make a second database, apart from the one of `pnpm dev`:

```sh
docker exec akd-db createdb -U postgres akd_ui
```

Run the checks:

```sh
TEST_UI_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/akd_ui pnpm test:ui
```

The connection string needs a password. If the server asks for none, use any text.

Each run deletes all the data of that database. Never name the database of `pnpm dev`. The checks refuse a server that is not on your computer.

`scripts/seed-demo.ts` fills the development database with the same invented data. Set `MIGRATION_DATABASE_URL` and run `node scripts/seed-demo.ts`. With `--reset`, it deletes the data of that database first.

## Deploy

Never commit these values, because this repository is public:

| Variable in the shell                           | Value                                                    |
| ----------------------------------------------- | -------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | A token that can edit Workers, and the account           |
| `MIGRATION_DATABASE_URL`                        | The direct connection string of Neon, not the pooled one |

```sh
pnpm migrate
pnpm run deploy
```

`pnpm migrate` applies only the new files of `migrations/`. Do not change a file that is already applied: add a new one.

### A new Cloudflare or Neon account

1. In Neon, create a Postgres project and run `pnpm migrate`.
2. In Cloudflare, create a Hyperdrive config with the direct connection string. Turn its cache off, or the app shows old hours after a save. Put its id in `cloudflare.config.ts`.
3. Open Zero Trust and pick a team name. The free plan asks for payment details too. Add One-time PIN as an identity provider, and an Access policy with the allowed email addresses. Put `https://<team name>.cloudflareaccess.com` in `ACCESS_TEAM_DOMAIN` of `cloudflare.config.ts`.
4. Deploy. In Workers & Pages, open the Worker, then Access, then "Protect this Worker behind Access". Choose "All traffic" and the policy.
5. In Zero Trust > Access controls > Applications, open the new application and copy its Application Audience tag. Put it in `ACCESS_AUD`, and deploy again. Until then the API refuses every request.

## Add or remove a person

The list of people is in the Access policy, not in the code. No deploy is needed. In the [Cloudflare dashboard](https://dash.cloudflare.com/), go to Zero Trust > Access controls.

- **Add:** Policies > the staff policy > Edit. Add the email address and save. Every person has the same rights.
- **Remove:** take the address out of the policy and save. Then go to Applications, edit the one of akd, and choose "Revoke existing tokens". Without this step the person stays in until the session ends. The others can go on, but some must sign in again, and for a minute a login can fail.

The login page always says that it sent a code, also for an address that is not on the list.

## Backup

Neon can go back only 6 hours. Make a backup before a long break, and keep the file outside Neon. It holds personal data, so run the commands in a folder outside this repository.

`pg_dump` must not be older than the server, which is Postgres 18. These commands use the tools from Docker:

```sh
docker run --rm -v "$PWD:/backup" -w /backup postgres:18 \
  pg_dump --format=custom --file=akd.dump "$MIGRATION_DATABASE_URL"
```

To restore, create a new empty database in Neon and set `RESTORE_DATABASE_URL` to its direct connection string. Do not run `pnpm migrate` first, because the backup has the tables.

```sh
docker run --rm -v "$PWD:/backup" -w /backup postgres:18 \
  pg_restore --no-owner --no-acl --single-transaction --dbname="$RESTORE_DATABASE_URL" akd.dump
```

Then put the new connection string in the Hyperdrive config, and check that its cache is still off. The app needs no deploy. Use the same string as `MIGRATION_DATABASE_URL` from now on, or the next backup is of the old database.
