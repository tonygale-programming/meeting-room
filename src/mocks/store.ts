import { isBooking } from '../domain/guards'
import { sortByStart } from '../domain/rules'
import type { Booking, DateKey } from '../domain/types'

/** Persistence of the mock backend. The app never sees it: it only talks HTTP. */
export type BookingStore = {
  /** Bookings on `date`, sorted by start. */
  list(date: DateKey): Booking[]
  get(id: string): Booking | undefined
  /** Inserts a booking, or replaces the one with the same id. */
  save(booking: Booking): void
  /** Returns false if there was nothing to remove. */
  remove(id: string): boolean
  reset(bookings?: readonly Booking[]): void
}

type Persistence = {
  load(): Booking[]
  write(bookings: Booking[]): void
}

/** Every operation loads fresh data, so other tabs' changes are seen immediately. */
function createStore({ load, write }: Persistence): BookingStore {
  return {
    list: (date) => sortByStart(load().filter((booking) => booking.date === date)),
    get: (id) => load().find((booking) => booking.id === id),
    save: (booking) => {
      write([...load().filter((existing) => existing.id !== booking.id), booking])
    },
    remove: (id) => {
      const bookings = load()
      const remaining = bookings.filter((booking) => booking.id !== id)
      write(remaining)
      return remaining.length !== bookings.length
    },
    reset: (bookings = []) => write([...bookings]),
  }
}

/** For tests: fast, isolated, reset between tests. */
export function createMemoryStore(initial: readonly Booking[] = []): BookingStore {
  let data = [...initial]
  return createStore({
    load: () => data,
    write: (bookings) => {
      data = bookings
    },
  })
}

/**
 * For the browser demo: data survives reloads and is shared between tabs,
 * so opening two tabs gives a real 409 when both book the same time.
 * Missing or corrupted data is replaced with `seed()`.
 */
export function createLocalStorageStore({
  key,
  seed,
}: {
  key: string
  seed: () => Booking[]
}): BookingStore {
  const write = (bookings: Booking[]) => localStorage.setItem(key, JSON.stringify(bookings))

  const load = (): Booking[] => {
    const stored = readJson(localStorage.getItem(key))
    if (Array.isArray(stored) && stored.every(isBooking)) {
      return stored
    }
    const seeded = seed()
    write(seeded)
    return seeded
  }

  return createStore({ load, write })
}

function readJson(raw: string | null): unknown {
  if (raw === null) return undefined
  try {
    return JSON.parse(raw)
  } catch {
    return undefined
  }
}
