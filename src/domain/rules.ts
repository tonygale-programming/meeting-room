import {
  MAX_DURATION_MINUTES,
  MIN_DURATION_MINUTES,
  SLOT_STEP_MINUTES,
  TITLE_MAX_LENGTH,
  WORKDAY_END_MINUTES,
  WORKDAY_START_MINUTES,
} from './constants'
import {
  formatTimeRange,
  getDayStatus,
  isValidDateKey,
  isValidTime,
  minutesOfDay,
  minutesToTime,
  timeToMinutes,
} from './time'
import type {
  Booking,
  BookingInput,
  BookingPermissions,
  BookingStatus,
  DateKey,
  TimeOfDay,
  TimeOption,
  TimeRange,
  ValidationIssue,
} from './types'

const WORKDAY_START = minutesToTime(WORKDAY_START_MINUTES)
const WORKDAY_END = minutesToTime(WORKDAY_END_MINUTES)
/** The latest start that still fits the minimum duration. */
const LAST_START_MINUTES = WORKDAY_END_MINUTES - MIN_DURATION_MINUTES
/** The earliest end that still fits the minimum duration. */
const FIRST_END_MINUTES = WORKDAY_START_MINUTES + MIN_DURATION_MINUTES

/**
 * Rule 6 at minute precision: the earliest start today that hasn't passed. Booking times are
 * whole minutes, and a minute is past once it has begun (at 09:30:00 and at 09:30:59, a 09:30
 * start is past). The result is the same for every `now` within one minute, so a UI clock that
 * updates once a minute agrees with the server, which passes the exact time.
 */
function firstFutureMinute(now: Date): number {
  return Math.floor(minutesOfDay(now)) + 1
}

// ---------------------------------------------------------------------------
// Overlap

/** Half-open intervals [start, end): ranges that only touch (10–11 and 11–12) do not overlap. */
export function rangesOverlap(a: TimeRange, b: TimeRange): boolean {
  return (
    timeToMinutes(a.start) < timeToMinutes(b.end) && timeToMinutes(b.start) < timeToMinutes(a.end)
  )
}

/** First booking on the same date that overlaps `slot`. `excludeId` skips the booking being edited. */
export function findConflict(
  slot: TimeRange & { date: DateKey },
  bookings: readonly Booking[],
  excludeId?: string,
): Booking | undefined {
  return bookings.find(
    (booking) =>
      booking.id !== excludeId && booking.date === slot.date && rangesOverlap(slot, booking),
  )
}

// ---------------------------------------------------------------------------
// Validation

export type ValidationContext = {
  /** Existing bookings; ones on other dates are ignored. */
  bookings: readonly Booking[]
  now: Date
  /** Id of the booking being edited, so that it does not conflict with itself. */
  editingId?: string
}

/** Trims the title; a blank title becomes `undefined`. */
export function normalizeTitle(title: string | undefined): string | undefined {
  const trimmed = title?.trim()
  return trimmed ? trimmed : undefined
}

/**
 * Checks every business rule and returns all issues found (an empty array means valid).
 * The UI uses it for instant feedback and the mock server uses it as the source of truth.
 */
export function validateBooking(
  input: BookingInput,
  { bookings, now, editingId }: ValidationContext,
): ValidationIssue[] {
  const issues: ValidationIssue[] = []

  if ((normalizeTitle(input.title)?.length ?? 0) > TITLE_MAX_LENGTH) {
    issues.push({
      code: 'TITLE_TOO_LONG',
      field: 'title',
      message: `Title must be ${TITLE_MAX_LENGTH} characters or fewer.`,
    })
  }

  // Format: the remaining checks need parseable values.
  const dateValid = isValidDateKey(input.date)
  const startValid = isValidTime(input.start)
  const endValid = isValidTime(input.end)
  if (!dateValid) {
    issues.push({ code: 'INVALID_DATE', field: 'date', message: 'Choose a valid date.' })
  }
  if (!startValid) {
    issues.push({ code: 'INVALID_TIME', field: 'start', message: 'Choose a start time.' })
  }
  if (!endValid) {
    issues.push({ code: 'INVALID_TIME', field: 'end', message: 'Choose an end time.' })
  }
  if (!dateValid || !startValid || !endValid) {
    return issues
  }

  const start = timeToMinutes(input.start)
  const end = timeToMinutes(input.end)

  // Rule 1: within the working day.
  if (start < WORKDAY_START_MINUTES || start >= WORKDAY_END_MINUTES) {
    issues.push({
      code: 'OUTSIDE_WORKING_HOURS',
      field: 'start',
      message: `Start must be between ${WORKDAY_START} and ${minutesToTime(LAST_START_MINUTES)}.`,
    })
  }
  if (end <= WORKDAY_START_MINUTES || end > WORKDAY_END_MINUTES) {
    issues.push({
      code: 'OUTSIDE_WORKING_HOURS',
      field: 'end',
      message: `End must be between ${minutesToTime(FIRST_END_MINUTES)} and ${WORKDAY_END}.`,
    })
  }

  // Rules 2–4: order and duration.
  const duration = end - start
  if (duration <= 0) {
    issues.push({
      code: 'END_NOT_AFTER_START',
      field: 'time',
      message: 'End time must be after start time.',
    })
  } else if (duration < MIN_DURATION_MINUTES) {
    issues.push({
      code: 'TOO_SHORT',
      field: 'time',
      message: `A booking must be at least ${formatDuration(MIN_DURATION_MINUTES)}.`,
    })
  } else if (duration > MAX_DURATION_MINUTES) {
    issues.push({
      code: 'TOO_LONG',
      field: 'time',
      message: `A booking can't be longer than ${formatDuration(MAX_DURATION_MINUTES)}.`,
    })
  }

  // Rule 6: no past time.
  const day = getDayStatus(input.date, now)
  if (day === 'past') {
    issues.push({ code: 'PAST_DATE', field: 'date', message: "You can't book a date in the past." })
  } else if (day === 'today' && start < firstFutureMinute(now)) {
    issues.push({
      code: 'PAST_TIME',
      field: 'start',
      message: 'This start time has already passed.',
    })
  }

  // Rules 5 and 7: no overlap, except with the booking being edited.
  if (duration > 0) {
    const conflict = findConflict(input, bookings, editingId)
    if (conflict) {
      issues.push({
        code: 'OVERLAP',
        field: 'time',
        message: `Overlaps with an existing booking ${describeBooking(conflict)}.`,
        conflictingBooking: conflict,
      })
    }
  }

  return issues
}

function formatDuration(minutes: number): string {
  if (minutes % 60 === 0) {
    const hours = minutes / 60
    return hours === 1 ? '1 hour' : `${hours} hours`
  }
  return `${minutes} minutes`
}

function describeBooking(booking: Booking): string {
  const range = formatTimeRange(booking.start, booking.end)
  return booking.title ? `${range} (${booking.title})` : range
}

// ---------------------------------------------------------------------------
// Time options for pickers

type OptionsContext = {
  date: DateKey
  bookings: readonly Booking[]
  now: Date
  editingId?: string
  /** The user's current choice. It is always included, even if it is off-grid or no longer available. */
  selected?: TimeOfDay
}

// Candidates are the step grid plus the edges of every free gap. Without the edges, an off-grid
// booking (from another client, or created before a step change) leaves gaps that the agenda
// shows as free but that no picker option can express, e.g. 10:10–10:40 with a 15-minute grid.
// Invariant (tested): the agenda's free slots and the pickers' available options match.

/**
 * Starts from 09:00 to the latest start that fits the minimum duration:
 * the step grid, the end of every booking on that date and, when editing, the booking's own start.
 * A start is available if the date is valid, it is not in the past, and the minimum-length
 * booking from it is free.
 */
export function getStartOptions({
  date,
  bookings,
  now,
  editingId,
  selected,
}: OptionsContext): TimeOption[] {
  const day = getDayStatus(date, now)
  const dateBookable = isValidDateKey(date) && day !== 'past'
  const earliestStart = firstFutureMinute(now)

  const isAvailable = (value: TimeOfDay): boolean => {
    const start = timeToMinutes(value)
    if (!dateBookable || (day === 'today' && start < earliestStart)) return false
    if (start < WORKDAY_START_MINUTES || start > LAST_START_MINUTES) return false
    const shortest = { date, start: value, end: minutesToTime(start + MIN_DURATION_MINUTES) }
    return !findConflict(shortest, bookings, editingId)
  }

  const bookingEnds = bookingsOn(date, bookings).map((booking) => timeToMinutes(booking.end))
  const candidates = candidateTimes(WORKDAY_START_MINUTES, LAST_START_MINUTES, [
    ...bookingEnds,
    ...editedTime(date, bookings, editingId, 'start'),
  ])
  return withSelected(candidates, selected).map((value) => ({
    value,
    available: isAvailable(value),
  }))
}

/**
 * Ends from start + min duration to start + max duration (capped at the end of the day):
 * the step grid, the start of every booking on that date, the edited booking's own end, and both
 * duration limits (so an off-grid start can still be booked for exactly 30 minutes or 2 hours).
 * An end is available if the date is valid and the start–end range is free and within the
 * duration limits. Whether the start itself is in the past is the start picker's concern.
 */
export function getEndOptions({
  start,
  date,
  bookings,
  editingId,
  selected,
}: Omit<OptionsContext, 'now'> & { start: TimeOfDay }): TimeOption[] {
  if (!isValidTime(start)) {
    return withSelected([], selected).map((value) => ({ value, available: false }))
  }

  const startMinutes = timeToMinutes(start)
  const dateValid = isValidDateKey(date)
  const isAvailable = (value: TimeOfDay): boolean => {
    const duration = timeToMinutes(value) - startMinutes
    return (
      dateValid &&
      startMinutes >= WORKDAY_START_MINUTES &&
      timeToMinutes(value) <= WORKDAY_END_MINUTES &&
      duration >= MIN_DURATION_MINUTES &&
      duration <= MAX_DURATION_MINUTES &&
      !findConflict({ date, start, end: value }, bookings, editingId)
    )
  }

  const first = startMinutes + MIN_DURATION_MINUTES
  const last = Math.min(startMinutes + MAX_DURATION_MINUTES, WORKDAY_END_MINUTES)
  const edges = [
    first,
    last,
    ...bookingsOn(date, bookings).map((booking) => timeToMinutes(booking.start)),
    ...editedTime(date, bookings, editingId, 'end'),
  ]
  return withSelected(candidateTimes(first, last, edges), selected).map((value) => ({
    value,
    available: isAvailable(value),
  }))
}

function bookingsOn(date: DateKey, bookings: readonly Booking[]): Booking[] {
  return bookings.filter((booking) => booking.date === date)
}

/** The edited booking's own start or end, which may be off the grid, so it can be picked again. */
function editedTime(
  date: DateKey,
  bookings: readonly Booking[],
  editingId: string | undefined,
  edge: 'start' | 'end',
): number[] {
  const edited = bookingsOn(date, bookings).find((booking) => booking.id === editingId)
  return edited ? [timeToMinutes(edited[edge])] : []
}

/**
 * Step-grid times (aligned to midnight) in [from, to], plus the `extra` minutes in that range.
 * Sorted and without duplicates.
 */
function candidateTimes(from: number, to: number, extra: readonly number[]): TimeOfDay[] {
  const minutes = new Set<number>()
  const firstGridTime = Math.ceil(from / SLOT_STEP_MINUTES) * SLOT_STEP_MINUTES
  for (let time = firstGridTime; time <= to; time += SLOT_STEP_MINUTES) {
    minutes.add(time)
  }
  for (const time of extra) {
    if (time >= from && time <= to) minutes.add(time)
  }
  return [...minutes].sort((a, b) => a - b).map(minutesToTime)
}

/** Adds the selected value (if valid and missing) in chronological order. */
function withSelected(times: TimeOfDay[], selected: TimeOfDay | undefined): TimeOfDay[] {
  if (!selected || !isValidTime(selected) || times.includes(selected)) {
    return times
  }
  return [...times, selected].sort((a, b) => timeToMinutes(a) - timeToMinutes(b))
}

// ---------------------------------------------------------------------------
// Free slots

/**
 * Bookable gaps between bookings on `date`, at least the minimum duration long.
 * Each gap starts at the earliest start the start picker offers in it (invariant, tested in both
 * directions: the agenda shows exactly the time the form can book). Today, that is the gap's own
 * start (09:00 or a booking end, possibly off the grid) if it hasn't passed, otherwise now
 * rounded up to the grid. Past and invalid dates have none.
 */
export function getFreeSlots({
  date,
  bookings,
  now,
}: Pick<OptionsContext, 'date' | 'bookings' | 'now'>): TimeRange[] {
  const day = getDayStatus(date, now)
  if (!isValidDateKey(date) || day === 'past') return []

  const earliestStart = firstFutureMinute(now)
  const firstStart = (gapStart: number): number =>
    day !== 'today' || gapStart >= earliestStart
      ? gapStart
      : Math.ceil(earliestStart / SLOT_STEP_MINUTES) * SLOT_STEP_MINUTES

  const slots: TimeRange[] = []
  const pushSlot = (gapStart: number, gapEnd: number) => {
    const from = firstStart(gapStart)
    // Another client's booking may start after working hours; the gap before it ends at 18:00.
    const to = Math.min(gapEnd, WORKDAY_END_MINUTES)
    if (to - from >= MIN_DURATION_MINUTES) {
      slots.push({ start: minutesToTime(from), end: minutesToTime(to) })
    }
  }

  let gapStart = WORKDAY_START_MINUTES
  for (const booking of sortByStart(bookingsOn(date, bookings))) {
    pushSlot(gapStart, timeToMinutes(booking.start))
    gapStart = Math.max(gapStart, timeToMinutes(booking.end))
  }
  pushSlot(gapStart, WORKDAY_END_MINUTES)

  return slots
}

export function sortByStart<T extends TimeRange>(bookings: readonly T[]): T[] {
  return [...bookings].sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start))
}

// ---------------------------------------------------------------------------
// Permissions

export function getBookingStatus(booking: Booking, now: Date): BookingStatus {
  const day = getDayStatus(booking.date, now)
  if (day === 'past') return 'ended'
  if (day === 'future') return 'upcoming'

  const nowMinutes = minutesOfDay(now)
  if (nowMinutes < timeToMinutes(booking.start)) return 'upcoming'
  if (nowMinutes < timeToMinutes(booking.end)) return 'ongoing'
  return 'ended'
}

/**
 * The only place this policy lives (our decision, explained in the README):
 * - upcoming: edit and delete
 * - ongoing: delete only, to free the rest of the slot
 * - ended: read-only
 */
export function getBookingPermissions(booking: Booking, now: Date): BookingPermissions {
  switch (getBookingStatus(booking, now)) {
    case 'upcoming':
      return { canEdit: true, canDelete: true }
    case 'ongoing':
      return { canEdit: false, canDelete: true }
    case 'ended':
      return { canEdit: false, canDelete: false }
  }
}
