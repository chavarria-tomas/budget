# Privacy & Security

This app has no server of its own. Your data lives in your browser, and — only if you
choose to turn it on — in a Google Sheet in your own Drive. This document explains
exactly what that means, including a few limitations that are easy to assume away.

## Where your data actually lives

- **On this device:** every transaction, envelope, account, and note is stored
  unencrypted in your browser's local database (IndexedDB). It never leaves the device
  unless you connect Google Sheets sync.
- **If you connect Google Sheets sync:** your full history — every payee, note, and
  amount — is copied as plain text into a spreadsheet in your own Google Drive, inside
  a folder named "Budget App." Weekly backups copy the same data into additional
  spreadsheet files in that same folder. None of it is encrypted; anyone with access to
  that spreadsheet, that Drive folder, or that Google account can read all of it.

## The PIN lock is a screen lock, not encryption

Setting a PIN (Settings → App lock) hides the app's UI behind an entry screen on open.
It does **not** encrypt your data. Concretely:

- Your data in IndexedDB remains fully readable (e.g. via browser DevTools) regardless
  of whether the app is "locked."
- Background sync, and a few startup housekeeping tasks (posting due recurring
  transactions, resolving pending currency conversions), run before the PIN is checked
  and continue to run while the app is locked.
- There's no auto-relock on an idle timeout or when the tab is backgrounded — once
  unlocked, it stays unlocked for the life of that page.

Treat it as protection against someone glancing at your screen, not as protection for
someone with direct access to the device itself.

## Deleting data doesn't mean "gone everywhere, forever"

- **"Delete all transaction history"** (Settings → Danger zone) removes those
  transactions from the app, on every synced device, going forward. It does **not**
  retroactively scrub them from a connected spreadsheet's history: under the hood,
  deletion is itself an event, and old events (including ones from before the
  deletion) get moved into a yearly Archive tab during periodic compaction rather than
  erased. Any backup spreadsheet taken before the deletion also still has the original
  data. If you need it gone from those too, delete it directly in Google
  Sheets/Drive.
- **"Delete all local data"** (the "nuclear option" in the same section) only clears
  this device's local copy. It never touches a connected spreadsheet at all — by
  design, since it's meant for resetting a device's local state, not your synced
  history.

## Google account access

- The app requests the narrowest Google Drive scope available (`drive.file`) — it can
  only ever see a spreadsheet it created itself, or one you explicitly chose through
  Google's own file-picker UI. It cannot browse or access the rest of your Drive.
- Clicking "Disconnect" (Settings → Google Sheets sync) revokes that access grant with
  Google itself — it doesn't just forget the token locally. You can always double-check
  or separately revoke access at
  [myaccount.google.com/permissions](https://myaccount.google.com/permissions).
- The access token used to talk to Google's APIs is kept in `sessionStorage` (cleared
  the moment the tab/app is fully closed) and expires on its own after about an hour
  regardless.

## Exporting to CSV

Exported CSV files escape any payee, note, or envelope/account name that would
otherwise be interpreted as a live formula by Excel/Sheets/LibreOffice when the file is
later opened (a class of bug known as CSV/formula injection). Re-importing the app's
own export recovers the original text exactly.

## What this app doesn't do

- No analytics, telemetry, or third-party trackers of any kind.
- No logging of tokens, PINs, or financial data to the browser console or anywhere
  else.
- No server of its own, and nothing is sent anywhere except directly to Google's own
  APIs (for sync) and a currency-rate API (for FX conversion) — both over HTTPS, both
  using the access token as a bearer header, never in a URL.
