import { MAX_DURATION_MINUTES, MIN_DURATION_MINUTES } from '../../domain/constants'
import { getEndOptions } from '../../domain/rules'
import { minutesToTime, timeToMinutes } from '../../domain/time'
import type { Booking, DateKey, TimeOfDay, TimeRange } from '../../domain/types'

/** Two panes from this width; below it the form opens in a full-screen dialog. Keep in sync with the CSS. */
export const DESKTOP_MEDIA_QUERY = '(min-width: 900px)'

/** "Book" on a free slot pre-fills this duration, capped at the slot's end. */
const DEFAULT_DURATION_MINUTES = 60

/** The form's values. Only the user's actions change them, never a refetch. */
export type Draft = { start: TimeOfDay; end: TimeOfDay; title: string }

/** A server answer the form shows as an alert, keeping the draft. */
export type FormAlert =
  { kind: 'conflict'; conflictingBooking?: Booking } | { kind: 'error'; message: string }

type FormState = {
  /** Identifies one opening of the form, so a late server answer can't change a newer one. */
  session: number
  draft: Draft
  /** Field errors show after the first submit attempt. */
  submitted: boolean
  alert?: FormAlert
}

export type PanelState =
  | { mode: 'idle' }
  | ({ mode: 'create' } & FormState)
  | ({ mode: 'edit'; booking: Booking } & FormState)
  | { mode: 'unavailable'; reason: 'deleted' | 'locked' }

export function draftFromSlot(slot: TimeRange, title = ''): Draft {
  const start = timeToMinutes(slot.start)
  const end = Math.min(start + DEFAULT_DURATION_MINUTES, timeToMinutes(slot.end))
  return { start: slot.start, end: minutesToTime(end), title }
}

export function draftFromBooking(booking: Booking): Draft {
  return { start: booking.start, end: booking.end, title: booking.title ?? '' }
}

/**
 * A new start keeps the booking's duration if that end is available,
 * otherwise the end moves to the first available one.
 */
export function changeStart(
  draft: Draft,
  start: TimeOfDay,
  context: { date: DateKey; bookings: readonly Booking[]; editingId?: string },
): Draft {
  const duration = timeToMinutes(draft.end) - timeToMinutes(draft.start)
  // The same-duration end may be off the grid (e.g. 50 min), so it is offered explicitly.
  const keptEnd =
    duration >= MIN_DURATION_MINUTES && duration <= MAX_DURATION_MINUTES
      ? minutesToTime(timeToMinutes(start) + duration)
      : undefined
  const ends = getEndOptions({ ...context, start, selected: keptEnd }).filter(
    (option) => option.available,
  )
  const end = ends.find((option) => option.value === keptEnd) ?? ends[0]
  return { ...draft, start, end: end ? end.value : draft.end }
}
