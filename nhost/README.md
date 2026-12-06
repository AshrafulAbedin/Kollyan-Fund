# Nhost connection

## Invite codes (29 November 2026)

Admins open **Fund settings → Invite codes**, choose how long the code stays valid (1 hour, 24 hours or 7 days) and press **Generate code**. The code looks like `7AS4-KZ2Y` and can be copied as text or as a link. Anyone signed in who pastes it into **Join with an invite code** (top of the Find your people page) joins the group straight away, until the code expires or an admin revokes it. The admin then assigns the new member's family. The panel shows how many people have joined with the code.

A group has only one active code. **Replace with new code** (after a confirmation) retires the current code immediately; members who already joined are unaffected. Installing the migration keeps each group's newest active invitation and retires any others.

Codes are 8 characters, letters and numbers (always at least one of each), from an alphabet without look-alikes (no 0/O or 1/I), drawn from PostgreSQL's strong random source. The code is hidden as `••••-••••` until the admin presses the eye button; Copy code always copies the real code. Every issued code is recorded in `private.issued_invite_codes`, which is never cleared (not even by group deletion), so a code is never issued twice. Pasted codes are accepted with or without the dash, spaces or lower case. Older single-use invitations keep working until they expire.

Existing installations run `node --env-file=.env.nhost scripts/update-invite-codes.mjs` for a read-only preflight, then add `--apply` to install `008_invite_codes.sql`. No group data is deleted.

## Family contributions and expenses (12 November 2026)

The dashboard defaults its family contribution rows to the previous calendar month. Amounts use the saved payment amount or the fund's configured contribution. New rows start Pending; admins can toggle Done/Pending or edit the amount and payment date. Existing payment ordering rules still apply. The month picker changes the displayed contribution period.

Expense replaces Expenses & additions. An expense can belong to the shared fund or a family in that same group. Admins can create and edit family expenses from the dashboard's family Expense button or the Expense screen. Both views use the same entry and refresh after saving. Historical additions remain in balances and reports.

Existing installations use `node --env-file=.env.nhost scripts/update-family-expenses.mjs` for a read-only preflight, followed by `--apply` to install `003_family_expenses.sql`. The update adds an optional family association without replacing financial data. Fresh installation includes all four SQL files.

Target: `vyfohmwwdwetbmtdudwv`, region `ap-southeast-1`.
The public values are saved in the ignored `.env.local`. The auth health endpoint responded HTTP 200. This confirms reachability only, not completed authentication or database setup.

## Install the database and permissions

This setup is for the new, empty project confirmed by the owner. It does not modify billing, add a card or create paid services.

1. Copy the project's Hasura admin secret from Nhost into a **local, ignored** `.env.nhost` file:

   ```text
   NHOST_ADMIN_SECRET=your-admin-secret
   ```

   Do not send this value in chat, commit it, or put it in a `VITE_` variable. `.env.nhost` is ignored by `.gitignore`.

2. Run the read-only preflight:

   ```powershell
   node --env-file=.env.nhost scripts/setup-nhost.mjs
   ```

3. Apply the reviewed migration and metadata:

   ```powershell
   node --env-file=.env.nhost scripts/setup-nhost.mjs --apply
   ```

The script refuses existing application tables or stored files. It saves existing metadata to an ignored local backup, applies both SQL files in one transaction, and adds Hasura metadata. Existing default user/public file permissions are replaced with group-specific permissions for the confirmed empty project. Provider-owned auth tables and existing auth configuration are preserved. If the metadata stage fails, do not rerun the installation: SQL is already applied; inspect and complete metadata separately.

SQL files can also be applied, in order, through Nhost's SQL console. `metadata-operations.json` contains Metadata API commands, **not** a replacement metadata export. The script is preferred because it checks and removes broad default storage permissions. A project administrator can perform setup without giving this assistant any secret.

## Enable Google-only sign-in

1. Create a Google OAuth client of type **Web application** in Google Cloud. OAuth setup does not require enabling Cloud Billing. Configure the consent screen with the app name and required contact details. While its publishing status is Testing, add the intended Google accounts as test users.
2. Use this Nhost auth origin in Google's authorized JavaScript origins:
   `https://vyfohmwwdwetbmtdudwv.auth.ap-southeast-1.nhost.run`
3. In Nhost Authentication's Google provider settings, copy the exact callback URL shown there into Google's **Authorized redirect URIs**. Keep this separate from the app's redirect URLs below.
4. Enter Google's client ID and client secret directly into **Nhost's Google provider settings**, and enable the provider. The Google client secret must never enter frontend code.
5. Set Nhost's client URL to `http://127.0.0.1:5173` during local development. Allow the exact redirect URL `http://127.0.0.1:5173/`. Add the actual HTTPS deployed app URL later. Avoid wildcard redirect URLs.
6. Disable email/password, anonymous, passwordless and other sign-in providers in Nhost if enabled. The frontend only offers Google; provider settings must enforce the same policy server-side. Keep the default authenticated Hasura role `user`.
7. Restart `npm run dev` after changing environment values. Sign in, create a group and test with a second Google account.

References: [Nhost Google configuration](https://docs.nhost.io/products/auth/providers/sign-in-google), [PKCE](https://docs.nhost.io/products/auth/pkce), [Hasura session arguments](https://hasura.io/docs/2.0/schema/postgres/custom-functions/).

## Architecture and checks

- `src/lib/nhost.ts` uses the official Nhost SDK and PKCE code exchange. The callback code is removed from the URL before rendering. Account switching requires Google authentication; the remembered list contains email labels only.
- The Hasura function receives the verified session through a hidden `hasura_session` argument. Its database owner is the NOLOGIN, non-superuser, non-BYPASSRLS `kollyan_member` role, which does not own the application tables. SQL row policies and column grants enforce access. Never grant application users membership in this database role or expose other SQL functions as GraphQL endpoints.
- Existing finance and membership functions preserve their explicit permission checks and locks. A migration-created SQL role is unrelated to a user's Hasura `user` role or their group-specific admin/member role.
- Tables have no direct user GraphQL permissions, except the empty API result type. File permissions use relationships from the reserved asset ID to its group membership. Only group admins upload/delete; members can read. A file ID is reserved before uploading, and bucket size limits and a database MIME/size trigger validate uploads. Validation is not antivirus scanning.
- Signed download links expire after 60 seconds. A link already issued can remain usable until expiry. An interrupted upload may leave an asset reservation; an admin can remove it. Deleting an asset first deletes its blob, then metadata, so failed cleanup is reported without falsely claiming success.
- Fund data refreshes on focus, after mutations and every 60 seconds while the page is foregrounded. Supabase Realtime is not used. File quotas depend on the Nhost free plan; compress images and monitor storage in the dashboard.
- `npm test` includes the actual Nhost SQL executed in PGlite, with minimal provider schema stubs. Hasura runtime permissions, Google OAuth, storage transport and deployment headers still require live verification after setup.

Before real fund use, verify two separate accounts: private-group isolation; admin-only edits; request approval; duplicate payments; invitation expiry/reuse; real PNG/PDF uploads and downloads; member removal revoking subsequent file access; logout and Google account switching. Verify private files cannot be accessed anonymously.

## Permanent family deletion

The dashboard has a red trash action for admins. Confirmation permanently removes the selected family, its payments, family-linked expenses and join requests in one database transaction. Balances and reports then reflect the remaining records. Families with assigned members must have those members reassigned first. Archiving remains available from Our families and preserves history; archived dashboard rows are visibly faded.

Existing installations can install this action with `node --env-file=.env.nhost scripts/update-family-deletion.mjs --apply`. This installs `004_delete_family.sql` and updates the API gateway; the migration itself does not delete any family data.
