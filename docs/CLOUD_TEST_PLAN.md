# Cloud sync verification checklist

This is a manual integration checklist for the development branch. It requires a Supabase project configured with the SQL migration and browser public credentials. Do not use production user data for first-run testing.

## Local-only and offline behavior

- [ ] Open the app with empty cloud configuration; Battle, Salmon Run, Analysis, ZIP import, local backup and restore remain available.
- [ ] Open the app offline; local records and cached app screens remain usable.
- [ ] Confirm no cloud account action runs when the cloud URL/key are absent.
- [ ] Change theme, app icon and animation settings while signed out; local settings persist.

## Authentication

- [ ] Register with email/password under the configured email-confirmation policy.
- [ ] Sign in and sign out locally.
- [ ] Start Google OAuth and verify the GitHub Pages redirect.
- [ ] Request password reset and verify the callback URL.
- [ ] Confirm one user cannot read or write another user's rows in every RLS-protected table.

## Initial migration

- [ ] Sign in with a test account containing no cloud records.
- [ ] Confirm the local Battle/Salmon counts and estimated size match local storage.
- [ ] Cancel the confirmation dialog; no upload starts.
- [ ] Start migration and interrupt the network after a completed batch.
- [ ] Reconnect and resume; verify previously uploaded hashes are not duplicated.
- [ ] Confirm each batch is hash-verifiable and final migration state is completed.
- [ ] Confirm local IndexedDB records and source JSON are unchanged.
- [ ] Test a device with zero local records; it should mark initial migration complete and then be able to download the account's cloud records.

## Two-way record sync

- [ ] Add a new local record on device A; sync and verify it appears in the user's cloud records.
- [ ] Sign in on device B with completed empty-device migration; sync and verify the remote record is added to local IndexedDB and its list/index entry is visible.
- [ ] Sync again; no duplicate local or cloud record is created.
- [ ] Import a different record on device B; sync and verify it appears on device A after the next sync.
- [ ] Confirm existing local records are not overwritten by cloud records.
- [ ] Test pagination with more than 100 records.
- [ ] Interrupt an upload/download and retry; confirm the next sync converges without data loss.
- [ ] Test RLS with a second account and confirm no cross-account record visibility.

## Personal settings and automatic triggers

- [ ] Change theme, icon and animation on device A; sync and confirm device B receives them.
- [ ] Change a setting offline, reconnect, and confirm the pending local change is uploaded.
- [ ] Change settings on both devices; confirm the current timestamp-based last-write-wins policy.
- [ ] Verify tab selection and scroll position remain device-local.
- [ ] Verify automatic sync is attempted on app startup, return to foreground, network reconnection, and completion of initial migration.
- [ ] Verify repeated triggers do not start overlapping sync operations.

## Cloud deletion and restore propagation

- [ ] Move a cloud-synced record to Trash on device A; sync and confirm it moves to Trash on device B.
- [ ] Restore a record from Trash on device B; sync and confirm it returns to the active list on device A.
- [ ] Permanently delete a trashed record on device A; sync and confirm it disappears from both active records and Trash on device B.
- [ ] Permanently deleted records retain only a minimal cloud tombstone (content hash/record identity and deletion timestamp); raw JSON and summary fields are cleared.
- [ ] Delete or restore records while offline; reconnect and confirm the queued operation is applied.
- [ ] Repeat sync on both devices; confirm operations are idempotent and no deleted record is resurrected.
- [ ] Queue Trash then Restore while offline; confirm only the final local state is propagated.
- [ ] Restore a record on one device while another device is offline; sync the offline device and confirm the newer cloud state wins over its stale copy.
- [ ] Simulate a failed sync after a local deletion; confirm the local record remains in Trash and the pending operation retries later.

## Known limitations to test around

- Background sync is best-effort; browsers may suspend tabs and do not guarantee execution while the app is closed.
- Record-level conflict resolution UI is not implemented; records are currently treated as immutable and deduplicated by content hash. If a record's cloud revision changes after a local deletion or restore was queued, the newer cloud revision takes precedence.
- Backup scheduling, restore UI, device session revocation and account deletion require server-side functions and are not part of this checklist yet.
