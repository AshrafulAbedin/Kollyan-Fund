# UI refresh — 12 November 2026

The app uses a neobrutalist theme in `src/neobrutal.css`, adapted from [BoldKit](https://github.com/ANIBIT14/boldkit): outlined surfaces, offset shadows and press interactions, with cream/lime light and slate/lime dark palettes. Locally hosted DM Sans and Space Grotesk fonts provide the type hierarchy; the header includes a persistent theme switch. Family contribution tables become cards on small screens. The MIT license is included in `third-party/BoldKit-LICENSE.txt`.

[ASCII Reveal](https://github.com/quanhoangindex/ascii-reveal) provides heading reveal animations through `PageReveal` and loading skeletons. Financial figures, input fields and table controls are excluded from the effect. Reduced-motion preferences are supported, and browsers without the required observer APIs receive normal static content.

Local visual verification uses an isolated demo browser; screenshots are under `artifacts/`. Existing finance, family deletion and authorization behavior is unchanged by this theme.

---

# Current backend: Nhost (8 November 2026)

The app now uses Nhost with Google-only sign-in. Follow [nhost/README.md](nhost/README.md) for the selected project's setup, SQL migrations, private uploads and live verification steps. Public connection values are configured locally, and the remote PostgreSQL schema, storage bucket, and Hasura metadata have been installed and verified against `vyfohmwwdwetbmtdudwv` (`ap-southeast-1`). Google OAuth provider credentials, allowed redirect URL configuration (`http://127.0.0.1:5173/`), and end-to-end two-account sign-in/upload verification remain pending in the Nhost and Google Cloud consoles. No billing account or card has been added.

The sections below describe the earlier Supabase implementation and are retained as migration history. They are **not the current connection instructions**. The Nhost implementation uses 60-second foreground refresh instead of Supabase Realtime, and Google manages passwords/recovery.

---

# Kollyan Fund

A mobile-first family welfare fund app built with React, TypeScript, Vite, Tailwind CSS, Radix/shadcn-style accessible components, TanStack Query and the Supabase client used by Lovable Cloud. No custom backend server.

## Run locally

Requires Node.js 22.12+ and npm.

```powershell
npm ci
npm run dev
```

Open http://127.0.0.1:5173. Without a project connection the app opens a clearly labelled **local demo**. Demo changes persist only in this browser's local storage (`kollyan-demo-v1`). Demo data is never inserted into the database. The member/admin switch is only a demo preview; production authorization comes from database membership rows.

```powershell
npm test
npm run build
npm audit
```

## Connect your Lovable Cloud project

1. Import this source into your Lovable project / connected repository. Keep your project's existing generated integration files and auth configuration. This new source does not overwrite any generated files.
2. Ask Lovable to apply `supabase/migrations/202611070001_kollyan_fund.sql` to the **new, empty project's Cloud database**. It creates the application tables, policies, constrained functions, private file bucket, and realtime publication. It contains no production sample data and no DROP statements. If your Cloud project already has tables with these names, review and adapt the migration before applying it; do not run it blindly against an existing database.
3. Supply your project's **public browser connection values** in the project's existing environment/configuration mechanism:

   ```text
   VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLIC_PUBLISHABLE_KEY
   ```

   `VITE_SUPABASE_ANON_KEY` is also accepted for projects with the legacy public anon key. For standalone local development, you can create an ignored `.env.local` containing these values. No environment files or secrets have been created for you. Never put a service-role key, secret key, database password or Google client secret in a `VITE_` variable.

4. In **your existing Lovable Cloud project configuration**, enable email/password and Google sign-in and configure the allowed website and callback URLs for local development and the deployed site. Keep email confirmation enabled according to your project's requirements; the app handles both immediate sessions and email-confirmation-required signup. Disable anonymous sign-ins. The database also rejects anonymous JWT sessions.
5. Restart the dev server after setting connection values. Click **Connect & sign in**, register/sign in, then create your real group. Its creator receives the first protected admin membership. Add real families and their applicable contribution start months. Set your starting savings, per-family amount and monthly target separately.
6. Publish the Vite `dist/` directory through your existing Lovable deployment workflow. Use HTTPS and include the deployed origin in auth redirect settings. This is a responsive website, not a native APK. A service worker/PWA is not added: there was no existing PWA implementation to preserve, and private data is not cached for offline use.

No separate backend dashboard or custom server is required. If integrating with a generated Lovable client, import that client in `src/lib/backend.ts` instead of creating a second client; leave generated client and database-type files untouched.

## What is implemented

- Useful dashboard, transparent balance formula, monthly contribution chart and recent transactions.
- Responsive navigation, mobile contribution rows, keyboard-accessible dialogs, visible payment dates, English/Bengali UI, saved light/dark preference and Taka currency.
- Multiple groups, categories, public discovery with minimal information, create group, join requests, approval/rejection, notification bell and realtime cache invalidation.
- Private one-use invitation codes/links, trusted server expiry (5 minutes–24 hours), revocation, and membership uniqueness.
- Protected admin/member roles, one family per member per group, last-admin protection, blocked self-removal and admin-controlled family assignment.
- Family archiving preserves payment history. Families with assigned members must be reassigned first. No direct deletion of family/payment history is granted.
- Separate defaults of ৳1,000 per family and ৳6,000 group target, negative base savings, additional money, expenses, historical payment entry and overdue-first enforcement.
- Private documents (PDF/PNG/JPG/DOC/DOCX), HTTPS external links, multiple gallery uploads and a manual slideshow. The live bucket enforces MIME types and a 10 MB limit. Demo uploads use local storage with a 2 MB per-file limit; browser quota errors are reported.
- Monthly and yearly print-ready statements. **Save as PDF opens the browser's print dialog**; choose Save as PDF there. It is not a one-click binary PDF download. Cash balances use payment dates; contribution status uses contribution months. Annual report UI and backend RPC both require the year to have ended and all applicable payments to be complete. Members already have access to raw group data; this eligibility rule does not prevent them independently exporting that data.

## Architecture and security boundaries

- `src/lib/domain.ts`: pure money/date/payment/report rules.
- `src/lib/store.tsx`: query cache, selected-group loading with keyset pagination, unique realtime channel lifecycle, guarded mutations, file handling and isolated demo adapter.
- `src/lib/backend.ts`: public browser connection only.
- `src/pages/`: feature screens; `src/components/`: shared forms and accessible UI primitives.
- `src/styles.css`: semantic design tokens and responsive/print styles.
- `supabase/migrations/`: the authoritative schema, grants, RLS, constraints, indexes and privileged RPCs.
- Every application table has RLS. Anonymous users have no table/RPC grants. Private group data is member-only. Ordinary members cannot write financial data or membership roles. Sensitive membership changes are serialized using group locks. Payment checks use family locks.
- Files live in a private bucket under group-scoped paths. Members receive 60-second signed links; an already-issued signed link remains usable until expiry. Removing a document first revokes metadata access, then removes the stored object; failed cleanup is reported. External HTTPS links are not access-controlled by this app; the destination's own permissions apply.
- React escapes rendered text; external links accept HTTPS only. No `dangerouslySetInnerHTML`, private credentials, analytics, or external font requests are used.
- `public/_headers` supplies a restrictive CSP, anti-framing, no-referrer and MIME-sniffing protections for static hosts that support this format. Verify equivalent headers on your actual Lovable deployment; a Vite development server does not apply this file. If your Cloud project uses a custom API/storage domain, add only that exact HTTPS/WSS origin to the applicable CSP directives before deployment.
- The migration and code do not change authentication settings. Enable provider-side auth rate limits and email delivery appropriate to your actual Cloud project. File MIME/size checks are not antivirus scanning.
- The initial schema preserves each recorded payment amount. The current default contribution is used for missing/pending obligations; changing it does not rewrite paid history. Group tracking start and family start dates cannot be casually edited after creation.
- The UI uses an untyped backend boundary so it can integrate without modifying generated database types; domain state is typed. Generate/adopt your project's existing typed client when connecting it.
- Current queries paginate all records for the selected group. For very large funds, introduce server-side monthly aggregates and report-range queries before loading years of history into the browser. Public discovery currently returns the first 100 matching groups; search/category filters narrow results.

## Validation

`npm test` runs pure business-rule tests and an integration suite executing the **actual migration** in a local PostgreSQL WASM runtime (PGlite). Provider-owned auth/storage schemas and JWT helpers are stubbed; application SQL, RLS and grants are real. The integration suite covers protected defaults, negative savings, overdue order, duplicate payments, history protection, anonymous/private access, public join approval, notifications, member write denial, last-admin/self-removal protection, invitation expiry/revocation/reuse, file access, family archiving and annual reports.

This does **not** replace verification against the connected Lovable Cloud project. Before using real funds, verify:

1. Signup confirmation, email/password login and configured Google OAuth redirects.
2. Public request → admin approve/reject → requester notification and family assignment.
3. Private invites before/after expiry, revoke, and second-use rejection.
4. Admin payment/expense edits reflected in a separately signed-in member's browser via realtime.
5. Actual Storage upload/download, MIME and size rejection, and cross-group access denial.
6. Mobile layouts, keyboard navigation, Bengali rendering, print preview and actual PDF output.

Live auth, realtime transport, storage service behavior and deployment cannot be verified without your Cloud connection. No claim of production deployment or complete security certification is made.

### Local verification on 7 November 2026

- Production build and TypeScript check passed.
- 35 automated tests passed, including database integration, location consent, navigation, prayer calculation and account validation tests.
- `npm audit` reported zero known vulnerabilities after replacing vulnerable test dependencies.
- Local development server returned HTTP 200.
- Browser verification subsequently succeeded at desktop and mobile sizes. Checked the simplified dashboard, profile menu, files/photos, location-gated tools, account screen, Bengali and light/dark settings; checked pages had no horizontal page overflow. A clean reload produced no browser errors. Google sign-in and real Cloud end-to-end flows remain unverified.

## Focused navigation and personal tools

The main navigation covers Dashboard, Contributions, Expenses & additions, Our families, Files & photos, and Reports. Fund settings is available to admins. Documents and gallery share one Files & photos screen. Personal Groups, Settings, Tools & Emergency, and Account live in the profile menu; duplicate controls and decorative dashboard panels have been removed.

Tools requests location only after the user presses the permission button. Prayer times and Qibla direction are calculated on the device; calculation method, madhab and time zone are configurable. Compass access requires a separate action and supported device sensors. Times and sensor headings are estimates, not a record of prayers performed.

Finding nearby services requires another explicit action: approximate coordinates are sent to the OpenStreetMap Overpass service. Results may be incomplete or outdated. Location coordinates stay in component memory, and clearing location removes the page's copy and results; revoking browser permission is handled in browser settings. Use HTTPS and apply the supplied hosting headers to enable permitted location/orientation features. Automated tests use synthetic coordinates and mocked network results; no real location or live nearby-service lookup was used during verification.

Account switching remembers email labels only; the app keeps one active Supabase session and asks for authentication when switching accounts. Add each site's exact `https://YOUR_SITE/?flow=recovery` URL (and the local equivalent when needed) to the project's auth redirect allowlist for password recovery. Verify recovery email delivery, password updates, Google OAuth and switching against the connected project. Demo mode does not simulate successful real account operations.

Experimental feed source is retained but is not exposed in navigation. A future feed should start with group-scoped photo posts and short captions. Social imports need actual provider authorization and supported APIs, with explicit per-post approval; there is no live automatic social reposting integration in this app.
