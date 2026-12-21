import { describe, expect, it } from 'vitest'
import { validateBooking } from '../domain/rules'
import { isValidTime, timeToMinutes } from '../domain/time'
import { SLOT_STEP_MINUTES } from '../domain/constants'
import { createSeedBookings } from './seed'

describe('createSeedBookings', () => {
  const now = new Date(2026, 11, 21, 10, 0)
  const bookings = createSeedBookings(now)

  it('covers yesterday, today and tomorrow', () => {
    expect(new Set(bookings.map((b) => b.date))).toEqual(
      new Set(['2026-12-20', '2026-12-21', '2026-12-22']),
    )
  })

  it('gives every booking a unique id', () => {
    expect(new Set(bookings.map((b) => b.id)).size).toBe(bookings.length)
  })

  it.each(bookings)(
    '$date $start–$end follows every business rule, as if created before yesterday',
    ({ id, ...input }) => {
      const longAgo = new Date(2026, 0, 1)
      expect(validateBooking(input, { bookings, now: longAgo, editingId: id })).toEqual([])
    },
  )

  it('includes an off-grid booking to exercise the gap edges in the pickers', () => {
    const offGrid = bookings.filter(
      (b) =>
        isValidTime(b.start) &&
        (timeToMinutes(b.start) % SLOT_STEP_MINUTES !== 0 ||
          timeToMinutes(b.end) % SLOT_STEP_MINUTES !== 0),
    )
    expect(offGrid.length).toBeGreaterThan(0)
  })
})
