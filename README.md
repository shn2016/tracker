# Price Tracker

Tracks prices of products on Bunnings, JB Hi-Fi and Chemist Warehouse from their product
URLs, keeps a price history, and notifies you about price drops and target prices.
Built with Next.js (App Router) on Postgres.

## Running with Docker

The whole stack (Postgres, a one-off migration job, and the app) runs with Docker Compose:

```sh
docker compose up -d --build --wait
```

Open http://localhost:3000. The services:

| Service   | What it does                                                                 |
| --------- | ---------------------------------------------------------------------------- |
| `db`      | Postgres 17 on `127.0.0.1:54340`, data kept in the `tracker-db` volume.      |
| `migrate` | Applies pending schema migrations, then exits. `app` waits for it to finish. |
| `app`     | The production Next.js server, with a healthcheck on `/api/health`.          |

Set `TRACKER_APP_PORT` / `TRACKER_DB_PORT` to use other host ports, and
`TRACKER_API_TOKEN` to require a bearer token on the mutating API routes.

One-off scripts run in the `migrate` service's image, which has the full toolchain:

```sh
docker compose run --rm migrate npm run check-prices
```

## Local development

```sh
npm install
cp .env.example .env.local   # DATABASE_URL points at the Docker database
npm run db:up                # start only Postgres
npm run db:migrate
npm run dev
```

### Importing existing data

Data from the JSON file the tracker used before Postgres can be imported once:

```sh
npm run db:import                     # data/tracker.local.json
npm run db:import -- path/to/file.json
```

The import is validated and idempotent: products already in the database are skipped,
so running it again changes nothing.

## Price checks

Each product has a next check time that adapts to how often its price changes. "Check
due" in the header (or `npm run check-prices`, or `POST /api/check-prices` from a
scheduler) checks every product whose time has come.

Failed checks are recorded. After 3 failures in a row a product is paused: the UI marks it
**No longer available** (the retailer returned 404/410 or now shows a different
product) or **Unable to check** (anything else, such as blocking or timeouts), and due
runs skip it. Refreshing it manually from its page resumes automatic checks once a check
succeeds.

## Scripts

| Script               | Purpose                                                       |
| -------------------- | ------------------------------------------------------------- |
| `npm run check`      | Lint, typecheck and run the tests.                            |
| `npm test`           | Unit and component tests (Postgres tests are skipped).        |
| `npm run test:db`    | All tests, including Postgres ones, against `tracker_test`.   |
| `npm run db:up`      | Start the Docker Postgres and wait until it is healthy.       |
| `npm run db:migrate` | Apply pending migrations to `DATABASE_URL`.                   |
| `npm run db:import`  | Import a legacy JSON data file.                               |

`npm run test:db` needs the Docker database. Each test file gets its own schema in the
`tracker_test` database, so tests never touch your data. Point `TEST_DATABASE_URL`
elsewhere to use another server.

## Code layout

- `src/app`: pages, server actions and API routes.
- `src/components`: UI. The shared `SiteHeader` holds the notification bell and "Check
  due"; each page renders it.
- `src/lib/tracker-service.ts`: the application logic (adding, checking, notifying).
- `src/lib/repository`: storage behind `TrackerRepository`, with a Postgres
  implementation and an in-memory one for tests. Both pass the same contract suite.
- `src/lib/db`: connection pool, migrations, and the JSON import.
- `src/lib/sites`: retailer-specific URL handling and page parsing.
