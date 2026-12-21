import { minutesToTime, timeToMinutes } from '../../domain/time'
import { sortByStart, validateBooking } from '../../domain/rules'
import type { Booking, BookingInput, TimeRange } from '../../domain/types'

/**
 * A booking that another user could really have made a moment ago and that takes part of the
 * requested time: the first part of `requested` that no booking covers and that is itself a
 * valid booking (every business rule holds). `undefined` when there is none, e.g. when a
 * booking shrinks inside its own time or is extended by less than the minimum duration.
 */
export function findConcurrentBooking(
  requested: BookingInput,
  bookings: readonly Booking[],
  now: Date,
): BookingInput | undefined {
  return findUncoveredParts(requested, bookings)
    .map((part): BookingInput => ({ date: requested.date, ...part, title: 'Another team' }))
    .find((candidate) => validateBooking(candidate, { bookings, now }).length === 0)
}

/** The parts of `range` that no booking covers, in order. */
function findUncoveredParts(range: TimeRange, bookings: readonly Booking[]): TimeRange[] {
  const parts: TimeRange[] = []
  let cursor = timeToMinutes(range.start)
  const end = timeToMinutes(range.end)

  for (const booking of sortByStart(bookings)) {
    const bookingStart = timeToMinutes(booking.start)
    const bookingEnd = timeToMinutes(booking.end)
    if (bookingEnd <= cursor) continue
    if (bookingStart >= end) break
    if (bookingStart > cursor) {
      parts.push({ start: minutesToTime(cursor), end: minutesToTime(bookingStart) })
    }
    cursor = bookingEnd
  }

  if (cursor < end) parts.push({ start: minutesToTime(cursor), end: minutesToTime(end) })
  return parts
}
