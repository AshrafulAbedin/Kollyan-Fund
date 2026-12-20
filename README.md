# Kollyan Fund

A web app for running a family or community welfare fund: who has contributed each month, what the fund has spent, and what is left. It works on phones and desktops, in English and Bengali, with amounts in Taka (৳).

**Live site:** https://kollyanfund.pages.dev

- [How it fits together](#how-it-fits-together)
- [Run it on your computer](#run-it-on-your-computer)
- [Make a change](#make-a-change)
- [Publish](#publish)
- [How the fund works](#how-the-fund-works)
- [Security and privacy](#security-and-privacy)
- [Troubleshooting](#troubleshooting)
- [Set up from scratch](#set-up-from-scratch)
- [Older files](#older-files)

## How it fits together

| Part | Technology | Where |
|---|---|---|
| Website | React, TypeScript, Vite, Tailwind CSS | `src/` |
| API | Cloudflare, serves `/api/*` | `worker/` |
| Database | Neon (PostgreSQL) | `nhost/*.sql`, `neon/*.sql` |
| Uploaded files | Cloudflare Workers KV | `FILES` in the two `wrangler.jsonc` files |
| Sign-in | Google only | `worker/auth.ts` |
| Hosting | Cloudflare Pages | `pages/wrangler.jsonc` |

The SQL in `nhost/` is the **current** database schema. The folder keeps its name from an earlier host that is no longer used.

## Run it on your computer

You need Node.js 22.12 or newer. The first time, follow [Set up from scratch](#set-up-from-scratch).

Use two terminals in the project folder, and keep both open:

```powershell
# Terminal 1: the API. Wait for "Ready on http://127.0.0.1:8787".
npx wrangler dev
```

```powershell
# Terminal 2: the website.
npm run dev
```

Open http://127.0.0.1:5173. Press `Ctrl+C` in each terminal to stop.

> **Local changes can be real changes.** The app on your computer uses the database in `.dev.vars`. If that is the live one, a group or payment you add locally appears on the live site too. Uploaded files are the exception: locally, they stay on your computer.

To try things safely, choose **Explore the demo** on the sign-in page. Demo changes stay in your browser. To run only the demo, without the API, database or Google:

```powershell
$env:VITE_DEMO_ONLY = 'true'; npm run dev
```

Close that terminal afterwards to go back to the real app.

## Make a change

1. Run the app locally and edit the code. The website updates as you save.
2. Check it. Both commands must finish without errors:

   ```powershell
   npm test
   npm run build
   ```

3. Save it to GitHub:

   ```powershell
   git add -A
   git status
   git commit -m "Describe the change"
   git push
   ```

   `git status` must not list `.dev.vars`, `.env.local` or `backup/`. This repository is public.

4. [Publish](#publish) it. Pushing to GitHub does **not** update the live site.

For a bigger or riskier change, work on a branch so `main` always holds a working version:

```powershell
git switch -c my-change          # start the branch, then commit as usual
git switch main                  # when it is ready, go back
git merge my-change              # and bring the change in
```

### Where to make it

| To change | Look in |
|---|---|
| A screen | `src/pages/` |
| Forms, dialogs, the welcome steps or the guided tour | `src/components/` |
| Money, date, payment or report rules | `src/lib/domain.ts`, and the matching rule in the database |
| Loading, saving or demo mode | `src/lib/store.tsx` |
| Error messages | `src/components/ErrorState.tsx` |
| Colours and styles | `src/neobrutal.css` |
| API routes | `worker/index.ts` |
| Uploads and downloads | `worker/files.ts` |
| Outside services the site may contact | `public/_headers`. The browser blocks any that are not listed |

Text appears in both languages as `t('English', 'বাংলা')`. Add both.

### Change the database

Never edit a migration that has already been applied. Add a new one:

1. Create the next numbered file in `nhost/`, such as `011_short_name.sql`. Use `010_optional_amounts.sql` as a pattern.
2. Add its name to the list in `scripts/setup-neon.mjs`, so new databases get it too.
3. Add a test in `src/lib/nhost-database.test.ts`. Tests use a temporary database, not yours.
4. Apply it to the live database in Neon's SQL Editor, **without** the line `set local role postgres;`.
5. Publish the matching app version straight after.

Apply the SQL before publishing an app version that needs it. If the change could remove or rewrite data, make a Neon branch first as a backup.

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the website on port 5173 |
| `npx wrangler dev` | Starts the API on port 8787 |
| `npm test` | Runs the tests |
| `npm run build` | Checks types and builds the website |
| `npm run deploy` | Builds and publishes the live site |

## Publish

```powershell
npm run deploy
```

This builds the app and publishes it to https://kollyanfund.pages.dev. If asked, sign in first with `npx wrangler login`.

Afterwards, open the site, sign in and check your change. To undo a bad version, open the `kollyanfund` project in the Cloudflare dashboard, go to **Deployments**, and roll back to an earlier one. This does not undo database changes.

### Change a setting

The live site keeps its own copy of these settings. Changing `.dev.vars` does not change the live site.

| Setting | Value on the live site |
|---|---|
| `DATABASE_URL` | Neon connection string |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | From Google Cloud |
| `APP_ORIGIN` | `https://kollyanfund.pages.dev` |

To change one, run this and paste the new value when asked. It takes effect at the next publish, so publish again afterwards.

```powershell
cd pages
npx wrangler pages secret put DATABASE_URL
cd ..
npm run deploy
```

If you reset the Neon password, update `.dev.vars`, `.env.local` and the live site.

## How the fund works

### Roles

| Role | Can do |
|---|---|
| Member | View the group's money, families, files and reports |
| Admin | Everything a member can, plus manage fund settings, payments, expenses, families, files, invite codes, join requests and members |
| Host | Everything an admin can, plus change roles, remove admins, hand over the host role and delete the group |

The person who creates a group is its host. A group has exactly one host.

In Fund settings, the host and admins see each member's Google name and email, and the email of anyone asking to join. Ordinary members don't.

### Rules worth knowing

- **Joining:** use an invite code, or ask to join a public group. An admin then assigns the member to a family.
- **Invite codes:** a group has one active code at a time. It expires, and an admin can replace or revoke it.
- **Amounts:** a fixed contribution per family and a monthly target are both optional. The host or an admin can set or remove them in Fund settings. Without a fixed amount, each payment is recorded with what the family actually paid.
- **Payments:** a family's earlier months must be paid before later ones, even without a fixed amount.
- **Families:** archiving keeps the payment history. Deleting permanently removes the family with its payments and expenses. Reassign its members first in both cases.
- **Files:** PDF, PNG, JPG, DOC and DOCX, up to 10 MB each. Files are not scanned for viruses.
- **Reports:** monthly and yearly. **Save as PDF** opens the browser's print window. A yearly report unlocks once the year has ended and every due payment is complete.
- **Notifications:** the bell tells the host and admins when someone asks to join or joins. It tells a member when their family or role changes, when they are removed, and when a contribution or expense for their family is recorded or changed. Nobody is notified about their own action, or about expenses for the whole fund.
- **Updates:** data refreshes every 60 seconds while the page is open, and after each change.

## Security and privacy

- The database enforces access with row-level security. The API reads and changes fund data through one function, `kollyan_api`, which runs as the restricted `kollyan_member` role. Hiding a button in the website is never the only protection.
- Sessions use an HttpOnly cookie, last 90 days and renew with use. The database stores only a hash of each session token.
- The API checks group membership on every file download, and checks that an upload's contents match its file type.
- The prayer times and Qibla tools ask for location only when the user presses the button, and calculate on the device. Searching for nearby places sends coordinates to two outside services, Overpass (OpenStreetMap) and Photon (Komoot).
- Keep secrets in `.dev.vars`, `.env.local` or Cloudflare. Never put one in a `VITE_` variable, because those are visible to everyone who opens the site.
- `backup/` contains real people's details. Git ignores it. Do not share it.

## Troubleshooting

| Problem | Fix |
|---|---|
| `http proxy error ... ECONNREFUSED 127.0.0.1:8787` | The API is not running or is still starting. Check terminal 1. |
| `Port 5173 is already in use` | The website is already running in another terminal. The port is fixed because Google sign-in depends on it. |
| `password authentication failed` | `DATABASE_URL` has an old password. Copy the whole string from Neon again. |
| `Invalid URL` | `DATABASE_URL` is cut off. It must be one line, from `postgresql://` to the end. |
| Google shows `redirect_uri_mismatch` | Add the exact address to the Google OAuth client. See [Google sign-in](#2-google-sign-in). |
| Only some people can sign in | In Google Cloud, the app's publishing status may be **Testing**. Publish it. |
| Every test file fails with `Cannot read properties of undefined (reading 'config')` | The terminal path starts with a lower-case `c:`. Run `cd` to the project with a capital `C:` and try again. |

## Set up from scratch

Only needed on a new computer, or for a new copy of the app.

### 1. Your computer

```powershell
npm ci
npm run build
Copy-Item .env.example .dev.vars
```

Fill in your own values in `.dev.vars`. Git ignores that file. The API needs the `dist/` folder that `npm run build` creates.

### 2. Google sign-in

In Google Cloud, create an OAuth client of type **Web application**. Add both addresses under **Authorized redirect URIs**:

```text
http://127.0.0.1:5173/api/auth/callback/google
https://kollyanfund.pages.dev/api/auth/callback/google
```

### 3. A new, empty database

Skip this if you are using the existing database. Put the connection string in `.env.local` as `DATABASE_URL=...`, then run:

```powershell
node --env-file=.env.local scripts/setup-neon.mjs
```

The script stops without changing anything if the database already has app tables.

### 4. A new Cloudflare account

1. Sign in with `npx wrangler login`.
2. Run `npx wrangler kv namespace create FILES`, and put the returned id in both `wrangler.jsonc` and `pages/wrangler.jsonc`.
3. Choose a site name and put it in `pages/wrangler.jsonc`. Create the site with `npx wrangler pages project create YOUR_NAME --production-branch main`.
4. Add the four settings from [Change a setting](#change-a-setting), then run `npm run deploy`.

### Check a database or the API

Both commands need existing data: a group with a host or admin, and one user who belongs to no group.

```powershell
# Only reads data.
node --env-file=.env.local scripts/smoke-neon.mjs

# Tests the running local API. Adds two temporary sign-in sessions and removes them afterwards.
node --env-file=.env.local scripts/test-worker.mjs
```

## Older files

These remain from earlier versions and are not needed to run the app:

- `supabase/`: the original Supabase schema. One test still uses it.
- `nhost/README.md`: notes from the Nhost version. The parts about fund features are still useful; the connection steps are not.
- `nhost/metadata-operations.json`: Nhost permissions. One test still uses it.
- `scripts/setup-nhost.mjs`, `scripts/update-*.mjs` and `scripts/backup-nhost.mjs`: work only with the old Nhost project.
- `scripts/import-backup.mjs`, `migrate-neon-auth.mjs`, `migrate-files-kv.mjs` and `verify-schema.mjs`: moved the Nhost data to Neon and Cloudflare, and checked the result.

## Credits

The theme is adapted from [BoldKit](https://github.com/ANIBIT14/boldkit) (MIT, see [third-party/BoldKit-LICENSE.txt](third-party/BoldKit-LICENSE.txt)). Heading and loading animations use [ASCII Reveal](https://github.com/quanhoangindex/ascii-reveal).
