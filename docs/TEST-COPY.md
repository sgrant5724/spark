# The test copy of Publisher

A second install where a change is pressed end to end before it reaches production (2026-12-12). It has its own
database, its own disk and its own secrets. It shares nothing with production but the code.

**Nothing leaves it.** `PUBLISHER_TEST_COPY=1` makes the app refuse every send to Zernio, every write to a WordPress
site, every YouTube upload and every email, at the one function each goes through (`src/lib/test-copy.ts`). That holds
even if somebody pastes a real key there. A refusal says why; it never pretends to have worked. Every page carries a
violet "Test copy of Publisher" band and the browser tab starts with TEST COPY.

What is in it: "Example Agency (test)", a made-up company with posts in every state, articles, ideas, scripts and
finished videos (`prisma/seed-test-copy.ts`), an empty second company to switch to, and three people:
`admin@publisher.test` (also the operator), `editor@publisher.test`, `viewer@publisher.test`, all with the password in
`SEED_ADMIN_PASSWORD`. It is written once; a deploy keeps what you changed. To start over, empty the database and redeploy.

⚠ Never copy production's database or any of its variables into it, and never connect a real account or website.
AI is off until an AI key is pasted on Settings → Keys there; a key pasted there spends real money.

## Trying a change on it

```bash
npm run push:test        # the current commit, from any branch, to the deploy repo's `test` branch; watches it
npm run push             # production, as always: main only
```

`push:test` replaces whatever was being tested. Both installs report on the same commit in GitHub, so `scripts/push.mts`
reads each by its own label and never takes one for the other.

## How it was set up on Railway

One project of its own (not an environment of production's project, which would copy production's variables):

1. A PostgreSQL database.
2. An empty service named `publisher-test`, then connected to the GitHub repo `sgrant5724/spark`, branch `test`
   (an empty one first, so nothing builds before the settings are in). Railway finds the `Dockerfile` and needs no build
   or start command.
3. A volume on that service, mounted at `/data`. Without it, pictures and videos vanish at every deploy.
4. Its variables:

   | Variable | Value |
   | --- | --- |
   | `PUBLISHER_TEST_COPY` | `1` |
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
   | `AUTH_SECRET` | 32 random bytes, base64 — its own, never production's |
   | `TOKEN_ENCRYPTION_KEY` | 32 random bytes, base64 — its own, never production's |
   | `BOOTSTRAP_ADMIN_EMAIL` | `admin@publisher.test` |
   | `SEED_ADMIN_PASSWORD` | its own |
   | `APP_URL` | `https://${{RAILWAY_PUBLIC_DOMAIN}}` |
   | `STORAGE_BACKEND` | `local` |
   | `STORAGE_LOCAL_DIR` | `/data/uploads` |
   | `PORT` | `8080` |

5. A public domain (port 8080). Generate it before the first deploy, so `APP_URL` has an address.

The values live in `.env.test-copy.local` on the owner's computer (git-ignored).

## Why there is a Dockerfile

Production is built from `railway.json` + `nixpacks.toml`. Railway reads `railway.json` only until **1 January 2027**,
and new services can't use it at all, so the test copy needed another recipe. The `Dockerfile` holds the same steps.
⚠ Production has to move before that date: after it, a production deploy would no longer run `prisma migrate deploy`
and the seed unless the dashboard says so.
