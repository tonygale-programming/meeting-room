import {
  getBookingPermissions,
  getBookingStatus,
  getFreeSlots,
  sortByStart,
} from '../../domain/rules'
import { timeToMinutes } from '../../domain/time'
import type {
  Booking,
  BookingPermissions,
  BookingStatus,
  DateKey,
  TimeRange,
} from '../../domain/types'

export type AgendaItem =
  | { kind: 'booking'; booking: Booking; status: BookingStatus; permissions: BookingPermissions }
  | { kind: 'free'; slot: TimeRange }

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
  ).map((booking) => ({
    kind: 'booking',
    booking,
    status: getBookingStatus(booking, now),
    permissions: getBookingPermissions(booking, now),
  }))
  const freeItems: AgendaItem[] = getFreeSlots({ date, bookings, now }).map((slot) => ({
    kind: 'free',
    slot,
  }))

  const startOf = (item: AgendaItem) =>
    timeToMinutes(item.kind === 'booking' ? item.booking.start : item.slot.start)
  // Stable sort: a free slot never starts at the same minute as a booking.
  return [...bookingItems, ...freeItems].sort((a, b) => startOf(a) - startOf(b))
}

/** What the panel is working on, so the agenda can mark it. */
export type AgendaSelection =
  { kind: 'create'; range: TimeRange } | { kind: 'edit'; bookingId: string }

export function isWithin(inner: TimeRange, outer: TimeRange): boolean {
  return (
    timeToMinutes(outer.start) <= timeToMinutes(inner.start) &&
    timeToMinutes(inner.end) <= timeToMinutes(outer.end)
  )
}
