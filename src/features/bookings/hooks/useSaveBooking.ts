import { useMutation, useQueryClient } from '@tanstack/react-query'
import { createBooking, getConflictingBooking, updateBooking } from '../../../api/bookingsApi'
import { isApiError } from '../../../api/http'
import type { Booking, DateKey } from '../../../domain/types'
import { changedFields, type Draft } from '../panel'
import { bookingKeys } from './bookingKeys'

export type SaveRequest = {
  date: DateKey
  /** The booking being edited, as it was when the form opened. Without it, one is created. */
  editing?: Booking
  draft: Draft
}

/** What the UI needs to know about a save, without knowing about HTTP. */
export type SaveResult =
  | { kind: 'saved'; booking: Booking }
  | { kind: 'conflict'; conflictingBooking?: Booking }
  | { kind: 'not-found' }
  | { kind: 'forbidden' }
  | { kind: 'failed'; message: string }

export function useSaveBooking() {
  const queryClient = useQueryClient()
  const { mutateAsync } = useMutation({
    mutationFn: ({ date, editing, draft }: SaveRequest) => {
      if (editing) return updateBooking(editing.id, changedFields(editing, draft))
      const title = draft.title.trim()
      return createBooking({
        date,
        start: draft.start,
        end: draft.end,
        ...(title ? { title } : {}),
      })
    },
    // The saved booking goes into the list at once, so it shows even if the refresh below fails.
    // An edit only replaces its booking: if that was deleted meanwhile, a late answer must not
    // bring it back.
    onSuccess: (saved, { date, editing }) =>
      queryClient.setQueryData<Booking[]>(
        bookingKeys.byDate(date),
        (list) =>
          list &&
          (editing
            ? list.map((booking) => (booking.id === saved.id ? saved : booking))
            : [...list.filter((booking) => booking.id !== saved.id), saved]),
      ),
    // Every outcome refreshes the day. A 409, 403 or 404 means the list is stale, so the save
    // stays pending until it is fresh and the UI never shows the alert next to an old list.
    // Other errors say nothing about the list, so they show at once.
    onSettled: (_data, error, { date }) => {
      const refresh = queryClient.invalidateQueries({ queryKey: bookingKeys.byDate(date) })
      return isApiError(error) && ['CONFLICT', 'FORBIDDEN', 'NOT_FOUND'].includes(error.code)
        ? refresh
        : undefined
    },
  })

  // There is no `isPending`: the page tracks which form is saving, since a closed form's save can
  // still be in flight while another form is open.
  const save = async (request: SaveRequest): Promise<SaveResult> => {
    try {
      return { kind: 'saved', booking: await mutateAsync(request) }
    } catch (error) {
      return toSaveResult(error)
    }
  }

  return { save }
}

function toSaveResult(error: unknown): SaveResult {
  if (!isApiError(error)) {
    return { kind: 'failed', message: 'Something went wrong. Please try again.' }
  }
  switch (error.code) {
    case 'CONFLICT':
      return { kind: 'conflict', conflictingBooking: getConflictingBooking(error) }
    case 'NOT_FOUND':
      return { kind: 'not-found' }
    case 'FORBIDDEN':
      return { kind: 'forbidden' }
    default:
      // VALIDATION, INTERNAL, NETWORK: the message says what happened (and to retry, if useful).
      return { kind: 'failed', message: error.message }
  }
}
