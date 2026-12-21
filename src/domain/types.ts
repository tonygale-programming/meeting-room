/** Local calendar date, `YYYY-MM-DD`. */
export type DateKey = string

/** Local wall-clock time, `HH:mm` (24h). */
export type TimeOfDay = string

export type Booking = {
  id: string
  date: DateKey
  start: TimeOfDay
  end: TimeOfDay
  title?: string
}

export type BookingInput = Omit<Booking, 'id'>

export type TimeRange = Pick<Booking, 'start' | 'end'>

/**
 * Where a validation issue belongs in the form.
 * `time` holds cross-field problems of the start–end range (order, duration, overlap).
 */
export type IssueField = 'date' | 'start' | 'end' | 'time' | 'title'

export type ValidationCode =
  | 'INVALID_DATE'
  | 'INVALID_TIME'
  | 'OUTSIDE_WORKING_HOURS'
  | 'END_NOT_AFTER_START'
  | 'TOO_SHORT'
  | 'TOO_LONG'
  | 'PAST_DATE'
  | 'PAST_TIME'
  | 'OVERLAP'
  | 'TITLE_TOO_LONG'

export type ValidationIssue =
  | {
      code: Exclude<ValidationCode, 'OVERLAP'>
      field: IssueField
      message: string
    }
  | {
      code: 'OVERLAP'
      field: 'time'
      message: string
      conflictingBooking: Booking
    }

export type DayStatus = 'past' | 'today' | 'future'

export type BookingStatus = 'upcoming' | 'ongoing' | 'ended'

export type BookingPermissions = {
  canEdit: boolean
  canDelete: boolean
}

/** One choice in a start or end time picker. */
export type TimeOption = {
  value: TimeOfDay
  available: boolean
}
