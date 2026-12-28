# Game Trades Club

Preact frontend for Game Trades Club, backed by Appwrite (Auth, TablesDB, Storage, Functions, Sites). Run from the repo root with Bun via `vp`.

## Stack

- Preact with `preact-iso` routing, TanStack Query for data fetching.
- Tailwind CSS 4 and daisyUI for styling, Leaflet for the shop map.
- Vitest with happy-dom and Testing Library for tests.
- Appwrite 2.0 for everything server-side; there is no custom backend beyond the two Functions below.

### Shared packages

The app does not call the Appwrite SDK directly. Data access goes through workspace packages:

| Package            | Role                                                                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@omnium/schemas`  | Zod schemas for every `gtc` table and the `gtc` function's action/result types (`packages/schemas/src/gtc.ts`). Source of truth for data shapes. |
| `@omnium/appwrite` | Client setup and typed wrappers, exposed as the `gtc` namespace (`packages/appwrite/src/gtc.ts`). Responses are parsed with the schemas.         |
| `@omnium/query`    | TanStack Query client, query-key factories and hooks (`packages/query/src/gtc.ts`).                                                              |

## Routes

| Path                   | Page                       | Notes                                         |
| ---------------------- | -------------------------- | --------------------------------------------- |
| `/`                    | Home                       |                                               |
| `/browse`              | Browse and filter listings |                                               |
| `/listings/:id`        | Listing detail             |                                               |
| `/add-listing`         | Create a listing           |                                               |
| `/inbox`, `/inbox/:id` | Conversations              |                                               |
| `/users/:id`           | User profile               | On your own you can edit your name.           |
| `/users/:id/offers`    | Your offers and deals      | Private tab; everyone else sees the listings. |
| `/users/:id/bgg`       | Your BGG link              | Private tab; everyone else sees the listings. |
| `/import/bgg`          | Import For Trade games     | Signed-in members with a linked BGG account.  |
| `/shops`               | Pickup shops map and list  |                                               |
| `/admin/shops`         | Manage shops               | Admins only; everyone else sees the 404 page. |
| `/admin/ranks`         | Upload game ranks CSV      | Admins only; everyone else sees the 404 page. |

## Environment variables

### Frontend (`apps/game-trades-club/.env`)

Read by Vite at build time through `import.meta.env` (`src/index.tsx`). Only variables prefixed `VITE_` are exposed to the browser.

| Variable                   | Required | Example                    | Purpose                                                          |
| -------------------------- | -------- | -------------------------- | ---------------------------------------------------------------- |
| `VITE_APPWRITE_ENDPOINT`   | yes      | `http://localhost:3000/v1` | Appwrite API endpoint reachable from the browser.                |
| `VITE_APPWRITE_PROJECT_ID` | yes      | `<project id>`             | Appwrite project ID (from `appwrite.config.json` → `projectId`). |

Copy `.env.example` to `.env` and fill in the values. `.env` is gitignored.

### Function runtime (set in Appwrite, not in a local file)

Set these on the deployed functions (Console, or `appwrite functions create-variable` / `update-variable`). They are not read from any local file.

| Function         | Variable           | Required          | Purpose                                                                                                                                                                                                                                                               |
| ---------------- | ------------------ | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gtc`            | `GTC_API_ENDPOINT` | yes (self-hosted) | API address as seen from inside the function container, e.g. `http://192.168.1.200:3000/v1`. The endpoint Appwrite injects (`APPWRITE_FUNCTION_API_ENDPOINT`) was unreachable on the dev setup, so this override is needed there. Falls back to the injected value.   |
| `gtc`            | `BGG_API_TOKEN`    | yes for BGG       | BoardGameGeek API token, sent as `Authorization: Bearer …` when enriching games and reading members' collections. Without it BGG lookups fail: listing creation still succeeds for catalog games, but linking a BGG account and importing For Trade games don't work. |
| `gtc-game-ranks` | `GTC_API_ENDPOINT` | yes (self-hosted) | Same as above, for the ranks import.                                                                                                                                                                                                                                  |

The functions also read `APPWRITE_FUNCTION_PROJECT_ID` and `APPWRITE_FUNCTION_API_ENDPOINT`; Appwrite injects these automatically.

Function scopes are declared in `appwrite.config.json`:

- `gtc`: `databases.read`, `tables.read`, `rows.read`, `rows.write`, `files.read`, `files.write`, `buckets.read`, `users.read`, `teams.read`
- `gtc-game-ranks`: `databases.read`, `tables.read`, `rows.read`, `rows.write`, `files.read`, `files.write`, `teams.read`

### Local scripts

The normal way to load or refresh the game catalog is the admin page `/admin/ranks`. `functions/gtc-game-ranks/scripts/seed.ts` is a local fallback that loads games from a CSV, for bootstrapping an empty project or when Functions are unavailable. It validates the whole file before writing and does not record an import row. Run it from the repo root and pass credentials through the environment:

| Variable              | Purpose                                                                                                                           |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `APPWRITE_ENDPOINT`   | Appwrite API endpoint, e.g. `http://192.168.1.200:3000/v1`.                                                                       |
| `APPWRITE_PROJECT_ID` | Project ID.                                                                                                                       |
| `APPWRITE_API_KEY`    | API key with `rows.read` and `rows.write`. Never commit it. Use a short-lived key (e.g. `appwrite project create-ephemeral-key`). |

```bash
APPWRITE_ENDPOINT=… APPWRITE_PROJECT_ID=… APPWRITE_API_KEY=… \
  vpx functions/gtc-game-ranks/scripts/seed.ts path/to/boardgames_ranks.csv
```

## Appwrite configuration

All resources are defined in the root `appwrite.config.json` and deployed with `appwrite push`. The file is shared with other apps in the monorepo (for example the `rooms` database and the `rooms` and `rooms-cleanup` functions), so only push the resources named below.

- **Database** `gtc` with tables `profiles`, `games`, `taxonomy`, `shops`, `listings`, `listingImages`, `listingDeals`, `conversations`, `messages`, `meta`, `rankImports`, `bggAccounts`.
  - `bggAccounts` holds a member's linked BoardGameGeek username and the collection and For Trade counts from its last sync (row id = user id). Row security is on and the table has no permissions: the `gtc` function writes each row with `read("user:<id>")`, so only that member can read it.
  - `listingDeals` holds the one deal on a listing (row id = listing id, so a second accept can't save), or a marker that the game was traded elsewhere or the listing was deleted. Row security is on and the table has no permissions, so the buyer and price are not public. The offer rules live in `packages/schemas/src/offers.ts`.
  - `rankImports` tracks ranks CSV imports (one row per uploaded file, status `pending` → `running` → `succeeded`/`failed`, counts and error). Readable by `team:admins`; only the `gtc-game-ranks` function writes it.
  - `meta` is a key-value table; it currently holds a single row with the cached filter options (categories and mechanics present in listings) as JSON in its `data` column.
- **Buckets**:
  - `listing-images`: user-uploaded listing photos (jpg/jpeg/png/webp, 10 MB, file security on).
  - `profile-pictures`: members' profile pictures (jpg/jpeg/png/webp, 10 MB, file security on). Members upload with rights only for themselves; the `gtc` function then takes away their right to delete the file, and deletes it itself when the picture is changed or removed.
  - `game-images`: game cover images mirrored from BoardGameGeek by the `gtc` function (jpg/jpeg/png/webp/gif, 10 MB, file security off).
  - `gtc-ranks-uploads`: BoardGameGeek ranks CSVs uploaded by admins (csv, 50 MB, encrypted, create/read `team:admins`). Each file is deleted once its import finishes.
- **Team** `admins`: membership grants admin rights (shop management, ranks imports). Manage members in the Console.
- **Site** `game-trades-club`: static Vite build, SPA fallback to `index.html`, served from `apps/game-trades-club/dist`.
- **Functions**:
  - `gtc` (execute: `users`): the single write path for the app. Actions: `ensureProfile`, `setProfilePicture`, `createListing`, `updateListing`, `deleteListing`, `addListingImage`, `removeListingImage`, `startConversation`, `sendMessage`, `markRead`, `makeOffer`, `changeOffer`, `answerOffer`, `withdrawOffer`, `cancelDeal`, `completeListing`, `reopenListing`, `deleteShop`, `setBggUsername`, `refreshBggCollection`, `listBggTrades`. Enriches games from BoardGameGeek when listings are created, and creates games missing from the catalog (for example unranked ones) from BoardGameGeek. Reads members' BGG collections for the counts and the import; BGG answers 202 while it prepares a collection, so the function retries for about 20 seconds.
  - `gtc-game-ranks` (execute: `team:admins`, no schedule): executed asynchronously from `/admin/ranks` with `{ fileId }` of a CSV in `gtc-ranks-uploads`. Checks admin membership, validates the whole file, upserts every game, refreshes the game data copied onto listings, records progress in `rankImports`, then deletes the file.

### Manual steps in the Appwrite Console

1. **Email OTP sign-in**: Auth → Settings → enable **Email OTP**. The server must be able to send mail: set the `_APP_SMTP_*` variables on the Appwrite instance, or add custom SMTP under the project's SMTP settings. Members get a 6-digit code (the `otpSession` email template, customized for Game Trades Club) and pick a display name on first sign-in.
2. **Platforms**: add a Web platform for every hostname the frontend is served from (e.g. `localhost`, the LAN address, and the production domain). The SDK is rejected from unregistered hosts.
3. **Admins**: add users to the `admins` team. Admins load the game catalog by uploading the BoardGameGeek ranks CSV at `/admin/ranks`.
4. **Function variables**: set the variables in the table above on `gtc` and `gtc-game-ranks`, then redeploy them so they take effect.

## Development

```bash
vp install
cd apps/game-trades-club
vp dev                             # dev server
vp test                            # app tests
vp build                           # produces dist/ for the Site
```

From the repo root, `vp run -r test` runs every workspace's tests (app, functions, packages). `vp run ready` (`vp check && vp run -r test && vp run -r build`) is the full pre-commit check.

Function tests live in `functions/gtc/tests` and `functions/gtc-game-ranks/tests`; schema tests in `packages/schemas/tests/gtc.test.ts`.

### Deploy

Merging to `main` deploys everything: `.github/workflows/deploy.yml` checks, tests and builds the repo, then deploys each Function and the Site and confirms the new versions are live. It never pushes tables, buckets, teams or function variables.

**When a PR changes tables or buckets**, apply the additions to the server before merging (see the warning below). The deploy runs `check-push.ts --require-in-sync` first and stops, with nothing deployed, if the server and `appwrite.config.json` differ. Apply what it lists, then re-run the workflow.

**To roll back**, re-run the last good Deploy run in GitHub Actions, or activate an older deployment in the Appwrite Console. Use the Console if the tables have changed since, because the check blocks the re-run. Functions deploy before the Site, so they must keep working with the previous Site version.

#### One-time setup

1. In GitHub, create an environment named `production` and limit its deployment branches to `main`.
2. In the Appwrite Console, create an API key that can read and write functions and sites, and read databases, tables, columns, indexes, buckets and rules (`rules.read`, which the CLI needs to deploy). Treat it like an admin key: it can replace function code. Save it as the secret `APPWRITE_DEPLOY_KEY` in the `production` environment.
3. Run the Deploy workflow by hand with `check only`, then `rooms-cleanup`, then `all`.
4. Set the repository variable `DEPLOY_ON_MERGE` to `true`. Until then, merges don't deploy.

#### Deploying by hand

For a new project, or when GitHub Actions can't be used. The app and the functions expect the tables, buckets and scopes in `appwrite.config.json` to exist, so the order matters. From the repo root:

```bash
vp run -r build                    # builds app dist/ and function dist/ bundles

vpx tools/appwrite/check-push.ts   # read-only; stop if it says "Do not push"
appwrite push tables
appwrite push buckets
appwrite push teams                # first deploy only

vpx tools/appwrite/deploy.ts all   # or one function or site id
```

On a new project, finish with the manual steps above: add admins to the `admins` team, set the function variables, then load the game catalog at `/admin/ranks`.

> **`appwrite push tables` can delete data.** It makes the server match the config, so it deletes any table that the config leaves out, rows included. Changing an existing column can drop that column's data too. This once wiped every GTC table.
>
> - Always push from the full root `appwrite.config.json`. Never pass a trimmed copy with `--config-file`; there is no flag to push a single table.
> - Run `check-push.ts` first. It lists what a push would add, and fails if anything on the server is missing from the config or different.
> - Never use `--force` for tables: it answers yes to "delete these tables?". Run the push in a terminal, and read what the CLI asks before you agree. Without a terminal (CI, coding agents) it can't ask, so use the next option.
> - When you are only adding things, skip the push. Update the config, then run `appwrite tables-db create-table` and `create-<type>-column` for what `check-push.ts` lists, passing `--required=false` for optional columns. These can't delete anything. Run the check again afterwards: it should say "Nothing to add".
> - Pull the latest `main` first, so the config has everyone's tables.

Appwrite deploys the Site and each Function from their gitignored `dist/` directories as-is, which is why the build comes first. Functions are bundled into a single `main.mjs` with `vp pack`; the Site's `buildCommand` is a no-op (`echo prebuilt by vp build`).

Self-hosted servers:

- `_APP_STORAGE_LIMIT` caps bucket sizes (30,000,000 bytes by default). `appwrite push buckets` fails if a bucket's `maximumFileSize` is higher, so raise the limit on the server first.
- Set `GTC_API_ENDPOINT` on `gtc` and `gtc-game-ranks` to an address their containers can reach.
- The Site is served at a `*.sites.localhost` hostname until you add a domain rule for it.
