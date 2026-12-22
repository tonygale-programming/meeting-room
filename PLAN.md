# Implementation plan

Technical decisions, conventions and the working agreement live in [CLAUDE.md](CLAUDE.md). This file tracks **what is done and what comes next**.

Deliverables: the repo, a README (how to run it, what's done and what isn't, time spent), a deployed demo (MSW enabled), and the AI chat as .md (the user exports it).
Budget: ~5 h in total. If we fall behind, cut in this order: the demo toggle UI, then extra integration tests, then polish. The domain tests and 409 handling are never cut.

## Steps

Each step ends with a brief overview, then a pause for the user's review and commit.

| #   | Step                                                                                                                                                   | Status   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| 0   | Scaffold (Vite, strict TS, oxlint, Prettier, Vitest, MSW init) + CLAUDE.md                                                                             | Done     |
| 1   | Domain logic + unit tests                                                                                                                              | Done     |
| 2   | API layer + MSW mock server (stores, handlers, seed, demo state) + review fixes                                                                        | Done     |
| 2.5 | UI design discussion with the user (no code)                                                                                                           | Done     |
| 3   | Date navigation + agenda list with loading/empty/error states                                                                                          | Done     |
| 4   | Booking panel (aside/dialog hosts, `useMediaQuery` + `matchMedia` stub), form, validation, server errors, 409                                          | Done     |
| 5   | Delete with confirmation (ongoing = delete only, ended = read-only)                                                                                    | **Next** |
| 6   | Integration tests (RTL + MSW): list states, create, 409 keeps input and refreshes, edit self-overlap, permissions, and the cases from the UI decisions | To do    |
| 7   | Responsive and a11y pass: labels, aria-describedby, aria-live, focus, keyboard                                                                         | To do    |
| 8   | README and deploy                                                                                                                                      | To do    |

## UI decisions (agreed in step 2.5)

**Layout:** two panes on desktop (≥ 900px): the agenda, and a sticky form panel (`<aside>`, ~360px). On mobile the same `BookingForm` opens in a full-screen `<dialog>`. `useMediaQuery('(min-width: 900px)')` (`useSyncExternalStore`) picks the host; the CSS grid uses the same breakpoint. Light theme only, with colours as CSS custom properties (system font, greys + one indigo accent, 1px borders, 8px radius, ≥ 44px touch targets).

**Panel state** (discriminated union):

- `idle`: a hint and "+ New booking". On a past day: "Past date: read-only". If no time is left today: "No free time left today".
- `create` / `edit`: the form. `BookingPanel` owns the draft (`start`, `end`, `title`), the `submitted` flag and the mutation hooks, so crossing the breakpoint loses nothing.
- `unavailable`: `deleted` after a 404 on edit; `locked` after a 403 on edit, or when the derived permission is lost. Both have a Close button.
- Changing the date resets the panel to `idle`.

**Agenda:** bookings merged with `getFreeSlots`, in time order.

- Booking rows show a text status badge ("In progress", "Ended") and actions from `getBookingPermissions`. Accessible names include the booking ("Edit Design review, 11:00–12:30").
- The row being booked or edited is tagged "Selected" or "Editing"; after a 409, the conflicting row is tagged "Just booked".
- "Book" pre-fills start = slot start and end = min(start + 60 min, slot end), and "+ New" does the same with the first free slot.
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

**Delete:** a confirm `<dialog>`. For an ongoing booking the copy says it frees the rest of the slot. If the deleted booking was open in the panel, the panel goes back to `idle`.

**Focus and announcements:**

- Opening the form focuses the start select. Cancel and Esc return focus to the trigger.
- After a save, focus goes to the saved row; after a delete, to the next row, or to the day heading if the day is empty.
- One `role="status"` region announces each result.

**List states:**

- Loading: skeleton rows with `aria-busy`.
- Error: an alert with a Retry button.
- Empty: "No bookings for this day." with no times, because the free-slot rows already show the real free time.
- A background refetch shows a small "Updating…".

**Time:** `useNow` ticks on the minute boundary, so statuses and permissions change on time without a refetch.

**Demo controls:** a `<details>` panel in the bottom-left corner on desktop, at the end of the page on mobile.

**Extra step 6 tests:** after a 409, "Book" keeps the title; crossing the breakpoint keeps the draft; a 403 on edit shows `locked`; one test covers the mobile dialog host.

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
- The panel column (two-pane grid) arrives in step 4 with the form; the page is a single column for now.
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
  - 15 integration tests in `BookingPanel.test.tsx` and 5 unit tests in `panel.test.ts`.
- `/review-step 4` fixes, each with a regression test:
  - the edit panel checks permissions on the list's copy of the booking (another client may have moved it);
  - the locked text is neutral ("This booking has already started…"), since a 403 doesn't say if it is ongoing or ended;
  - fields are locked while saving (selects `disabled`, title `readOnly`), and Cancel reads "Close", because closing doesn't stop the request;
  - "Saving…" belongs to the form session that sent the save (`savingSession`), so a closed form's save never blocks the next form, and one save finishing doesn't clear another's pending state;
  - an edited booking's own (possibly off-grid) start and end are offered again; changing the start keeps an off-grid duration (13:10–14:00 moved to 14:15 ends at 15:05);
  - "Today" while on today keeps the form open.
- **Not checked in a real browser yet:** the dialog's top layer and backdrop, Escape inside native selects, and the two-pane layout. Run `/review-step 4` in a new session.

## Not yet in the browser

- The MSW worker hasn't run in a real browser yet (the App doesn't call the API). Check it in step 3, and check `npm run preview` before the deploy.

## Deferred (minor findings from the step 2 review)

- Title length counts UTF-16 code units, so emoji count as 2.
- `VITE_API_BASE_URL`: a trailing slash gives `//api`, and a value without a scheme becomes a same-origin path.
- Error codes are defined twice (`ErrorCode` in handlers, `ApiErrorCode` in http) and can drift apart.
- README note: a booking created to start "now" is ongoing at once, so it can't be edited (403).
- `unexpectedResponseError(status)` has a parameter that is almost never passed.

## Hiring team answers (2026-12-22)

Every open question is answered, and the current implementation stays (no code changes). The answers and our decisions are in "Decisions" in CLAUDE.md. Step 8: the README must state each decision with its reason, especially the ongoing/ended policy and early release, which the team asked us to document.
