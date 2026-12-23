# Meeting Room Booking

A frontend test task: a UI for booking a single meeting room within a working day (09:00–18:00).
Users pick a date, see its bookings, and create, edit or delete bookings. There is no real backend: a mock API (MSW) stands in for it.
Reviewers grade engineering care (business logic, UI states, error handling, API/UI separation, readable TS, responsiveness, a11y), not visual design.
The timebox is ~5h in total, including tests, README and deploy.

## Commands

```bash
npm run dev           # Vite dev server (MSW mock API in the browser)
npm run build         # typecheck + production build
npm run preview       # serve the production build
npm run typecheck     # tsc -b
npm run lint          # oxlint
npm run format        # prettier --write .
npm run format:check
npm test              # vitest run (once)
npm run test:watch
npm run check         # lint + format:check + test + build (build includes the typecheck)
```

Before reporting a step as done, run `npm run check`.

## Working agreement

- **Read [PLAN.md](PLAN.md) at the start of every session**: it has the step statuses and what comes next. After completing a step, update it (status, notes, deferred items).
- **The user owns all git operations** (add, commit, branch, push) and the AI chat export. Claude only uses read-only git commands (`status`, `diff`, `log`, `show`).
- **Work incrementally.** Do one plan step at a time, verify it, give a brief overview of the changes, then **stop and wait for review**.
- **Challenge decisions.** Push back on the user's ideas and on this file when something is wrong or overcomplicated, and give a recommendation, not just options.
- **Discuss UI design** with the user before implementing components.
- **Discuss stack changes first.** Any change to the agreed stack (replacing, adding or removing a library or tool, even when a template default changed) is discussed with the user before it is implemented.
- Keep it simple. No speculative abstractions.
- When requirements are unclear, decide, and record the decision with its reason (see the end of this file) instead of guessing silently.

## Stack

| Concern      | Choice                                               | Why                                                                                                    |
| ------------ | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Runtime      | Node 26 LTS (`.nvmrc`, `engines: 26.x`)              | Current Active LTS; Vercel default; major pinned so deploys do not jump to the next one                |
| Build        | Vite + React 19 + TypeScript (strict)                | A static SPA, so no SSR concerns; simple to deploy                                                     |
| Mock API     | MSW (`setupWorker` / `setupServer`)                  | Real `fetch` calls; one set of handlers for dev, the deployed demo and tests; swappable for a real API |
| Server state | TanStack Query                                       | Loading/error/refetch, per-date cache keys, mutation pending state, invalidation after 409             |
| UI state     | `useState` / props                                   | No global store needed                                                                                 |
| Forms        | Controlled form + pure `validateBooking()`           | Three fields; a form library adds nothing                                                              |
| Controls     | Native `<input type="date">`, `<select>`, `<dialog>` | Accessible by default; no UI kit                                                                       |
| Styles       | CSS Modules + CSS custom properties                  | No dependency; semantic class names                                                                    |
| Fonts        | IBM Plex Sans + Mono, self-hosted woff2              | Matches the design; no package and no third-party request; Cyrillic included for titles                |
| Tests        | Vitest + React Testing Library + MSW (node)          | Same handlers as the app; no E2E (future work)                                                         |
| Lint/format  | oxlint (Vite template default) + Prettier            | Fast; react, hooks, jsx-a11y and vitest rules                                                          |

## Project structure

```
src/
  domain/              pure TS business rules: no React, no fetch, no Date.now()
    types.ts           Booking, BookingInput, validation result types
    constants.ts       WORKDAY_START/END_MINUTES, MIN/MAX_DURATION_MINUTES, SLOT_STEP_MINUTES, TITLE_MAX_LENGTH
    time.ts            HH:mm <-> minutes, local date keys
    rules.ts           validateBooking, findConflict, time options, free gaps, getBookingPermissions
    guards.ts          isBooking / isRecord: shape and format checks for outside data
  api/                 network layer: no React
    http.ts            fetch wrapper -> typed ApiError
    bookingsApi.ts     getBookings, createBooking, updateBooking, deleteBooking
  mocks/               mock backend: the ONLY place that knows about MSW and localStorage
    store.ts           BookingStore interface; memory store (tests) and localStorage store (browser)
    seed.ts            demo data relative to today
    handlers.ts        createHandlers(store): validates with domain/, returns 400/404/409/500
    demo/              DemoControls panel (?demo=true) and its "simulate concurrent booking" state
    browser.ts         setupWorker with the localStorage store
    node.ts            setupServer with the memory store
  features/bookings/
    agenda.ts          getAgendaItems: bookings + free slots in time order (pure)
    panel.ts           panel state types, drafts, changedFields (pure)
    formatDate.ts      long and short date labels
    hooks/             TanStack Query hooks, useNow
    components/        feature components + co-located *.module.css
  app/                 composition root: main.tsx, App.tsx, DemoPanel.tsx, queryClient.ts, global.css, fonts.css + fonts/
  test/                setup.ts, render helpers
```

Tests are co-located: `rules.test.ts` next to `rules.ts`, `BookingPanel.test.tsx` next to `BookingPanel.tsx`.

## Layering rules (oxlint enforces the import rules via `no-restricted-imports`)

- Dependencies flow one way: `components -> hooks -> api -> http`. Components (`features/**/components/`) never call `fetch` or import runtime code from `api/`; they go through hooks. `import type` from `api/` (e.g. `ApiError`) is allowed.
- `domain/` and `api/` import no React, TanStack Query, `features/` or `mocks/`; `domain/` doesn't import `api/` either.
- `features/` never imports `mocks/` or `msw`. **Only `app/` may import `mocks/`**: it starts the worker, and lazily renders `DemoControls` when `?demo=true` (`DemoPanel.tsx`). Tests (`*.test.ts(x)`, `src/test/`) are exempt and use `mocks/node`.
- `domain/` is the single source of business rules. The UI and the mock server both use it, and the server still validates every request on its own.
- **localStorage exists only inside `mocks/`.** Tests use the in-memory store, reset after every test by `src/test/setup.ts`.
- The localStorage store reads on every operation (no cache), so two open tabs share data and produce real 409s.
- Data from outside the app (responses, storage) is checked with `domain/guards.ts` before use (types **and** formats: valid date key, `HH:mm` times, non-empty id), so time helpers never throw on it; `request()` returns `unknown` on purpose.
- Switching to a real API: set `VITE_API_MOCKING=disabled` and `VITE_API_BASE_URL`. Nothing in `features/` changes, and the mock code drops out of the bundle.

## API contract

```
GET    /api/bookings?date=YYYY-MM-DD  -> 200 Booking[]
POST   /api/bookings                  -> 201 Booking
PATCH  /api/bookings/:id              -> 200 Booking
DELETE /api/bookings/:id              -> 204
```

```ts
type Booking = { id: string; date: string; start: string; end: string; title?: string }
// date: YYYY-MM-DD, start/end: HH:mm
```

Error body for every non-2xx status:

```ts
{ error: { code: 'VALIDATION' | 'CONFLICT' | 'NOT_FOUND' | 'FORBIDDEN' | 'INTERNAL'; message: string; details?: unknown } }
```

| Status | Code         | When                                                      |
| ------ | ------------ | --------------------------------------------------------- |
| 400    | `VALIDATION` | A business rule is violated (hours, duration, past time)  |
| 403    | `FORBIDDEN`  | Editing or deleting a booking the permissions don't allow |
| 404    | `NOT_FOUND`  | The booking no longer exists                              |
| 409    | `CONFLICT`   | Overlaps another booking (`details.conflictingBooking`)   |
| 500    | `INTERNAL`   | Unexpected error                                          |

- A request that breaks a rule and also overlaps gets **400**. 409 means "valid, but the time is taken", so it only comes back when overlap is the only problem.
- 400 bodies carry `details.issues` (domain `ValidationIssue[]`); `message` is the first issue's message.
- `PATCH` body: `{ start?, end?, title? }`. Leaving `title` out keeps it, and `title: ''` clears it. A different `date` → 400 (bookings can't move between dates).
- Titles are trimmed by the server; a blank title is dropped.

`http.ts` turns every non-2xx response into an `ApiError { status, code, message, details }`. A failed connection (including one that drops while the body is read) becomes `status: 0, code: 'NETWORK'`, and a 2xx with a malformed body becomes `INTERNAL`. Cancellation (`AbortSignal`) is rethrown as is, not as an ApiError. The UI branches on `code`, never on message text.

Demo (`mocks/demo/`): with `simulateConflict` on, the next **valid** create/edit acts as if another user had just booked the first **free part** of the requested time that is itself a valid booking (every business rule holds, e.g. ≥ 30 min). The normal overlap check then returns the 409, and bookings never overlap. Invalid requests get their usual 400/409 and leave the switch on; so does a request with no valid free part (e.g. shrinking a booking, or extending it by 15 min). It switches itself off after firing.

## Business rules (domain/)

1. Start and end fall within 09:00–18:00. The latest start is 17:30.
2. `start < end`.
3. Duration ≥ 30 min.
4. Duration ≤ 2 h.
5. No overlap: `aStart < bEnd && bStart < aEnd`. **Touching is allowed** (10:00–11:00 + 11:00–12:00).
6. No past time, at minute precision: booking times are whole minutes, and a start is past once its minute has begun (at 09:30:00 and 09:30:59, 09:30 is past; 09:31 is not). The answer is the same for any `now` within a minute, so the UI's minute clock and the server always agree. Past dates are read-only. The start picker offers grid times and booking ends that haven't passed, so today's first grid option is the next minute rounded up to the step.
7. When editing, the booking's own `id` is excluded from the conflict check.
8. The server may return 409 even when the UI thought the slot was free. That's expected, not a bug.

Permissions (`getBookingPermissions(booking, now)`, the only place this policy lives):

- future booking (`now < start`): edit + delete
- ongoing (`start <= now < end`): **delete only**, which frees the remaining time
- ended (`end <= now`): read-only

## Conventions

### Time and dates

- Times are `HH:mm` strings at the boundaries and **minutes since midnight** for all math and comparisons.
- Dates are local `YYYY-MM-DD`. **Never use `toISOString()` for date keys**: it converts to UTC and gives the wrong day in the evening or early morning.
- Domain functions take `now` as a parameter; they never call `Date.now()` / `new Date()`. In the UI, `useNow()` provides the current time, updated as each minute begins (rule 6 is at minute precision, so its value within a minute doesn't matter).
- `SLOT_STEP_MINUTES` (15) is the only source of the time-grid step. Don't hardcode 15 or 30 anywhere else.

### Form and error handling

- **Server data never changes form values.** A refetch only changes how options are displayed.
- The time options are the step grid ∪ the edges of free gaps (booking ends for starts; booking starts and start + 30 min / + 2 h for ends) ∪ {current value}, each with an `available` flag. Unavailable options are disabled **except the current selection**, which stays visible, is labelled "(unavailable)" (it may be taken or past), and shows a field error. Submit stays blocked until the user changes it. The exception is an edit whose time is untouched (see below).
- **Agenda/picker invariant (tested both ways, plus a seeded randomized test):** the agenda shows exactly the time the form can book.
  - Every free slot from `getFreeSlots` can be picked: its start is an available start option and its end (capped at start + 2 h) is an available end option.
  - Every range the pickers allow lies inside one free slot. Today, a gap starts at its own start (09:00 or a booking end, possibly off-grid) if that hasn't passed, otherwise at now rounded up to the step.
  - Off-grid bookings must never create gaps the pickers can't express, or hide time the pickers allow.
- An edit sends only the fields the user changed since the form opened (start and end together), so it can't undo another client's change to the rest. The form skips the time rules while the time is untouched; permissions and the server's validation still apply.
- A save or delete that fails after its form or dialog was closed shows a page-level alert. A modal dialog hides the page, so `Dialog` repeats page messages that arrive while it is open. No failure is silent.
- 409: show an inline alert, invalidate `['bookings', date]`, keep every field value, and highlight the conflicting booking. The alert goes away once a fresh list shows that booking no longer takes the draft's time (derived, `isConflictCurrent`).
- 404 on edit: tell the user the booking no longer exists, then refetch. 404 on delete: treat it as success, then refetch.
- While a mutation is pending, the submit button is disabled (`aria-disabled`, so it keeps focus; the handler ignores clicks) and its label shows progress (no double submits).
- Every async view handles **loading, empty, error (with retry) and success**.

### React and TypeScript

- Function components, named exports (no default exports, except where a tool requires one).
- Props types are declared next to the component (`type BookingFormProps = {...}`).
- `strict` + `noUncheckedIndexedAccess`. No `any`, no non-null `!` without a comment explaining why.
- `import type` for type-only imports (enforced).
- Query keys come from a single factory (`bookingKeys.byDate(date)`), never inline arrays.
- Derive values instead of syncing state with `useEffect`.
- Formatting is Prettier (no semicolons, single quotes, width 100). Don't hand-format.

### Accessibility

- Every control has a visible `<label>`, except the date input in the day navigation, whose label is only for screen readers (the value says what it is). Field errors are linked with `aria-describedby`, and invalid fields get `aria-invalid`.
- Async status and errors are announced via `role="status"` / `role="alert"` (aria-live).
- The full flow works with the keyboard only; focus moves sensibly after save, cancel and delete (and back to the trigger after a dialog closes).
- Don't convey meaning by color alone: the selected or edited row has a badge as well as the accent.
- The accent (`#99ccff`) is too light for text, thin lines and focus rings: use it only as a fill, with black text.
- Focused fields and booking rows are filled with the accent (in the date input, only the active part); buttons keep a black focus ring, since a filled button looks like a primary one. Fills vanish in forced colours, so an outline shows there instead.

### Testing

- **Domain:** exhaustive unit tests for the rules, especially the boundaries (touching, exactly 30 min / 2 h, 17:30–18:00, now == start, edit self-overlap).
- **Integration:** RTL + MSW node server for key flows (list states, create, 409 keeps input and refreshes, edit, permissions).
- Query by role or label, not by test id or class name. Use `userEvent`, not `fireEvent`.
- Control time by passing `now` (domain) or with Vitest fake timers (UI), never with real time.

## Decisions

The hiring team answered our questions (2026-12-22):

- fixed steps (15 or 30 min) and arbitrary minute-level times are both allowed;
- how ongoing and ended bookings are handled, including early release, is up to us, documented in the README;
- English or Russian is fine, and no internationalisation is needed;
- anything else the assignment doesn't cover is up to us, as long as we can justify it.

We keep the current implementation. The README lists each decision **with its reason**:

- **Time:** the pickers use a 15-minute grid (`SLOT_STEP_MINUTES`), plus the edges of free gaps. The server accepts any whole minute, and off-grid bookings (e.g. 13:10 from another client) are shown and bookable around. A grid keeps the pickers short, and accepting any minute keeps us compatible with other clients.
- **Ongoing bookings: delete only**, which releases the room early (the rest of the slot becomes free). Changing a running meeting's times would rewrite time that has already passed.
- **Ended bookings: read-only.** They are history.
- **Weekends are bookable:** the assignment has no weekend rule.
- **Title:** optional, trimmed, at most 100 characters (`TITLE_MAX_LENGTH`).
- **An edit can't move a booking to another date:** moving it is deleting it and booking the new date, and that keeps `PATCH` simple.
- **Timezone:** the browser's local time is the room's time (one room, no real backend).
- **UI language:** English, with no i18n.
- **Mock data:** it lives in the browser (MSW), so each visitor has their own data, persisted in localStorage.
