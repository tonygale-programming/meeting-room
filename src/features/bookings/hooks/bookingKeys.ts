import type { DateKey } from '../../../domain/types'

/** The only source of query keys for bookings. */
export const bookingKeys = {
  all: ['bookings'] as const,
  byDate: (date: DateKey) => [...bookingKeys.all, date] as const,
}
