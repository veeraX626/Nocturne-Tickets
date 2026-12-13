# Running Nocturne in Docker

```bash
cp .env.docker.example .env        # set POSTGRES_PASSWORD, JWT_SECRET, SEED_ADMIN_PASSWORD
docker compose up --build -d
docker compose --profile seed run --rm seed
```

Open http://localhost:8080 (or `WEB_PORT`). Emails the app sends are caught by Mailpit at http://localhost:8025 (or `MAILPIT_PORT`).

## Services

| Service | Image | Role |
| --- | --- | --- |
| `db` | `postgres:16-alpine` | the database, data in the `pgdata` volume; healthy once `pg_isready` answers |
| `migrate` | `nocturne-api` | runs `node dist/cli/migrate.js` once, then exits; starts when `db` is healthy |
| `api` | `nocturne-api` | the Express API on port 4000 (not published); starts after `migrate` succeeds; health-checked on `/api/health` |
| `mailpit` | `axllent/mailpit:v1.35` | an SMTP server on `mailpit:1025` that keeps every email and shows it at http://localhost:8025 (published on 127.0.0.1 only); the API waits for it to be healthy |
| `web` | built from `apps/web/Dockerfile` | unprivileged Nginx on 8080: the built app, `/api` proxied to `api:4000`; starts when `api` is healthy |
| `db-backup` | `postgres:16-alpine` | runs `scripts/db/backup.sh` every `BACKUP_INTERVAL_HOURS` into `./backups` |
| `seed` | `nocturne-api` | profile `seed`: creates the box office account and the demo programme, then exits |

Start order is enforced by health checks and `service_completed_successfully`: the API never starts on an unmigrated database, and the web server never proxies to an API that is not ready.

## Images

- **`apps/api/Dockerfile`** builds from the repository root (one lockfile for both workspaces). A build stage compiles TypeScript; a deps stage installs production dependencies only; the runtime stage carries `dist/`, `migrations/` and `node_modules`, runs as the `node` user, and has a health check.
- **`apps/web/Dockerfile`** builds the Vite bundle and serves it from `nginxinc/nginx-unprivileged`. `docker/nginx.conf.template` is filled in at start-up with `API_UPSTREAM`. Nginx sends the Content-Security-Policy and other security headers for the app, caches hashed assets for a year, never caches `index.html`, and passes request bodies to the API unbuffered so Stripe's webhook signature still matches.

## Configuration

Compose reads `.env` beside `compose.yaml`. The API reads its environment; every variable is validated at start-up and a bad value stops it with a clear message.

| Variable | Default | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | required | a `postgres://` URL; anything else is refused. Compose builds it from `POSTGRES_PASSWORD` |
| `PORT` | `4000` | API port |
| `NODE_ENV` | `development` | `production` in the image |
| `JWT_SECRET` | required | token signing key; in production at least 32 characters and not the example |
| `JWT_EXPIRES_IN` | `1d` | session length (`3600`, `45m`, `2h`, `1d`) |
| `CORS_ORIGIN` | `http://localhost:5173,http://localhost:5174` | browser origins allowed to call the API |
| `TRUST_PROXY` | `loopback` | Express `trust proxy`; `1` behind Nginx in Compose |
| `BCRYPT_ROUNDS` | `12` | password hashing cost |
| `LOGIN_ATTEMPTS` / `LOGIN_WINDOW_SECONDS` | `10` / `900` | the sign-in throttle |
| `SEED_ADMIN_EMAIL` / `_PASSWORD` / `_NAME` | unset / unset / `House Manager` | the account `db:seed` creates or brings up to date |
| `PAYMENT_GATEWAY` | `sandbox` | `sandbox` or `stripe` |
| `PAYMENT_CURRENCY` | `inr` | ISO currency code |
| `HOLD_MINUTES` | `10` | how long seats are held for payment (1–60) |
| `HOLD_SWEEP_SECONDS` | `30` | how often the sweeper runs |
| `PUBLIC_WEB_URL` | `http://localhost:5174` | where the browser reaches the app; Stripe's return links |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | unset | required when `PAYMENT_GATEWAY=stripe` |
| `DISPLAY_TIME_ZONE` | `Asia/Kolkata` | the IANA zone times are written in, in notifications and emails |
| `EMAIL_TRANSPORT` | `file` (`smtp` in Compose) | `smtp` sends through `SMTP_URL`; `file` writes `.eml` files to `EMAIL_OUTBOX_DIR` |
| `SMTP_URL` | unset (`smtp://mailpit:1025` in Compose) | `smtp://user:pass@host:587` (STARTTLS when offered) or `smtps://user:pass@host:465`; required for `smtp` |
| `EMAIL_FROM` | `Nocturne <tickets@nocturne.local>` | the sender; must be an address, optionally with a name |
| `EMAIL_OUTBOX_DIR` | `outbox` | where the `file` transport writes |
| `EMAIL_DISPATCH_SECONDS` | `5` | how often the dispatcher looks for due emails |
| `EMAIL_MAX_ATTEMPTS` | `6` | attempts before an email is marked `failed` (retries after 30 s, 1 min, 2 min…) |
| `MAILPIT_PORT` | `8025` | Compose only: where Mailpit's web UI is published |

## Stripe in Docker

Set `PAYMENT_GATEWAY=stripe`, the two Stripe test keys and `PUBLIC_WEB_URL`, then send Stripe's webhooks to `http://<host>:8080/api/payments/webhooks/stripe`. Locally, the Stripe CLI can forward them:

```bash
stripe listen --forward-to localhost:8080/api/payments/webhooks/stripe
```

and its printed `whsec_…` secret goes into `STRIPE_WEBHOOK_SECRET`.

## Email in Docker

Out of the box the API sends over SMTP to the bundled Mailpit, so every welcome, confirmation and refund email can be read at http://localhost:8025 without reaching anyone's inbox. To deliver for real, set your provider's URL in `.env`:

```bash
SMTP_URL=smtps://apikey:secret@smtp.example.com:465
EMAIL_FROM="Nocturne <tickets@your-domain.example>"
```

and recreate the API (`docker compose up -d api`). Mailpit then simply receives nothing; remove it from `compose.yaml` if you like. The box office's **Emails** tab shows each email's status and last error, and can send a failed one again.

## Backups and restore

`db-backup` writes `backups/nocturne-<UTC time>.dump` (pg_dump custom format, compressed) every `BACKUP_INTERVAL_HOURS` (default 24) and deletes dumps older than `BACKUP_KEEP_DAYS` (default 14). To take one now:

```bash
docker compose exec db-backup /scripts/backup.sh
```

To restore, stop the API so nothing writes, then replace the database's contents with a dump in one transaction:

```bash
docker compose stop api
docker compose run --rm --entrypoint /scripts/restore.sh db-backup /backups/nocturne-20261212T171958Z.dump --yes
docker compose start api
```

Both scripts also work outside Docker with `DATABASE_URL` set and the PostgreSQL client tools installed. Without `--yes`, `restore.sh` asks you to type `restore` first.

## Day to day

```bash
docker compose logs -f api            # follow the API
docker compose run --rm migrate       # apply new migrations after pulling
docker compose down                   # stop, keep data
docker compose down --volumes         # stop and delete the database
```
