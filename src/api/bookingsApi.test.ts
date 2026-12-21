import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../mocks/node'
import { expectApiError } from '../test/errors'
import { createBooking, getBookings, getConflictingBooking } from './bookingsApi'
import { ApiError } from './http'

// The mock server's behaviour is covered in src/mocks/handlers.test.ts.
// These tests cover what the client checks on its own.

describe('response shape checks', () => {
  it('rejects a bookings list with malformed items', async () => {
    server.use(http.get('*/api/bookings', () => HttpResponse.json([{ id: 1 }])))

    const error = await expectApiError(getBookings('2026-12-21'))
    expect(error.code).toBe('INTERNAL')
  })

  it('rejects bookings with malformed times instead of passing them to the UI', async () => {
    const malformed = { id: 'a', date: '2026-12-21', start: '9:00', end: '10:00' }
    server.use(http.get('*/api/bookings', () => HttpResponse.json([malformed])))

    const error = await expectApiError(getBookings('2026-12-21'))
    expect(error.code).toBe('INTERNAL')
  })

  it('rejects a created booking with a malformed body', async () => {
    server.use(http.post('*/api/bookings', () => HttpResponse.json({ ok: true }, { status: 201 })))

    const error = await expectApiError(
      createBooking({ date: '2026-12-21', start: '10:00', end: '11:00' }),
    )
    expect(error.code).toBe('INTERNAL')
  })
})

describe('getConflictingBooking', () => {
  const booking = { id: 'a', date: '2026-12-21', start: '10:00', end: '11:00' }

  it('returns the booking from a 409', () => {
    const error = new ApiError({
      status: 409,
      code: 'CONFLICT',
      details: { conflictingBooking: booking },
    })
    expect(getConflictingBooking(error)).toEqual(booking)
  })

  it('returns undefined when the details are missing or malformed', () => {
    expect(getConflictingBooking(new ApiError({ status: 409, code: 'CONFLICT' }))).toBeUndefined()
    expect(
      getConflictingBooking(
        new ApiError({ status: 409, code: 'CONFLICT', details: { conflictingBooking: { id: 1 } } }),
      ),
    ).toBeUndefined()
  })

  it('returns undefined for other errors', () => {
    const error = new ApiError({
      status: 400,
      code: 'VALIDATION',
      details: { conflictingBooking: booking },
    })
    expect(getConflictingBooking(error)).toBeUndefined()
  })
})
