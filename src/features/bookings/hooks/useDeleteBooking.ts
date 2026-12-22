import { useMutation, useQueryClient } from '@tanstack/react-query'
import { deleteBooking } from '../../../api/bookingsApi'
import { isApiError } from '../../../api/http'
import type { Booking, DateKey } from '../../../domain/types'
import { bookingKeys } from './bookingKeys'

export type DeleteRequest = { date: DateKey; id: string }

/** What the UI needs to know about a delete, without knowing about HTTP. */
export type DeleteResult =
  { kind: 'deleted' } | { kind: 'forbidden' } | { kind: 'failed'; message: string }

export function useDeleteBooking() {
  const queryClient = useQueryClient()
  const { mutateAsync } = useMutation({
    mutationFn: async ({ id }: DeleteRequest) => {
      try {
        await deleteBooking(id)
      } catch (error) {
        // Already gone (e.g. deleted in another tab): the user's goal is reached.
        if (isApiError(error) && error.code === 'NOT_FOUND') return
        throw error
      }
    },
    // The booking leaves the list at once, so it is gone even if the refresh below fails.
    onSuccess: (_data, { date, id }) =>
      queryClient.setQueryData<Booking[]>(
        bookingKeys.byDate(date),
        (list) => list && list.filter((booking) => booking.id !== id),
      ),
    // Every outcome refreshes the day. A 403 means the list is stale (the booking has ended), so
    // the delete stays pending until it is fresh. Other errors show at once.
    onSettled: (_data, error, { date }) => {
      const refresh = queryClient.invalidateQueries({ queryKey: bookingKeys.byDate(date) })
      return isApiError(error) && error.code === 'FORBIDDEN' ? refresh : undefined
    },
  })

  const remove = async (request: DeleteRequest): Promise<DeleteResult> => {
    try {
      await mutateAsync(request)
      return { kind: 'deleted' }
    } catch (error) {
      if (isApiError(error) && error.code === 'FORBIDDEN') return { kind: 'forbidden' }
      return {
        kind: 'failed',
        message: isApiError(error) ? error.message : 'Something went wrong. Please try again.',
      }
    }
  }

  return { remove }
}
