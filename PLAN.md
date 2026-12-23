# Implementation plan

Technical decisions, conventions and the working agreement live in [CLAUDE.md](CLAUDE.md). This file tracks **what is done and what comes next**.

Deliverables: the repo, a README (how to run it, what's done and what isn't, time spent), a deployed demo (MSW enabled), and the AI chat as .md (the user exports it).
Budget: ~5 h in total. If we fall behind, cut in this order: the demo toggle UI, then extra integration tests, then polish. The domain tests and 409 handling are never cut.

## Steps

Each step ends with a brief overview, then a pause for the user's review and commit.

| #   | Step                                                                                                                                                   | Status |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| 0   | Scaffold (Vite, strict TS, oxlint, Prettier, Vitest, MSW init) + CLAUDE.md                                                                             | Done   |
| 1   | Domain logic + unit tests                                                                                                                              | Done   |
| 2   | API layer + MSW mock server (stores, handlers, seed, demo state) + review fixes                                                                        | Done   |
| 2.5 | UI design discussion with the user (no code)                                                                                                           | Done   |
| 3   | Date navigation + agenda list with loading/empty/error states                                                                                          | Done   |
| 4   | Booking panel (aside/dialog hosts, `useMediaQuery` + `matchMedia` stub), form, validation, server errors, 409                                          | Done   |
| 5   | Delete with confirmation (ongoing = delete only, ended = read-only)                                                                                    | Done   |
| 6   | Integration tests (RTL + MSW): list states, create, 409 keeps input and refreshes, edit self-overlap, permissions, and the cases from the UI decisions | Done   |
| 7   | Responsive and a11y pass: labels, aria-describedby, aria-live, focus, keyboard                                                                         | Done   |
| 7.5 | Demo controls, only with `?demo=true` (see Step 7.5 scope)                                                                                             | Done   |
| 7.6 | Visual redesign after the user's Figma mockup (see Step 7.6 notes)                                                                                     | Done   |
| 8   | README and deploy                                                                                                                                      | Done   |

## UI decisions (agreed in step 2.5)

The look (colours, fonts, sizes, badges, labels) was redesigned in step 7.6: where this section differs, the Step 7.6 notes win.

**Layout:** two panes on desktop (≥ 900px): the agenda, and a sticky form panel (`<aside>`, ~360px). On mobile the same `BookingForm` opens in a full-screen `<dialog>`, with the selected date under its heading. `useMediaQuery('(min-width: 900px)')` (`useSyncExternalStore`) picks the host; the CSS grid uses the same breakpoint. Light theme only, with colours as CSS custom properties (system font, greys + one indigo accent, 1px borders, 8px radius, ≥ 44px touch targets).

**Panel state** (discriminated union):

- `idle`: a hint ("New booking" is in the page header). On a past day: "Past date: read-only". If no time is left today: "No free time left today".
- `create` / `edit`: the form. `BookingsPage` owns the draft (`start`, `end`, `title`), the `submitted` flag and the mutation hooks, so crossing the breakpoint loses nothing.
- `unavailable`: `deleted` after a 404 on edit; `locked` after a 403 on edit, or when the derived permission is lost. Both have a Close button.
- Changing the date resets the panel to `idle`.

**Agenda:** bookings merged with `getFreeSlots`, in time order.

- Booking rows show a text status badge ("In progress", "Ended") and actions from `getBookingPermissions`. Accessible names include the booking ("Edit Design review, 11:00–12:30").
- The row being booked or edited is tagged "Selected" or "Editing"; after a 409, the conflicting row is tagged "Just booked".
- "Book" pre-fills start = slot start and end = min(start + 60 min, slot end), and "New booking" does the same with the first free slot.
- While a new booking is open, "Book" changes only the times: it keeps the title and clears the 409 alert.

**Form:**

- Start and end `<select>`s in a "Time" fieldset; unavailable options are disabled. A selected option that becomes unavailable stays visible as "(unavailable)" and shows a field error.
- When the start changes, the end keeps the duration if that end is still available, otherwise it moves to the first available end.
- Errors appear on the first submit and update live after it. `time` issues go under the fieldset. Focus moves to the first invalid field.

**Server errors:**

- 409: an alert names the conflicting booking, the values are kept, the date's query is invalidated, and focus goes to the start select.
- 404: on edit, the panel goes to `unavailable/deleted`; on delete, it counts as success.
- 403: refetch. On edit, the panel goes to `unavailable/locked`; on delete, an alert says the booking has ended. No retry hint.
- 400, 500 and NETWORK: an alert in the form with the values kept. Only 500 and NETWORK get a retry hint.
- If the form or dialog was closed before the failure arrived, a page-level alert shows it instead.

**Delete:** a confirm `<dialog>`. For an ongoing booking the copy says it frees the rest of the slot. If the deleted booking was open in the panel, the panel goes back to `idle`.

**Focus and announcements:**

- Opening the form focuses the start select. Cancel and Esc return focus to the trigger.
- After a save, focus goes to the saved row; after a delete, to the next booking row, else the previous one, else the day heading.
- One `role="status"` region announces each result.

**List states:**

- Loading: skeleton rows with `aria-busy`.
- Error: an alert with a Retry button.
- Empty: "No bookings for this day." with no times, because the free-slot rows already show the real free time.
- A background refetch shows a small "Updating…".

**Time:** `useNow` ticks on the minute boundary, so statuses and permissions change on time without a refetch.

**Demo controls:** a `<details>` panel in the bottom-left corner on desktop, at the end of the page on mobile.

**Extra step 6 tests** (all written in step 4): after a 409, "Book" keeps the title; crossing the breakpoint keeps the draft; a 403 on edit shows `locked`; one test covers the mobile dialog host.

## Step 7.5 scope

- Available only with `?demo=true`: without it, nothing is rendered and the panel's code is not loaded. It is also absent with `VITE_API_MOCKING=disabled`.
- Lets a reviewer trigger a 409 without a second tab: a "simulate concurrent booking" switch for the next valid create or edit, which turns itself off after firing.
- Already built in step 2: `demoState` (with `subscribe`, for `useSyncExternalStore`), the conflict logic in the handlers, and `resetDemoData()`. Added in this step: the panel and its lazy render (see Step 7.5 notes).
- A "Reset demo data" button (agreed): calls `resetDemoData()`, then refreshes the bookings, so the agenda shows the fresh data at once. Since step 7.6 it also resets the switch and the page.
- The README (step 8) should link to the demo with `?demo=true`.

## Step 3 notes

- `features/bookings/agenda.ts`: `getAgendaItems()` merges bookings and `getFreeSlots` in time order (pure, unit-tested).
- `app/queryClient.ts`:
  - queries retry up to 2 times, only for `NETWORK`/`INTERNAL`; mutations never retry;
  - `networkMode: 'always'`, so offline shows an error instead of loading forever;
  - `refetchOnReconnect: true` must be set explicitly, because TanStack turns it off in 'always' mode;
  - tests build their client from `createQueryClient()`, with only `retry` overridden.
- Rule 6 is now at **minute precision** in the domain (`firstFutureMinute` in `rules.ts`): a start is past once its minute has begun. Before, the rule compared with the exact time, so a UI snapshot taken at 09:30:00.000 kept offering 09:30 for a whole minute while the server rejected it. `useNow` returns the real time and ticks as each minute begins and when the tab becomes visible again. The only behaviour change: a 09:30 start at exactly 09:30:00.000 is now rejected. Mention it in the README decisions.
- `DayNavigator` keeps a draft for the date input, so Chrome's typing buffer isn't reset. It navigates only to valid dates with four-digit years (1000–9999), since Chrome reports partial years like `0202-…` while you type, and restores the date on blur. Prev/next are disabled at the bounds.
- Agenda messages:
  - "No bookings for this day." when the day has no bookings;
  - "No free time left today." / "No free time left on this day." whenever nothing is bookable, with or without bookings;
  - nothing extra on past days, which already show the read-only note.
- A failed background refetch keeps the list and shows an alert with Retry ("may be out of date"). The day heading is a polite live region.
- oxlint `jsx-a11y/prefer-tag-over-role` is off: `role="status"` is announced more reliably than `<output>` (VoiceOver).
- The step 3 review findings (date typing, offline, calendar edges, mobile header height, minor rendering issues) are fixed, with regression tests. Re-checked in headless Chrome 159: date typing digit by digit works (partial years send no request), offline shows an error and recovers on reconnect, and the mobile header is 157 px at 375×667 ("Today" wraps only below 360 px). Safari, Firefox and screen readers are not checked yet (step 7).

## Step 4 notes

- `features/bookings/panel.ts`:
  - the `PanelState` union (idle / create / edit / unavailable);
  - `Draft`, `FormAlert`, `DESKTOP_MEDIA_QUERY`;
  - `draftFromSlot` (60 min, capped) and `changeStart` (keeps the duration if that end is available, otherwise the first available end).
- `BookingsPage` owns all panel state (draft, submitted, alert, conflict id, announcement, focus), so swapping the aside for the dialog loses nothing.
  - Each opening of the form gets a `session` number, so a late server answer can't change a newer form or reopen a closed one.
  - Focus targets are kept in a ref and applied after the next render.
- `useSaveBooking` wraps create/update in one mutation and turns `ApiError` into a `SaveResult` (saved / conflict / not-found / forbidden / failed), so components never see HTTP.
  - On success, the saved booking goes into the day's cache at once (so it shows even if the refresh fails), then the day is refreshed in the background. After an error (409/403/404), the save stays pending until the list is fresh.
- `BookingPanel`: a sticky `<aside>` on desktop, a full-screen `<dialog>` on mobile (`showModal` in a layout effect, so the form's focus effect runs after it). Escape cancels in both.
- Locked state is derived during render from `getBookingPermissions`, not synced.
- Changes from the agreed design:
  - "New booking" sits in the page header at every width, not in the idle panel (one button instead of two on desktop);
  - the option label says "(unavailable)" instead of "(taken)";
  - the submit button uses `aria-disabled` while saving.
- Tests:
  - `src/test/viewport.ts` (a `matchMedia` stub with a settable width) and a `<dialog>` polyfill in `setup.ts`;
  - integration tests in `BookingPanel.test.tsx` and unit tests in `panel.test.ts`.
- `/review-step 4` fixes, each with a regression test:
  - the edit panel checks permissions on the list's copy of the booking (another client may have moved it);
  - the locked text is neutral ("This booking has already started…"), since a 403 doesn't say if it is ongoing or ended;
  - fields are locked while saving (selects `disabled`, title `readOnly`), and Cancel reads "Close", because closing doesn't stop the request;
  - "Saving…" belongs to the form session that sent the save (`savingSession`), so a closed form's save never blocks the next form, and one save finishing doesn't clear another's pending state;
  - an edited booking's own (possibly off-grid) start and end are offered again; changing the start keeps an off-grid duration (13:10–14:00 moved to 14:15 ends at 15:05);
  - "Today" while on today keeps the form open.
- **Not checked in a real browser yet:** Escape inside an open native select (headless Chrome doesn't open the native popup, see step 7). (The dialogs, the two-pane layout and crossing the breakpoint were checked in Chrome in step 5.)

## Step 5 notes

- Rows show "Delete" when `getBookingPermissions` allows it (upcoming and ongoing). Delete lives only in the agenda row, not in the edit form.
- `DeleteDialog`: a centred modal `<dialog>` at every width. Cancel is focused first. The ongoing copy says "Deleting it ends the booking now and frees the room until {end}". While deleting, the button reads "Deleting…" (`aria-disabled`, keeps focus) and Cancel reads "Close".
  - A 403, or a booking that ends while the dialog is open (derived from the list's copy and `now`), shows "This booking has already ended, so it can't be deleted.", removes Delete and focuses Close.
  - 500/NETWORK: an alert in the dialog; Delete stays available to retry.
- `useDeleteBooking`: 404 counts as success. On success the booking leaves the day's cache at once, then the day refreshes; after a 403 the delete stays pending until the list is fresh; other errors show at once.
- `BookingsPage`: deleting the booking open in the edit panel returns the panel to `idle`, and each result is announced ("Booking deleted, 14:00–15:00."). After a delete, focus goes to the next booking row, else the previous one, else the day heading. Cancel and Escape return focus to the row's Delete button, or to the row if that button is gone.
- `Dialog.tsx`: the native `<dialog>` host, extracted from `BookingPanel` and shared by both dialogs. New `danger` button variant in `global.css`.
- Tests: `DeleteDialog.test.tsx`; the existing row-text assertions now include "Delete".
- Checked in headless Chrome 159 (a CDP script against the dev server): keyboard open, Escape and confirm, with focus returning to the trigger and moving to the next row; the ongoing copy; a 404 while the dialog is open; mobile at 375 px (the dialog fits, 44 px buttons, Escape). jsdom can't simulate Escape on a native dialog, so only the browser check covers it.
- `/review-step 5` fixes, each with a regression test (the overflow fixes were checked in headless Chrome at 320, 375 and 1280 px, since jsdom has no layout):
  - deleting the booking open in the form ends that form session, and a late answer to its save is ignored, so it can't reopen the panel, move focus or announce "updated";
  - a late successful PATCH can't bring a deleted booking back: an edit only replaces its booking in the cache, never adds it. Before, it stayed in the list if the refetch failed;
  - a save or delete that fails after its form or dialog was closed (also by changing the date) shows a page-level alert that names the booking and its day. It stays until dismissed, or until that booking is saved or deleted;
  - the delete announcement uses the list's copy of the booking, as shown in the dialog;
  - 500/NETWORK/400 errors on save and delete show at once; only 409/403/404 wait for the list refresh;
  - long unbroken titles wrap in the delete dialog, the 409 alert and the overlap field error.
- An edit sends only what the user changed since the form opened (`changedFields` in `panel.ts`). Before, saving a title also sent the old time and undid a move made in another tab. Start and end are sent together if either changed, so two edits can't combine into a range nobody chose. If both tabs change the same field, the last save wins. Checked in two Chrome tabs.
  - The form checks only what it will send: while the time is untouched, its rules are skipped, so a title can be saved even if another client moved the booking and the old time was taken or has passed. The old time keeps its "(unavailable)" label, without an error. The permission check (on the list's copy) and the server's validation still apply.

## Step 6 notes

- The cases in the step's row were already covered by steps 3–5, so this was a gap check against the business rules and the UI decisions. Only tests changed.
- Added to `BookingPanel.test.tsx`:
  - a 409 on edit (a real overlap from another client): the changes are kept, the list refreshes, and another time can be saved;
  - past and taken times are disabled in the rendered selects;
  - a start that passes while the form is open is flagged and not submitted;
  - submitting again while saving sends one request;
  - the server-error test now covers a 400, a 500 and a lost connection, and saving again after each.
- `BookingsPage.test.tsx`: the navigation test also checks that a past day has no "New booking" button.
- Each behaviour was broken on purpose in a scratch copy, and the tests failed every time.
- jsdom can't check layout, Escape on native dialogs or real focus order: that stays with step 7.

## Step 7 notes

An audit in headless Chrome (axe-core, layout from 320 to 1280 px, keyboard flows, 200% text) came first. axe found nothing, before or after. Each problem below was reproduced, then fixed:

- **Focus after an early-closed delete:** if focus is on the deleted row, or in the panel that has that booking open (also when locked), it moves on like after a normal delete. Focus anywhere else is left alone.
- **Page-level alert:** it is now in the page header, and the page scrolls to it once when it arrives. The header isn't sticky while it shows.
- **Messages behind a dialog:** an open dialog hides the page from screen readers, so `Dialog` repeats the failures and announcements that arrive while it is open (mobile form and delete dialog). Older ones are not repeated.
- **Focus return in Safari:** the trigger comes from the click event, not from `document.activeElement`.
- **Repeated messages:** saving the same booking twice gives the same text, which wasn't announced again. Each announcement is now a new element.
- **Sticky mobile header:**
  - it hid focused controls when tabbing backwards: `scroll-padding-top` prevents that;
  - it no longer sticks on short screens (landscape phones), on screens under 360 px, or with enlarged text (limits in `em`).
- **200% text at 375 px:** the date controls wrap instead of widening the page.
- **Tablets:** 44 px controls on touch screens wider than the breakpoint too (`pointer: coarse`).

Tests: new ones in `BookingPanel.test.tsx` and `DeleteDialog.test.tsx`; each one that covers a fix fails on the code before it. The layout and the scrolling are only checked in Chrome, since jsdom has no layout.

`/review-step 7` fixes: a sticky header with an alert in it could cover the whole agenda on small screens or with enlarged text (now not sticky); messages were hidden behind the delete dialog, and successes behind the mobile form; focus was lost when a locked panel closed. Checked in Chrome with a 100-character title at 320×256, 320×568, 375×667 (also with 200% text), 667×375, 899×700 and 1280×800: the agenda stays usable, and every focused control is visible in both tab directions.

**Not checked:** real Safari (its click behaviour was simulated in Chrome and jsdom), Firefox, screen readers, and Escape inside an open native select.

## Step 7.5 notes

- `mocks/demo/DemoControls.tsx` is the panel (props only). `app/DemoPanel.tsx` connects it to the browser backend and the query cache, and `App.tsx` loads it lazily. If its download fails, the page works without it.
- It is a `<section>`, not an `<aside>`: `BookingsPage` moves focus out of an aside when the booking open in it is deleted.
- On desktop the panel is fixed, so the page gets extra room at the end and `scroll-padding-bottom`: rows can scroll clear of it, and focused controls stop above it.
- On mobile the form covers the page, so turn the switch on before opening the form (mention it in the README).
- Tests: `src/app/App.test.tsx`. Each one was checked to fail with its behaviour broken, except the 409 one.
- "Demo data reset." hides after 4 seconds.
- The form's time selects were too narrow for "09:30 (unavailable)" (177 px needed, 162 px available in the desktop panel). They now stack unless each gets at least 12rem, so they stack in the desktop panel and on phones.
- "Uncaught (in promise) TypeError: Failed to fetch" at `mockServiceWorker.js:533` is not an app bug: MSW forwards requests that aren't for our API, and logs this when their server can't be reached. Reproduced by reloading with the server stopped, and with a request to an unreachable host (as a browser extension can send). Bookings requests never take that path. The file is generated by MSW, so don't edit it.
- Checked in headless Chrome 159 against a production build: keyboard use, a 409 and a reset, no focused control hidden at 1280×800, 900×500 and 1280×400, mobile at 375 px (no sideways scroll there or at 320 px), and a blocked download of the panel. With `VITE_API_MOCKING=disabled` the panel is not in the bundle.

## Step 7.6 notes

A restyle after the user's Figma mockup (desktop, create state). The restyle didn't change behaviour, business rules or accessible names, and no test had to change.

- **Look:** white, black 1.5px outlines, `#99ccff` for primary actions and the selected row, red only for errors and the final Delete. No shadows or gradients. All tokens are in `global.css`.
- **Sizes (desktop):** 960px content = 624px agenda + 16px gap + 320px panel; 64px rows, 32px controls. Below 900px and on touch screens controls are 44px.
- **Fonts:** IBM Plex Sans and Mono (weights 500 and 700), self-hosted in `app/fonts/` with their licences. Mono is for times, dates and counters. The Cyrillic files load only when a title needs them.
- **Agreed differences from the mockup:**
  - the last free slot has "Book" (the mockup's "Delete" was a typo);
  - "Start" and "End" labels instead of one "Time" (now the hidden legend);
  - free slots are dashed, and the selected one keeps its "Selected" badge;
  - muted text is `#666`, since the mockup's `#808080` fails AA (3.95:1).
- **Selects** sit side by side, and stack while a selected time is "(unavailable)", which doesn't fit half the panel.
- **"New booking"** follows the date controls in the markup, so the desktop tab order matches the layout. On mobile it sits next to the title.
- **Badges** follow the title. Below 480px, time and buttons share the first line; below 360px the buttons go last.
- **Focus** (after review): focused fields and booking rows are filled with the accent instead of outlined; buttons keep the ring. The date input stays white, and only its active part (day, month, year or the calendar icon) is filled.
- **Fixed after review**, each with a regression test that failed before:
  - the 409 alert stayed after the conflicting booking was deleted. It is now checked against the list, and stays if the list couldn't be refreshed;
  - "Reset demo data" now also turns the conflict switch off and starts the page over (`key` on `BookingsPage`): the open form closes and the date goes back to today, where the sample data is.
- The date format comes from the browser's locale, and Firefox keeps its own calendar icon.
- Checked in headless Chrome: a pixel diff against the mockup (1-2px, mostly because 1x screens draw 1.5px borders as 1px); idle, create, edit, 409, delete, loading, error, past day and page alert; 320 to 1280px, 200% text, forced colours, and keyboard focus at 375 and 1280px. **Not checked:** Safari, Firefox, real phones.

## Full review fixes (before step 8)

Findings 2–6 of the full review at `ac0c710` are fixed, each with a regression test that failed before the fix:

- a 403 or 404 without our error body no longer talks about "this booking" (e.g. a static host without the mock API's worker);
- Retry moves focus to the day heading, since the button goes away. Free-slot rows are keyed by their end, so "Book" keeps focus when the slot's start passes;
- the mock PATCH reads the body before the booking, so a DELETE in between can't be undone. The other handlers have no `await` between reading and writing the store;
- free slots end at 18:00 even if another client has booked after working hours;
- the idle panel suggests picking a slot only once the bookings have loaded.

Finding 1 (undoing an edit whose response was lost) is a known limitation. It is in the README under "Known limitations".

Not fixed: focus is still lost if a focused button goes away for good as time passes (the last free slot of the day, or "Edit" when the booking starts).

## Step 8 notes

- The README is written against the assignment PDF.
- Deployed on Vercel: https://meeting-room-delta-cyan.vercel.app/ (demo controls: https://meeting-room-delta-cyan.vercel.app/?demo=true).
- The live demo was checked in headless Chrome with a fresh profile: the mock API starts, the demo controls appear only with `?demo=true`, and the README's 409 steps work (title and time kept, list refreshed, "Just booked" shown). Booking another time then saves, and the booking is still there after a reload. No console errors.
- The user sends the AI chat to the hiring team directly, so it is not in the repo. The README says it is provided separately.

## Production build

- The mock API and the edit flow work in Chrome with `npm run preview` (checked in step 5). The deployed demo is covered in the Step 8 notes.

## Deferred (minor findings from the step 2 review)

- Title length counts UTF-16 code units, so emoji count as 2.
- `VITE_API_BASE_URL`: a trailing slash gives `//api`, and a value without a scheme becomes a same-origin path.
- Error codes are defined twice (`ErrorCode` in handlers, `ApiErrorCode` in http) and can drift apart.
- `unexpectedResponseError(status)` has a parameter that is almost never passed.

## Hiring team answers (2026-12-22)

Every open question is answered, and the current implementation stays (no code changes). The answers and our decisions are in "Decisions" in CLAUDE.md. Step 8: the README must state each decision with its reason, especially the ongoing/ended policy and early release, which the team asked us to document.
