# Changelog

Notable changes to the budget app, newest first. Each entry is user-facing — see git
history for full implementation detail.

## 2027-01-02

- **Changed:** The Transactions page summary now shows "Budgeted this month" instead
  of "Debit balance", plus two new figures: "Spent today" and a "Daily spend goal" — a
  recommended daily ceiling (remaining budget divided across the days left this month)
  that tightens automatically the more of the budget is already spent.

- **Added:** The Payee field on a transaction now offers a typeahead of payees you've
  used before — picking one still triggers the usual "suggest last envelope used for
  this payee" auto-fill. Still plain free text for a payee you haven't used yet.

- **Added:** Tags on a transaction now offer a typeahead of tags you've already used,
  shown as soon as you click into the field and narrowed as you type — still plain
  free text, so a brand-new tag works exactly as before.

- **Added:** A `PRIVACY.md` (linked from the README) spelling out exactly what's
  stored where, what Google Sheets sync does and doesn't protect, and the PIN lock's
  actual scope.

- **Changed:** The PIN-lock and Google-Sheets-sync privacy notes in Settings are now
  collapsed by default ("About this lock" / "About your data & privacy") instead of
  sitting open above the section's main controls.

- **Security:** Exported CSV files (payee, notes, envelope, and account names) are now
  protected against "CSV injection" — a field starting with `=`, `+`, `-`, `@`, or a
  tab no longer becomes a live formula when the file is later opened in Excel/Sheets.
  Re-importing the app's own export still recovers the original text exactly.

- **Security:** "Disconnect" in Sync settings now revokes the Google OAuth grant with
  Google itself, not just locally — it no longer stays listed under the Google
  Account's "Third-party apps with access" page after disconnecting in-app.

- **Security:** Added a Content-Security-Policy to the app, scoped to exactly the
  origins it actually talks to — hardens against any future script-injection bug.

- **Changed:** The "Delete all transaction history" confirmation now accurately
  describes what it does when syncing to Google Sheets — the data can still exist in
  that spreadsheet's Archive tab(s) or in earlier backups, which this doesn't touch.

- **Changed:** Recurring transactions (on the Recurring page and the "set up a
  recurring transaction" shortcut in the envelope form) now use a Money
  out/Money in toggle instead of requiring a minus sign for payments — the
  amount field always takes a plain positive number.

- **Changed:** The split-allocation hint on a transaction now shows how much is
  left to allocate (or how much you're over by) instead of "Allocated $X of $Y" —
  no more doing the subtraction yourself while filling in rows.

- **Changed:** Splitting a transaction across multiple envelopes ("Split across
  multiple envelopes", was "Split across another envelope") now starts every
  envelope blank — the total no longer defaults onto whichever envelope you'd
  already picked before splitting, since it's no longer any one envelope's amount.

## 2027-01-01

- **Fixed:** The "Spending vs budget" report let a "money in" transaction (a refund
  or paycheck) assigned to an envelope reduce or negate that envelope's spend — spend
  there is now gross outflow only, matching every other spending report, since money
  in affects how much budget is left, not how much was spent.

- **Fixed:** The burn-down on Overview falsely flagged "Trending over budget" from
  any nonzero spend at all on day one of the month/year, even well under the even
  daily pace — it was comparing that day's spend against the ideal line's
  before-today value instead of its after-today one.

- **Added:** Six new Reports sections inspired by Goodbudget — Spending by payee,
  Spending vs budget, Budget allocation, Spending by month, and Income vs spending
  (each independent of the existing Spending by category report), plus a "Group by
  Category/Envelope" toggle on the existing Spending by category treemap.

- **Changed:** The Longevity and What-if scenarios sections are merged into one —
  your real settings now show up as the "Current" row of the same table instead of a
  separate display, and every row reports the average date among simulated paths
  that ran out of money, when any did.

- **Added:** A what-if scenario can now set its annual spend as a withdrawal rate (%
  of portfolio) instead of a fixed dollar amount, with quick-pick buttons for the
  Preserve capital / Spend down rates from Assumptions. Every row in the table shows
  its implied withdrawal rate regardless of which way its spend was entered.

- **Added:** A category with no envelopes yet now also shows the "+ Add envelope to
  {category}" shortcut, same as an expanded category with some already in it.

- **Added:** What-if scenarios can now be manually reordered with ▲/▼ buttons, same
  as categories.
- **Fixed:** Editing a what-if scenario's percentage fields (return, volatility,
  withdrawal rate) could show a long run of trailing decimals (e.g.
  "3.5000000000000004") instead of the clean value you entered.

- **Added:** Projections > Assumptions now has a "Reset" button next to each value to
  put it back to its default, plus a short note on why the defaults are what they are.

- **Added:** An expanded category now shows an "Add envelope to {category}" row at
  the bottom of its envelope list, pre-selecting that category in the form instead
  of needing to pick it from the dropdown.

- **Fixed:** The envelope field's typeahead on a transaction now actually shows
  suggestions on mobile. It used to rely on a native `<datalist>`, which iOS Safari
  barely renders at all — a custom dropdown replaces it and works the same on every
  device.
- **Changed:** "Split across another category" now reads "Split across another
  envelope" on the transaction form, matching the rest of the app's wording.
- **Changed:** The "delete everything" confirmation in Settings now just asks you to
  type "delete" (any case) instead of "DELETE EVERYTHING".

- **Fixed:** A crash ("Unexpected Application Error") hitting anyone who hadn't
  opened the app since before today's envelope-naming change — any envelope whose
  last edit predates that change had no name or series id recorded at all, which
  broke the very first screen that tried to sort envelopes by name. Those old
  envelopes are now automatically backfilled on launch (name taken from their
  category, since that's what the envelope was effectively named before), so
  existing budgets and history are preserved rather than lost.

- **Fixed:** Connecting sync to an existing Google Sheet (one this app never created)
  now always creates its Overview tab right away, same as a brand-new spreadsheet
  already did. Previously only the Events tab was guaranteed — Overview depended on
  a background write that silently failed against a tab that didn't exist yet, so it
  could simply never appear with nothing saying why.
- **Fixed:** That same Overview tab is now also always populated right after
  connecting — previously, if the spreadsheet's Events tab already exactly matched
  local data (nothing to push or pull), Overview would stay empty indefinitely, since
  populating it only happened as a side effect of a sync that actually changed
  something.

- **Changed:** Categories are flat again — a category can no longer be grouped under
  another one. Every category holds its own envelopes directly and folds/unfolds them
  with a click, the same as before; only the "Group under" option (one level of
  category-in-a-category nesting) is gone.

- **Fixed:** Categories can fold again — each one's heading (always shown, with its
  aggregate total) now collapses and expands its envelope list with a click, same as
  before; a prior fix that kept the category name from disappearing for small
  categories had accidentally turned off folding for them entirely.
- **Added:** A category's heading in the Envelopes list now shows its aggregate spent
  / budgeted total and a progress bar — summed across every envelope inside it — the
  same visual treatment an individual envelope row already gets.
- **Changed:** A category is always shown as a named heading in the Envelopes list
  again — even when it holds just one envelope — instead of disappearing into a bare
  envelope row with no visible category. Editing and deleting a category now happens
  right there too (an "Edit" button on the category's own heading), so the separate
  "Manage categories" section is gone — it had become a pure duplicate of what's now
  always on screen.
- **Changed:** Envelopes now have their own name, separate from their category —
  a category is purely an organizational folder that can hold any number of named,
  budgeted envelopes (e.g. "Home" holding both "Rent" and "Utilities" as separate
  envelopes, each tracked and budgeted independently). "Add envelope" now has its own
  required Name field above Category; a category with a single envelope still shows
  as one plain row same as before, and a category with several (or with
  sub-categories) expands to list every envelope inside it. Transactions and recurring
  rules now pick an envelope directly (free text with suggestions, never auto-creating
  — an unmatched or blank name falls back to Uncategorized), instead of a category.
  The envelope detail page moved from `/envelopes/<category>` to
  `/envelopes/<envelope>`.
- **Changed:** "Add category" no longer has a "Group under" field — a new category is
  always created at the top level for now. Reparenting an existing category still
  works from "Manage categories" → Edit.
- **Added:** A default "Uncategorized" category now exists from first launch — every
  device seeds it automatically, the same way the default accounts are seeded. Since
  "Add envelope" now only picks from existing categories, a brand-new install always
  has at least this one to start from instead of hitting "no categories yet" before
  ever visiting "Add category". Transactions left uncategorized already fell back to
  a category named this; it's just real and visible now instead of appearing the
  first time that happened.
- **Changed:** Categories and envelopes are distinct again: a category is only ever
  created via the "Add category" button (next to "Add envelope"), and "Add envelope"
  now picks from existing categories instead of creating one by typing a new name.
  Envelope rows have no category-editing actions at all (rename/reparent/delete all
  moved back into the "Manage categories" section, reached only from there). A
  category with no envelope for the period in view still shows in its normal spot in
  the list — grouped and sorted the same as any other — tagged "no envelope this
  period" rather than being hidden or moved elsewhere.
- **Fixed:** Deleting a category fired the delete without
  waiting for it, and the "is this actually safe to delete" check only ever lived in
  the UI's disabled-button state — so if that state was even briefly stale, a delete
  could go through while still referenced, or silently fail and leave the row looking
  untouched with no explanation. The delete now re-checks the real, current usage
  itself at the moment it runs and refuses with a visible reason if anything still
  points at it, rather than ever trusting the caller's snapshot.
- **Fixed:** Creating a new period's envelope for an already-categorized child
  category (e.g. budgeting "Rent" again next month, grouped under "Home") silently
  detached it from its parent unless you re-picked "Home" in the "Group under" field
  every single time — the field always started blank for a new envelope regardless of
  the category's actual current parent. Surfaced as the new "Manage categories" list
  showing a child as a top-level category on its own; the real bug predates that list
  and affected the main Envelopes page's grouping too. The field now correctly shows
  the existing parent the moment a typed/picked category name matches one.
- **Added:** A "Manage categories" section at the bottom of the Envelopes page lists
  every category (including ones with no envelope or children yet, which otherwise
  never showed up anywhere) and lets you create, rename, reparent, reorder, or delete
  one directly — no need to create a throwaway envelope just to get a category to
  exist. Delete is only available for a category nothing else references (no
  envelope in any period, no transaction, no recurring rule, and no child category) —
  when it's blocked, the row spells out why (e.g. "In use by 2 envelopes, 1
  transaction — can't delete"), shown visibly rather than only on hover.
- **Fixed:** On the Envelopes page, a category that's both a parent (has children)
  and has its own $0/no-spend envelope used to show that envelope as a separate row
  right under the group header — redundant, since it carried no information beyond
  the header's own name. That row is now skipped while it's genuinely empty; it
  still reappears normally the moment it has real spend or an actual budget, or if
  it stops having children. The category itself can still be edited via the group
  header's new "Edit category" link in this case.
- **Fixed:** Connecting to an existing, completely blank spreadsheet (one picked via
  "Connect existing" that this app never set up — no tabs of its own yet) failed with
  "Unable to parse range: Events!A2:A", since connecting assumed the Events tab it
  needs already existed. It's now created on the spot if missing, along with its
  header row — without that header, the very first push to a truly empty tab would
  have landed its first row where every pull expects a header instead, permanently
  hiding that one event from every future pull, on any device.
- **Added:** Google's own reason for a failing Sheets/Drive API request (e.g. "Unable
  to parse range: ...") now shows up in the app's error messages, not just a bare
  HTTP status code — needed to track down the bug above.
- **Added:** A "Nuclear option" in Settings → Danger zone deletes every bit of local
  data on this device — all entities, the full event log, the sync connection, PIN,
  and cached FX rates — then reloads into a blank, first-launch app. Gated behind
  typing "DELETE EVERYTHING" to confirm. Never touches a connected spreadsheet;
  it's a local-only reset.
- **Fixed:** Connecting to a different Google Sheets spreadsheet than the one this
  device was last syncing to (e.g. a brand-new blank one) could silently never push
  pre-existing local history to it, because the only local bookkeeping trying to
  detect "is this a different spreadsheet" didn't yet exist the first time a real
  device hit this case (an earlier same-day fix attempt missed this exact
  bootstrapping gap). Connecting now instead reconciles every local event directly
  against what the spreadsheet's Events tab actually contains, rather than trusting
  any local flag: anything genuinely missing there gets pushed, and anything already
  present is left alone (so reconnecting to the same spreadsheet still doesn't
  create duplicate rows). If you connected a device to a spreadsheet earlier today
  and suspect it didn't get your full history, disconnecting and reconnecting it now
  will correctly backfill whatever was missing.
- **Added:** A new Budget spreadsheet, and any weekly backup spreadsheet, is now
  placed inside a "Budget App" folder in Google Drive (created on first use)
  instead of sitting loose at the top level of Drive. A "Choose a folder
  location…" option in Settings lets you pick where that folder itself gets
  created, the first time — it's ignored afterward since the folder then
  already exists.
- **Fixed:** The "Choose a folder location…" picker still wouldn't let a folder
  itself be selected after the first attempted fix. Now combines every
  folder-related Picker flag Google documents (`setIncludeFolders`,
  `setMimeTypes`, `setSelectFolderEnabled`, `setParent('root')`) — Google's own
  reference docs don't spell out the exact required combination, so if this
  still doesn't work the plan is to drop the picker and let the "Budget App"
  folder be moved by hand in Drive afterward instead.
- **Added:** A "Danger zone" section in Settings can now permanently delete all
  transaction history in one confirmed action, while leaving envelopes, categories,
  accounts, and recurring rules untouched — useful for starting to track in earnest
  without losing the budget structure already set up.

## 2026-12-31

- **Fixed:** Several money values only showed their currency code when it happened to
  differ from USD — an envelope's own amount, a yearly goal's target, a recurring
  rule's amount (list and upcoming timeline), and a transaction's amount on a
  category's detail page all rendered as a bare, unlabeled number otherwise. They now
  always show their currency, so a value in your default currency is just as
  unambiguous as one you explicitly entered in something else.
- **Fixed:** A container category's own "no budget set" row rendered indented inside
  the same block as its actual children, reading as if the category had nested itself
  under itself. It now sits above that indented block instead, clearly separate from
  its children.
- **Added:** Creating a new envelope can now also set up a recurring transaction for
  it in the same step — the amount defaults to the envelope's own budget (negated),
  so it just needs a payee, cadence, and next-due date confirmed.
- **Added:** Envelopes (and groups) can now be reordered with ▲/▼ buttons instead of
  always sorting alphabetically — top-level items and groups move relative to each
  other, and a group's children move within that group independently. The order
  persists across periods and reloads.
- **Fixed:** A container category (one with children but no budget of its own) could
  end up listed as its own parent when re-creating its entry after deleting it, which
  then broke its group — and the group's expand/collapse toggle could get stuck
  permanently open once its own envelope was deleted. Also added an "Edit category"
  link on a container's group header, so its name/grouping can be changed even with
  no envelope of its own to attach an edit button to.
- **Added:** The yearly goal now shows a rough per-month figure alongside the total.
- **Added:** Envelope budgets can now be left blank to just track spending in a
  category without a target — useful for a parent category that only exists to group
  its children, but can also catch direct spend under it. Shown as "no budget set"
  instead of an alarming "$X / $0.00".
- **Added:** A parent category with nested envelopes now collapses to a single summary
  row (rolled-up spent/budgeted total) by default, expandable to see each child
  envelope's own detail.
- **Changed:** Editing an envelope now turns that same card into the edit form in
  place, instead of opening a separate box below it.
- **Fixed:** "Today"/"this period" were computed from UTC instead of your local wall
  clock — late evening on the last day of a month (or year) could silently assign new
  envelopes, transactions, and the yearly goal's "committed" total to the *next*
  month/year instead of the one you were actually in.
- **Added:** An "Assigned this month" total at the top of the Envelopes page, next to
  the period switcher.
- **Added:** A "Longevity" section on Projections — enter an estimated end date to see
  a fixed-return projected balance plus the odds (via a 1,000-path Monte Carlo spread
  around the assumed return) of not running out of money first.
- **Added:** A "Test annual spend" override on Projections to see how Coast-FIRE and
  saved what-if scenarios would change at a different spending level, with a one-click
  reset back to the calculated figure.
- **Added:** Hover tooltips explaining each field in the Projections Assumptions panel.
- **Changed:** Delete confirmations (transactions, envelopes, recurring rules,
  projection scenarios) now use an app-styled dialog instead of the browser's native
  confirm popup.
- **Added:** Yearly spending goals — set one overall target per calendar year from a
  new section on the Envelopes page, which also shows how much is committed across the
  year's monthly envelopes so far. Creating or editing a monthly envelope now shows a
  live warning if it would push the year's committed total past the goal.
- **Added:** Month/Year burn-down charts on Overview — an ideal straight-line spending
  pace versus actual remaining budget, with a warning banner when trending over pace
  and a projection of where you'll land by period's end.
- **Added:** The yearly goal can now be set in any currency, not just an implicit
  USD — shown alongside its USD-converted equivalent, which is what the burn-down
  chart and committed-budget comparisons actually use.
- **Added:** Non-USD transactions in the list now show their USD equivalent
  underneath, using the rate as of the transaction's own date (already stored, not a
  live re-conversion).
- **Changed:** Envelope budget and savings-target amount fields now explicitly label
  themselves "USD" — these have no per-entry currency (unlike transactions), so it
  wasn't previously clear what currency to enter.
- **Added:** Envelope budgets can now be entered in any currency, with the exchange
  rate locked to the first day of that envelope's month — stays stable for the whole
  period regardless of when within the month it's edited, same "never blocks saving"
  pending/retry behavior as transactions.

## 2026-12-30

- **Fixed:** The Google sign-in token now survives a page refresh (persisted in
  `sessionStorage` instead of memory only), so mobile reloads no longer force a fresh
  auth prompt every time. Still clears on full app close and still expires on its own
  schedule.

## 2026-12-29

- **Added:** Sync now runs automatically after every local change (debounced ~1.5s),
  instead of waiting for the periodic timer or the app regaining focus/network.
- **Added:** Overview tiles are clickable, linking through to the relevant detail page
  (Accounts, Reports, Transactions, Envelopes, or a specific category).
- **Added:** Transaction tags — free-form labels with a chip-style input, filterable in
  the transaction list, plus a new "By tag" spending dashboard on Reports.
- **Added:** Category suggestions in the transaction form now prioritize whatever
  you've budgeted an envelope for this period.
- **Added:** Recurring rules can be marked as transfers, same as regular transactions.
- **Added:** Yearly-recurring envelope goals (e.g. gifts, insurance) that auto-compute
  the required monthly contribution and reset each year, plus one-level envelope
  nesting with a rollup total for the parent category.
- **Added:** Configurable default currency (Settings), and a collapsible "Assumptions"
  panel on Projections exposing the previously-hardcoded return rate, withdrawal
  rates, and burn-rate window.
- **Added:** Required confirmation before deleting a transaction, envelope, recurring
  rule, or projection scenario.
- **Added:** Overview's "Next bill due" tile replaced with "This week's activity" and
  "Biggest category this month"; new "Budgeted this month" progress view. Future-dated
  incoming money no longer inflates the balance early — shown as "pending" instead.
- **Fixed:** Renaming an envelope's category was silently creating a duplicate category
  instead of renaming in place. Envelope cards now use a clearer bordered layout with a
  more prominent category name.

## 2026-12-28

- **Fixed:** A background sync retry loop that could surface an endless re-auth prompt
  on mobile browsers with third-party cookies blocked.
- **Added:** Transaction rows in the list are clickable (not just the Edit button) to
  open their details.
- **Added:** A day-to-day Debit balance tile alongside Net worth on Overview.
- **Fixed:** FX currency lookups were failing for every non-USD transaction after
  Frankfurter's API moved domains and broke the CORS redirect; currency entry is now
  collapsed behind a secondary toggle instead of an always-visible field.
- **Added:** The quick-entry "+" button moved to a thumb-reachable floating button at
  the bottom-right, on both Overview and Transactions.

## 2026-12-27

- **Added:** Quick-entry "+ Add transaction" button on Overview; the transaction form
  now defaults to money-out, with a small toggle for money-in, a collapsed
  secondary-link for the rare account-transfer case, and a fallback to "Uncategorized"
  instead of blocking submission.
- **Added:** Weekly rolling backups — up to 4 dated copies of the spreadsheet, kept in
  Google Drive, with automatic rotation and a manual "Back up now" button.
- **Changed:** Narrowed the Google OAuth scope from broad Sheets access down to
  `drive.file`, using Google's own Picker UI to connect to an existing spreadsheet
  instead of pasting a raw ID — only one (narrow) permission line shows at sign-in now.
- **Added:** Overview tab regeneration (a human-readable mirror of the data, never read
  back by the app) and a yearly compaction job that archives old event history into
  per-year tabs after writing and verifying the archive first.
- **Added:** Google Sheets sync — OAuth, push/pull engines with HLC-based conflict
  resolution, and Settings UI to connect a new or existing spreadsheet. This is the
  foundation the rest of the app's multi-device behavior builds on.
- Initial commit — local-only event-sourced budgeting app: accounts, transactions with
  splits, envelope budgeting with rollover, recurring transactions, multi-currency,
  retirement projections, reports, CSV import/export, and PIN lock.
