import { addDays, toDateKey } from '../domain/time'
import type { Booking } from '../domain/types'

/**
 * Demo data around `now`: yesterday (read-only), today and tomorrow.
 * One booking is off the 15-minute grid on purpose (13:10), as a real API could return.
 */
export function createSeedBookings(now: Date): Booking[] {
  const today = toDateKey(now)
  const yesterday = addDays(today, -1)
  const tomorrow = addDays(today, 1)

  const entries: Array<[date: string, start: string, end: string, title?: string]> = [
    [yesterday, '10:00', '11:00', 'Sprint planning'],
    [yesterday, '15:00', '16:00', 'Team 1:1'],
    [today, '09:00', '09:30', 'Daily standup'],
    [today, '11:00', '12:30', 'Design review'],
    [today, '14:00', '15:00'],
    [today, '16:30', '17:15', 'Candidate interview'],
    [tomorrow, '09:00', '09:30', 'Daily standup'],
    [tomorrow, '13:10', '14:00', 'Client call'],
  ]

  return entries.map(([date, start, end, title]) => ({
    id: crypto.randomUUID(),
    date,
    start,
    end,
    ...(title === undefined ? {} : { title }),
  }))
}
