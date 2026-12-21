import { isValidDateKey, isValidTime } from './time'
import type { Booking } from './types'

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const isString = (value: unknown): value is string => typeof value === 'string'

/**
 * Shape and format check for data from outside the app (network, storage): after it passes,
 * the time helpers can't throw on the booking. Business rules are `validateBooking`'s job.
 */
export function isBooking(value: unknown): value is Booking {
  return (
    isRecord(value) &&
    isString(value.id) &&
    value.id !== '' &&
    isString(value.date) &&
    isValidDateKey(value.date) &&
    isString(value.start) &&
    isValidTime(value.start) &&
    isString(value.end) &&
    isValidTime(value.end) &&
    (value.title === undefined || isString(value.title))
  )
}
