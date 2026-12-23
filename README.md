# Meeting Room Booking

A UI for booking one meeting room within a working day (09:00–18:00).

- **App:** https://meeting-room-delta-cyan.vercel.app/
- **App with demo controls:** https://meeting-room-delta-cyan.vercel.app/?demo=true
- **AI chat:** provided separately
- **Time spent:** approximately 6 hours

## Run

Needs Node 26 (see `.nvmrc`).

```bash
npm ci
npm run dev      # http://localhost:5173
npm run check    # lint, formatting, tests and production build
```

No backend is needed: the mock API runs in the browser and keeps its data in `localStorage`.

### See a server conflict (409)

1. Open the app with `?demo=true` and go to tomorrow, where free slots are available at any time of day.
2. Expand **Demo controls** and turn on **Simulate a concurrent booking**.
3. Click **Book** on a free slot, enter a title and create the booking.

The server answers 409. The form keeps your title and time, the list refreshes, and the conflicting booking is marked "Just booked". Two tabs that book the same time give a real 409 too.

## What's done

- Pick a date, see its bookings and free slots, and create, edit or delete a booking.
- All 8 business rules, checked in the form and again by the mock server.
- Loading, empty, error (with retry) and saving states.
- Handling of conflicts, validation errors, lost connections, and bookings that were deleted or have started in the meantime.
- Desktop and mobile layouts, keyboard use, labelled fields, and announced errors and results.
- Unit tests for the rules, and integration tests for the main flows.

## Technical decisions

**Stack:** React, TypeScript, Vite, TanStack Query, MSW, CSS Modules, Vitest and React Testing Library.

```
src/domain/     business rules: pure functions, no React or network
src/api/        typed HTTP client
src/mocks/      mock server (MSW)
src/features/   UI and data hooks
src/app/        entry point, wires everything together
```

- **One set of rules.** The form and the mock server both use `domain/`, and the server validates every request itself.
- **MSW as the mock API.** The app makes real `fetch` calls, and the same handlers serve development, the demo and the tests.
- **Replaceable API.** The UI never imports the mocks (lint enforces it). To use a real server, build with `VITE_API_MOCKING=disabled` and `VITE_API_BASE_URL=https://…`.
- **TanStack Query for server data, `useState` for the rest.** It covers loading, errors, caching and refreshing after a conflict, so no global store is needed.
- **No form or UI library.** The form has three fields, and native controls are accessible by default.

## Assumptions

- **Time step:** the form offers 15-minute steps to keep the lists short. The server accepts any minute, so bookings like 13:10–14:00 from another client work too.
- **Ongoing bookings** can only be deleted, which frees the rest of the time. Editing one would change time that has already passed.
- **Ended bookings** are read-only, because they are history.
- **The current minute counts as past:** at 09:30 you can no longer book a 09:30 start.
- **The date of a booking can't be changed.** Delete it and book another day. This keeps editing simple.
- **Weekends** can be booked, since the task doesn't exclude them.
- **Time zone:** the browser's local time is the room's time.
- **Title** is optional, up to 100 characters.

## Known limitations

- **Browser coverage:** the app was checked in Chrome and in Safari, not in Firefox, on real phones or with a screen reader.
- **No live updates:** other people's changes appear when the list refreshes, for example when you return to the tab.
- **Undoing an edit after a lost response:** if an edit is saved but the connection drops before the answer arrives, changing the field back in the same form and saving again doesn't undo it. Reopening the booking and editing it again does.

## Future improvements

The priorities were the business rules and conflict handling first, then UI states and accessibility, then visual polish. With more time, I would:

- add end-to-end tests, including Safari and Firefox;
- add live updates, by polling or server events;
- resend every attempted field after a failed save, which fixes the lost-response case;
- split `BookingsPage` into smaller hooks.
