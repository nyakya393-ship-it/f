# Horagai Bay Viewer — Cloud setup (development)

This guide describes the first Supabase setup for the account/cloud-sync work. The local IndexedDB app remains the source of truth while offline. Cloud sync is an additional copy; it must never delete local records after an upload or sync failure.

## Current implementation boundary

The repository is a static GitHub Pages app. It cannot safely hold a Supabase service-role key or perform privileged account administration. Browser code may use only the Supabase project URL and its publishable/anon key, protected by Row Level Security (RLS).

The migration in `supabase/migrations/202612160001_initial_cloud_schema.sql` creates the first user-scoped schema and a private backup bucket. The development branch now includes a resumable first-time local-record upload in `src/sync/local-migration.js`. The account screen also includes a manual two-way record merge in `src/sync/sync-manager.js`: new local hashes are uploaded and remote records are added to IndexedDB without overwriting local records. The sync engine supports manual two-way record sync and automatic attempts on app startup, reconnect, return to the foreground, and successful first migration. It also syncs the theme, app icon, and animation preferences with a per-account timestamp. Browser background execution is not guaranteed; sync resumes when the app is opened or connectivity returns. Cloud deletion propagation and per-record conflict UI are not yet implemented. Account deletion, backup scheduling, device revocation, and recovery codes still require trusted server-side functions/Worker described below.


The account screen, auth calls, resumable first-time migration, manual/automatic record sync, and personal settings sync are wired on the development branch. The app uses a pinned `@supabase/supabase-js` UMD build (`2.120.1`), loaded only when cloud account features are opened. This keeps normal local browsing independent of the cloud SDK; sign-in and cloud operations still require a network connection. Set `supabaseUrl` and `supabasePublishableKey` in `src/cloud/config.js` only after creating the project and applying the migration.

## Supabase project setup

1. Create a Supabase project and keep its database password private.
2. Run the SQL migration in the Supabase SQL editor (or through the Supabase migration runner).
3. In Authentication settings, configure the app's production URL and the exact GitHub Pages redirect URL:
   `https://nyakya393-ship-it.github.io/fa/`
4. Set the email-confirmation behavior to match the product requirement only after testing the chosen mail configuration. The product spec asks for immediate use after registration; Supabase's project Auth settings must be configured accordingly.
5. Enable Google as an Auth provider and enter the provider credentials in the Supabase dashboard. Do not put Google client secrets in this repository.
6. Keep the backup bucket private. The migration installs owner-folder policies so a signed-in user can access only objects under their own user UUID.

## Browser configuration

The browser client will need two public values supplied by the project owner:
- Supabase project URL.
- Supabase publishable key (or legacy anon key).

These values are intended for browser use only when RLS is correctly enabled. Never commit a service-role key, database password, Google client secret, Cloudflare API token, or Worker secret.

No project URL or publishable key has been supplied yet, so this branch intentionally does not contain fabricated credentials or claim that cloud login is live.

## Features that need trusted server-side work

The following operations must not be implemented with a service-role key in browser code:
- Permanently deleting a Supabase Auth user and their cloud data.
- Revoking other devices' auth sessions.
- Issuing/validating recovery codes.
- Scheduled account deletion and retention.
- Cross-provider account linking with verified identity checks.
- Daily/weekly backup retention and external Cloudflare R2 copies.

These operations should be implemented in authenticated Supabase Edge Functions or a Cloudflare Worker. Any service-role key must exist only as a server-side secret. Device rows in the `devices` table are a device inventory, not proof that an Auth session has been revoked.

## Important plan and Auth constraints verified during development

- Supabase Free currently includes 500 MB database, 1 GB file storage, and 50,000 monthly active users; free projects may be paused after one week of inactivity. Check the live pricing page before relying on these quotas.
- Supabase Auth MFA supports TOTP authenticator apps and phone verification. Native recovery codes are not supported; do not promise the requested backup-code feature until a trusted custom recovery flow exists.
- Supabase Auth supports Google OAuth, password sign-in, password reset, and session persistence via the official JavaScript client. Use the official client rather than hand-rolling refresh-token rotation.

## Local-data safety rules

- Keep IndexedDB schema and local record stores independent from cloud schema.
- Initial migration counts and estimates local record size, asks for confirmation, and warns before large uploads when the connection may be mobile.
- Upload in 100-record batches; persist a per-user checkpoint in IndexedDB and verify each batch by content hash before advancing progress. Check the final server-side record count before marking migration complete.
- On retry, resume from the last successfully verified record. Never clear or rewrite local records as a side effect of upload, sync, logout, or cloud deletion.
- When a record conflicts, preserve both versions and pause only that record until the user resolves it.
- Manual and automatic record sync are blocked until the per-user initial migration marker is complete. They merge immutable records by content hash and do not overwrite local rows.
- Automatic sync is attempted on app startup, after the app returns to the foreground, after connectivity returns, and after initial migration. It does not rely on guaranteed background execution.
- Theme, app icon, and animation preferences sync separately per account. Current conflict policy is timestamp-based last-write-wins; tab selection and scroll position remain device-local.


## Integration test plan

Run the manual checklist in `docs/CLOUD_TEST_PLAN.md` against a dedicated Supabase test project before enabling cloud features for real users. The checklist covers offline behavior, RLS isolation, resumable migration, two-way record sync, settings propagation, and automatic trigger behavior.
