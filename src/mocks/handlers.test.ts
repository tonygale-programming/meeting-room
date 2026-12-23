import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createBooking,
  deleteBooking,
  getBookings,
  getConflictingBooking,
  updateBooking,
} from '../api/bookingsApi'
import { request } from '../api/http'
import type { Booking } from '../domain/types'
import { expectApiError } from '../test/errors'
import { testDemoState, testStore } from './node'

// Contract tests of the mock API, called through the real client functions.

const TODAY = '2026-12-21'
const TOMORROW = '2026-12-22'
const YESTERDAY = '2026-12-20'

const booking = (
  id: string,
  start: string,
  end: string,
  date = TODAY,
  title?: string,
): Booking => ({
  id,
  date,
  start,
  end,
  ...(title === undefined ? {} : { title }),
})

beforeEach(() => {
  // Fake only Date: the server's "now" is 10:00 today, while timers and fetch stay real.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 21, 10, 0))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('GET /api/bookings', () => {
  it('returns the bookings of the date sorted by start', async () => {
    testStore.reset([
      booking('b', '13:00', '14:00'),
      booking('x', '09:00', '10:00', TOMORROW),
      booking('a', '09:00', '09:30'),
    ])

    const bookings = await getBookings(TODAY)
    expect(bookings.map((b) => b.id)).toEqual(['a', 'b'])
  })

  it('returns an empty list for a free day', async () => {
    await expect(getBookings(TOMORROW)).resolves.toEqual([])
  })

  it.each(['2026-02-30', ''])('rejects the invalid date "%s"', async (date) => {
    const error = await expectApiError(getBookings(date))
    expect(error).toMatchObject({ status: 400, code: 'VALIDATION' })
  })
})

describe('POST /api/bookings', () => {
  it('creates a booking with a server id and a trimmed title', async () => {
    const created = await createBooking({
      date: TODAY,
      start: '11:00',
      end: '12:00',
      title: '  Sync  ',
    })

    expect(created).toEqual({
      id: expect.any(String),
      date: TODAY,
      start: '11:00',
      end: '12:00',
      title: 'Sync',
    })
    await expect(getBookings(TODAY)).resolves.toEqual([created])
  })

  it('drops a blank title', async () => {
    const created = await createBooking({ date: TODAY, start: '11:00', end: '12:00', title: ' ' })
    expect(created).not.toHaveProperty('title')
  })

  it('rejects a business-rule violation with 400 and the issues', async () => {
    const error = await expectApiError(createBooking({ date: TODAY, start: '11:00', end: '13:30' }))

    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION',
      message: "A booking can't be longer than 2 hours.",
      details: { issues: [{ code: 'TOO_LONG', field: 'time' }] },
    })
  })

  it('rejects a start in the past', async () => {
    const error = await expectApiError(createBooking({ date: TODAY, start: '09:30', end: '10:30' }))
    expect(error).toMatchObject({ status: 400, details: { issues: [{ code: 'PAST_TIME' }] } })
  })

  it('rejects an overlap with 409 and the conflicting booking', async () => {
    const existing = booking('a', '11:00', '12:00', TODAY, 'Design review')
    testStore.reset([existing])

    const error = await expectApiError(createBooking({ date: TODAY, start: '11:30', end: '12:30' }))

    expect(error).toMatchObject({ status: 409, code: 'CONFLICT' })
    expect(getConflictingBooking(error)).toEqual(existing)
  })

  it('accepts a booking that touches existing ones', async () => {
    testStore.reset([booking('a', '11:00', '12:00'), booking('b', '13:00', '14:00')])
    await expect(
      createBooking({ date: TODAY, start: '12:00', end: '13:00' }),
    ).resolves.toMatchObject({ start: '12:00', end: '13:00' })
  })

  it('prefers 400 over 409 when the request also breaks another rule', async () => {
    testStore.reset([booking('a', '11:00', '12:00')])
    const error = await expectApiError(createBooking({ date: TODAY, start: '11:00', end: '13:30' }))
    expect(error.code).toBe('VALIDATION')
  })

  it('rejects a malformed body', async () => {
    const error = await expectApiError(
      request('/api/bookings', { method: 'POST', body: { date: TODAY, start: 1100 } }),
    )
    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION',
      message: 'Body must include date, start and end.',
    })
  })

  it('names the title when only the title has the wrong type', async () => {
    const error = await expectApiError(
      request('/api/bookings', {
        method: 'POST',
        body: { date: TODAY, start: '11:00', end: '12:00', title: 42 },
      }),
    )
    expect(error).toMatchObject({ status: 400, message: 'Title must be a string.' })
  })
})

describe('PATCH /api/bookings/:id', () => {
  it('updates times and title', async () => {
    testStore.reset([booking('a', '11:00', '12:00', TODAY, 'Old')])

    const updated = await updateBooking('a', { start: '12:00', end: '13:00', title: 'New' })

    expect(updated).toEqual(booking('a', '12:00', '13:00', TODAY, 'New'))
    await expect(getBookings(TODAY)).resolves.toEqual([updated])
  })

  it('allows saving the same time (no conflict with itself)', async () => {
    testStore.reset([booking('a', '11:00', '12:00')])
    await expect(updateBooking('a', { start: '11:00', end: '12:00' })).resolves.toMatchObject({
      start: '11:00',
    })
  })

  it('keeps the title when it is left out and clears it with an empty string', async () => {
    testStore.reset([booking('a', '11:00', '12:00', TODAY, 'Sync')])

    await expect(updateBooking('a', { end: '12:30' })).resolves.toMatchObject({ title: 'Sync' })
    await expect(updateBooking('a', { title: '' })).resolves.not.toHaveProperty('title')
  })

  it('rejects an overlap with another booking with 409', async () => {
    testStore.reset([booking('a', '11:00', '12:00'), booking('b', '12:00', '13:00')])

    const error = await expectApiError(updateBooking('a', { end: '12:30' }))
    expect(error.code).toBe('CONFLICT')
    expect(getConflictingBooking(error)?.id).toBe('b')
  })

  it('returns 404 for a booking that no longer exists', async () => {
    const error = await expectApiError(updateBooking('missing', { end: '12:30' }))
    expect(error).toMatchObject({ status: 404, code: 'NOT_FOUND' })
  })

  it('does not bring back a booking deleted while the request body is being read', async () => {
    testStore.reset([booking('a', '11:00', '12:00')])
    // Hooked here because MSW on Node buffers a slow body before the handler even starts.
    vi.spyOn(Request.prototype, 'json').mockImplementationOnce(async () => {
      testStore.remove('a')
      return { title: 'New' }
    })

    const error = await expectApiError(updateBooking('a', { title: 'New' }))

    expect(error).toMatchObject({ status: 404, code: 'NOT_FOUND' })
    expect(testStore.list(TODAY)).toEqual([])
  })

  it.each([
    ['ongoing', '09:30', '10:30', TODAY],
    ['ended', '09:00', '09:30', TODAY],
    ['on a past date', '11:00', '12:00', YESTERDAY],
  ])('returns 403 for a booking that is %s', async (_, start, end, date) => {
    testStore.reset([booking('a', start, end, date)])

    const error = await expectApiError(updateBooking('a', { title: 'Late change' }))
    expect(error).toMatchObject({ status: 403, code: 'FORBIDDEN' })
  })

  it('refuses to move a booking to another date', async () => {
    testStore.reset([booking('a', '11:00', '12:00')])

    const error = await expectApiError(
      request('/api/bookings/a', { method: 'PATCH', body: { date: TOMORROW } }),
    )
    expect(error).toMatchObject({ status: 400, code: 'VALIDATION' })
  })
})

describe('DELETE /api/bookings/:id', () => {
  it('removes an upcoming booking', async () => {
    testStore.reset([booking('a', '11:00', '12:00')])

    await expect(deleteBooking('a')).resolves.toBeUndefined()
    await expect(getBookings(TODAY)).resolves.toEqual([])
  })

  it('removes an ongoing booking to free the rest of the slot', async () => {
    testStore.reset([booking('a', '09:30', '10:30')])
    await expect(deleteBooking('a')).resolves.toBeUndefined()
  })

  it('returns 403 for an ended booking', async () => {
    testStore.reset([booking('a', '09:00', '09:30')])

    const error = await expectApiError(deleteBooking('a'))
    expect(error).toMatchObject({ status: 403, code: 'FORBIDDEN' })
  })

  it('returns 404 for a booking that no longer exists', async () => {
    const error = await expectApiError(deleteBooking('missing'))
    expect(error).toMatchObject({ status: 404, code: 'NOT_FOUND' })
  })
})

describe('unexpected failures', () => {
  it('answers 500 with the standard error body', async () => {
    vi.spyOn(testStore, 'list').mockImplementation(() => {
      throw new Error('Disk on fire')
    })
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const error = await expectApiError(getBookings(TODAY))
    expect(error).toMatchObject({ status: 500, code: 'INTERNAL' })
  })
})

describe('demo: simulated concurrent booking (rule 8)', () => {
  it('answers 409 for a slot that looked free, then switches itself off', async () => {
    testDemoState.update({ simulateConflict: true })

    const error = await expectApiError(createBooking({ date: TODAY, start: '11:00', end: '12:00' }))

    expect(error.code).toBe('CONFLICT')
    expect(getConflictingBooking(error)).toMatchObject({ start: '11:00', end: '12:00' })
    expect(testDemoState.getSnapshot().simulateConflict).toBe(false)
    // The "other user's" booking is really there after a refetch.
    await expect(getBookings(TODAY)).resolves.toMatchObject([{ title: 'Another team' }])
  })

  it('takes only the part that was free when editing, so bookings never overlap', async () => {
    testStore.reset([booking('a', '10:30', '11:30')])
    testDemoState.update({ simulateConflict: true })

    const error = await expectApiError(updateBooking('a', { start: '11:00', end: '12:00' }))

    expect(error.code).toBe('CONFLICT')
    const bookings = await getBookings(TODAY)
    expect(bookings.map(({ start, end }) => `${start}–${end}`)).toEqual([
      '10:30–11:30',
      '11:30–12:00',
    ])
  })

  it('does not fire when no one else could have taken the time (shrinking a booking)', async () => {
    testStore.reset([booking('a', '10:30', '11:30')])
    testDemoState.update({ simulateConflict: true })

    await expect(updateBooking('a', { end: '11:00' })).resolves.toMatchObject({ end: '11:00' })
    expect(testDemoState.getSnapshot().simulateConflict).toBe(true)
  })

  // Regressions: the simulation used to run before validation, so invalid requests saved
  // "Another team" bookings that broke the rules and used up the switch.
  it.each([
    ['a past date', { date: YESTERDAY, start: '10:00', end: '11:00' }],
    ['a booking longer than 2 hours', { date: TODAY, start: '12:00', end: '16:00' }],
    ['an invalid date', { date: 'nope', start: '11:00', end: '12:00' }],
    ['an invalid time', { date: TODAY, start: '25:00', end: '26:00' }],
  ])('rejects %s with 400 and leaves the store and the switch alone', async (_, input) => {
    testDemoState.update({ simulateConflict: true })

    const error = await expectApiError(createBooking(input))

    expect(error).toMatchObject({ status: 400, code: 'VALIDATION' })
    expect(testStore.list(input.date)).toEqual([])
    expect(testDemoState.getSnapshot().simulateConflict).toBe(true)
  })

  it('does not add a booking when the request overlaps anyway', async () => {
    const existing = booking('a', '11:00', '12:00')
    testStore.reset([existing])
    testDemoState.update({ simulateConflict: true })

    const error = await expectApiError(createBooking({ date: TODAY, start: '11:30', end: '12:30' }))

    expect(getConflictingBooking(error)).toEqual(existing)
    expect(testStore.list(TODAY)).toEqual([existing])
    expect(testDemoState.getSnapshot().simulateConflict).toBe(true)
  })

  it('does not fire when the free part is shorter than the minimum duration', async () => {
    testStore.reset([booking('a', '10:30', '11:30')])
    testDemoState.update({ simulateConflict: true })

    await expect(updateBooking('a', { end: '11:45' })).resolves.toMatchObject({ end: '11:45' })
    expect(testStore.list(TODAY)).toHaveLength(1)
    expect(testDemoState.getSnapshot().simulateConflict).toBe(true)
  })

  it('takes the first free part that is a valid booking', async () => {
    testStore.reset([booking('a', '10:30', '11:30')])
    testDemoState.update({ simulateConflict: true })

    // Free parts: 10:15–10:30 (too short) and 11:30–12:00.
    const error = await expectApiError(updateBooking('a', { start: '10:15', end: '12:00' }))

    expect(getConflictingBooking(error)).toMatchObject({ start: '11:30', end: '12:00' })
  })
})
