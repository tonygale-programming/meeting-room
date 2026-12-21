import { getBookingStatus, getFreeSlots, sortByStart } from '../../domain/rules'
import { timeToMinutes } from '../../domain/time'
import type { Booking, BookingStatus, DateKey, TimeRange } from '../../domain/types'

export type AgendaItem =
  { kind: 'booking'; booking: Booking; status: BookingStatus } | { kind: 'free'; slot: TimeRange }

/**
 * What the agenda shows for `date`: its bookings and the free slots between them, in time order.
 * Free slots come from `getFreeSlots`, so they match exactly what the form can book.
 */
export function getAgendaItems({
  date,
  bookings,
  now,
}: {
  date: DateKey
  bookings: readonly Booking[]
  now: Date
}): AgendaItem[] {
  const bookingItems: AgendaItem[] = sortByStart(
    bookings.filter((booking) => booking.date === date),
  ).map((booking) => ({ kind: 'booking', booking, status: getBookingStatus(booking, now) }))
  const freeItems: AgendaItem[] = getFreeSlots({ date, bookings, now }).map((slot) => ({
    kind: 'free',
    slot,
  }))

  const startOf = (item: AgendaItem) =>
    timeToMinutes(item.kind === 'booking' ? item.booking.start : item.slot.start)
  // Stable sort: a free slot never starts at the same minute as a booking.
  return [...bookingItems, ...freeItems].sort((a, b) => startOf(a) - startOf(b))
}
