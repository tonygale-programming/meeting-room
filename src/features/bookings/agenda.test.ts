import { describe, expect, it } from 'vitest'
import type { Booking } from '../../domain/types'
import { getAgendaItems } from './agenda'

const at = (time: string) => new Date(`2026-03-10T${time}:00`)
const booking = (id: string, start: string, end: string, date = '2026-03-10'): Booking => ({
  id,
  date,
  start,
  end,
})

const summary = (items: ReturnType<typeof getAgendaItems>) =>
  items.map((item) =>
    item.kind === 'booking'
      ? `${item.booking.start}-${item.booking.end} ${item.status}`
      : `${item.slot.start}-${item.slot.end} free`,
  )

describe('getAgendaItems', () => {
  it('merges bookings and free slots in time order, with statuses', () => {
    const bookings = [
      booking('b', '14:00', '15:00'),
      booking('a', '09:00', '09:30'),
      booking('c', '10:00', '11:00'),
    ]
    expect(summary(getAgendaItems({ date: '2026-03-10', bookings, now: at('10:20') }))).toEqual([
      '09:00-09:30 ended',
      '10:00-11:00 ongoing',
      '11:00-14:00 free',
      '14:00-15:00 upcoming',
      '15:00-18:00 free',
    ])
  })

  it('ignores bookings of other dates', () => {
    const bookings = [booking('a', '10:00', '11:00', '2026-03-11')]
    expect(summary(getAgendaItems({ date: '2026-03-12', bookings, now: at('10:20') }))).toEqual([
      '09:00-18:00 free',
    ])
  })

  it('shows no free slots on a past day', () => {
    const bookings = [booking('a', '10:00', '11:00', '2026-03-09')]
    expect(summary(getAgendaItems({ date: '2026-03-09', bookings, now: at('10:20') }))).toEqual([
      '10:00-11:00 ended',
    ])
  })
})
