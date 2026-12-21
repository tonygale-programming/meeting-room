import { useQuery } from '@tanstack/react-query'
import { getBookings } from '../../../api/bookingsApi'
import type { DateKey } from '../../../domain/types'
import { bookingKeys } from './bookingKeys'

export function useBookings(date: DateKey) {
  return useQuery({
    queryKey: bookingKeys.byDate(date),
    queryFn: ({ signal }) => getBookings(date, signal),
  })
}
