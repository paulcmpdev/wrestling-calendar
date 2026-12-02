# Wrestling Schedule

A small vanilla HTML/JS family calendar for the 2026–27 wrestling season, deployed on Vercel.

## Files

- `index.html` — the public page. Renders the schedule from `events.js` (baseline) merged with
  any admin-added tournaments from `/api/tournaments`, and includes a collapsible "Admin: Add
  Tournament" form. Contains no family-attendance status.
- `family.html` — the private, role-based family attendance page (`/family`). Merges the same
  baseline/admin tournament list and overlays attendance status from `/api/family`. Requires an
  access key; view-only keys see read-only status text, the admin key sees an editable control.
- `events.js` — the baseline/offline-fallback schedule. Edit this file to change confirmed
  dates, venues, etc. This always renders even if the API is unreachable. Contains no
  family-attendance status — only public tournament facts.
- `api/tournaments.js` — Vercel Node serverless function. `GET` returns admin-added
  tournaments (safe fields only, public, no auth) run through a strict output allowlist, so any
  legacy or malformed stored field is stripped on read as well as on write. `POST` adds a
  tournament and requires the `x-admin-key` header to match `TOURNAMENT_ADMIN_KEY`.
- `api/family.js` — Vercel Node serverless function for private family attendance status, kept
  in a separate Redis hash from `api/tournaments.js`. `GET` requires `x-family-key`
  (`FAMILY_VIEW_KEY` or `TOURNAMENT_ADMIN_KEY`) and returns `{ statuses, canEdit, degraded }` —
  `canEdit` is `true` only when the provided key validates as the admin key, so clients can
  render a read-only view for viewer keys. `POST` requires `x-admin-key` matching
  `TOURNAMENT_ADMIN_KEY` specifically; a viewer key never grants write access.
- `vercel.json` — routing/cache config. Static assets are cached briefly; `/api/*` is always
  `no-store`.
- `tests/tournaments.test.js`, `tests/family.test.js` — `node:test` coverage for auth,
  validation, idempotency, legacy-field stripping, and the GET/POST handlers using an injected
  mock storage function (no network or real Upstash needed).

## Public tournament additions

The form on the page posts to `/api/tournaments`. The admin secret is entered into a password
field and sent once in the `x-admin-key` request header — it is never stored in the browser
(no `localStorage`/`sessionStorage`) and the field is cleared immediately after submit.

The server compares the provided key against `TOURNAMENT_ADMIN_KEY` using a fixed-length
hashed `crypto.timingSafeEqual` comparison, and **fails closed**: if `TOURNAMENT_ADMIN_KEY`
isn't set, no key will ever be accepted.

Submissions are validated (real calendar date, required fields, allowed `club` values, length
limits) and stored in a single Upstash Redis hash (`tournaments`) keyed by a hash of
`date|name|venue`. Resubmitting the same tournament (e.g. a retried request) overwrites the same
field instead of creating a duplicate. There is no attendance `status` field in this API at
all — any `status` sent by an older client is silently ignored, and every row returned by `GET`
(including any written before `status` was removed) is passed through the same strict output
allowlist, so no private or arbitrary field can ever be returned.

Date validation is a real calendar check, not just a format check: the date is round-tripped
through `new Date(...).toISOString()` and compared back against the original string, so
impossible dates like `2026-02-30` (which `Date` would otherwise silently roll over to March 2)
are rejected rather than accepted.

If Upstash is unreachable:
- `GET` returns `{ tournaments: [], degraded: true }` rather than fabricating data — the client
  just falls back to rendering `events.js`'s baseline schedule, with a small "showing saved
  schedule" note.
- `POST` returns a `502` and does not report success — no fake saves.

## Private family attendance status

`/family` is a separate, role-based page. Entering an access key stores it only in a page-local
JS variable for that page load — never in `localStorage`/`sessionStorage`/cookies, and never
embedded in a URL — so reloading the page always requires the key again.

- A **view-only** key (`FAMILY_VIEW_KEY`) can read attendance status but sees plain read-only
  text per event, not an editable control.
- The **admin** key (`TOURNAMENT_ADMIN_KEY`) can also write status changes, and is the only key
  for which `/api/family`'s `GET` response sets `canEdit: true` — the client never decides this
  for itself, it only renders what the server says.

An optional one-time default (`FAMILY_SEED_D` / `FAMILY_SEED_NAME` / `FAMILY_SEED_VENUE` /
`FAMILY_SEED_STATUS`, set only in the deployment environment, never committed) can overlay a
default status onto exactly one event when no real record exists for it yet. This overlay is
computed fresh on every read and **never written to storage**, so it can never race with — or
overwrite — a concurrent admin decision: whatever is actually in storage always wins, with no
window in which a stale read could clobber a fresher write.

## Required environment variables (Vercel project settings)

- `TOURNAMENT_ADMIN_KEY` — shared secret for the admin form and for family-status writes; also
  grants family-status view and edit access.
- `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` — Upstash Redis REST credentials for
  persistent shared storage of admin-added tournaments and family attendance status.
- `FAMILY_VIEW_KEY` — optional; a separate view-only secret for `/family`'s `GET`. If unset,
  only `TOURNAMENT_ADMIN_KEY` can view family status.
- `FAMILY_SEED_D` / `FAMILY_SEED_NAME` / `FAMILY_SEED_VENUE` / `FAMILY_SEED_STATUS` — optional;
  see "Private family attendance status" above. Omit entirely to disable the default overlay.

No npm dependencies are used; storage access is plain `fetch` calls to the Upstash REST API.

## Running tests locally

```sh
node --test tests/*.test.js
```

Tests inject a mock `redisCommand` (via `require('../api/tournaments.js').redisCommand = ...` or
the equivalent in `api/family.js`) so they never hit the network or require real credentials.
