import { isBooking, isRecord } from '../domain/guards'
import type { Booking, BookingInput, DateKey } from '../domain/types'
import { request, unexpectedResponseError, type ApiError } from './http'

const BOOKINGS_PATH = '/api/bookings'

export type CreateBookingRequest = BookingInput

/**
 * Fields to change. The date can't be changed (see the README assumptions).
 * `title: ''` clears the title; leaving `title` out keeps it.
 */
export type UpdateBookingRequest = Partial<Pick<Booking, 'start' | 'end' | 'title'>>

const bookingPath = (id: string) => `${BOOKINGS_PATH}/${encodeURIComponent(id)}`

export async function getBookings(date: DateKey, signal?: AbortSignal): Promise<Booking[]> {
  const data = await request(BOOKINGS_PATH, { query: { date }, signal })
  if (!Array.isArray(data) || !data.every(isBooking)) throw unexpectedResponseError()
  return data
}

export async function createBooking(input: CreateBookingRequest): Promise<Booking> {
  return expectBooking(await request(BOOKINGS_PATH, { method: 'POST', body: input }))
}

export async function updateBooking(id: string, changes: UpdateBookingRequest): Promise<Booking> {
  return expectBooking(await request(bookingPath(id), { method: 'PATCH', body: changes }))
}

export async function deleteBooking(id: string): Promise<void> {
  await request(bookingPath(id), { method: 'DELETE' })
}

/** The booking that caused a 409, if the server sent it. */
export function getConflictingBooking(error: ApiError): Booking | undefined {
  if (error.code !== 'CONFLICT' || !isRecord(error.details)) return undefined
  const booking = error.details.conflictingBooking
  return isBooking(booking) ? booking : undefined
}

function expectBooking(data: unknown): Booking {
  if (!isBooking(data)) throw unexpectedResponseError()
  return data
}
