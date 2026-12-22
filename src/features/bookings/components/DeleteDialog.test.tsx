import { act, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Booking } from '../../../domain/types'
import { server, testStore } from '../../../mocks/node'
import { renderWithProviders, setFakeNow } from '../../../test/render'
import { BookingsPage } from './BookingsPage'

// Tuesday 10 March 2026, 10:20: Standup has ended, Design review is in progress.
const TODAY = '2026-03-10'
const booking = (id: string, start: string, end: string, title: string): Booking => ({
  id,
  date: TODAY,
  start,
  end,
  title,
})
const STANDUP = booking('standup', '09:00', '09:30', 'Standup')
const DESIGN_REVIEW = booking('design', '10:00', '11:00', 'Design review')
const PLANNING = booking('planning', '14:00', '15:00', 'Planning')
const RETRO = booking('retro', '16:00', '17:00', 'Retro')

beforeEach(() => {
  setFakeNow(new Date(2026, 2, 10, 10, 20))
  testStore.reset([STANDUP, DESIGN_REVIEW, PLANNING, RETRO])
})

afterEach(() => {
  vi.useRealTimers()
})

const agenda = () => screen.getByRole('region', { name: /\d{4}$/ })
const rowOf = (text: string) => within(agenda()).getByText(text).closest('li')

async function agendaRows(): Promise<string[]> {
  const list = await within(agenda()).findByRole('list')
  return within(list)
    .getAllByRole('listitem')
    .map((item) => item.textContent ?? '')
}

function errorOnce(status: number, code: string, message: string, wait?: Promise<void>) {
  server.use(
    http.delete(
      '*/api/bookings/:id',
      async () => {
        await wait
        return HttpResponse.json({ error: { code, message } }, { status })
      },
      { once: true },
    ),
  )
}

/** Holds a request until `open()`. */
function gate() {
  let open = () => {}
  const opened = new Promise<void>((resolve) => {
    open = resolve
  })
  return { opened, open }
}

async function openDelete(name: string) {
  const rendered = renderWithProviders(<BookingsPage />)
  await rendered.user.click(await screen.findByRole('button', { name: `Delete ${name}` }))
  return { ...rendered, dialog: screen.getByRole('dialog') }
}

describe('deleting a booking', () => {
  it('asks first, then deletes, announces and focuses the next booking', async () => {
    const { user, dialog } = await openDelete('Planning, 14:00–15:00')

    expect(dialog).toHaveAccessibleName('Delete booking?')
    expect(dialog).toHaveAccessibleDescription("Planning, 14:00–15:00 This can't be undone.")
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    expect(await screen.findByText('Booking deleted, 14:00–15:00.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await agendaRows()).toContain('11:00–16:00FreeBook')
    expect(rowOf('Retro')).toHaveFocus()
    expect(testStore.get('planning')).toBeUndefined()
  })

  it('keeps the booking on Cancel and returns focus to its Delete button', async () => {
    const { user, dialog } = await openDelete('Planning, 14:00–15:00')

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete Planning, 14:00–15:00' })).toHaveFocus()
    expect(testStore.get('planning')).toEqual(PLANNING)
  })

  it('ends an ongoing booking early, which frees the rest of its time', async () => {
    const { user, dialog } = await openDelete('Design review, 10:00–11:00')

    expect(dialog).toHaveTextContent(
      'This meeting is in progress. Deleting it ends the booking now and frees the room until 11:00.',
    )
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    expect(await screen.findByText('Booking deleted, 10:00–11:00.')).toBeInTheDocument()
    // Free from the next grid time after now (10:20).
    expect(await agendaRows()).toContain('10:30–14:00FreeBook')
    expect(rowOf('Planning')).toHaveFocus()
  })

  it('offers no delete for an ended booking', async () => {
    renderWithProviders(<BookingsPage />)

    expect(await agendaRows()).toContain('09:00–09:30StandupEnded')
    expect(screen.queryByRole('button', { name: /^Delete Standup/ })).not.toBeInTheDocument()
  })

  it('focuses the day heading after deleting its last booking', async () => {
    testStore.reset([PLANNING])
    const { user, dialog } = await openDelete('Planning, 14:00–15:00')

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    expect(await screen.findByText('No bookings for this day.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: /2026$/ })).toHaveFocus()
  })

  it('treats a booking already deleted elsewhere (404) as deleted', async () => {
    const { user, dialog } = await openDelete('Planning, 14:00–15:00')
    testStore.remove('planning')

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    expect(await screen.findByText('Booking deleted, 14:00–15:00.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(await agendaRows()).toContain('11:00–16:00FreeBook')
  })

  it('shows progress, then a server error, and lets the user retry', async () => {
    const request = gate()
    errorOnce(
      500,
      'INTERNAL',
      'Something went wrong on the server. Please try again.',
      request.opened,
    )
    const { user, dialog } = await openDelete('Planning, 14:00–15:00')
    const confirm = within(dialog).getByRole('button', { name: 'Delete' })

    await user.click(confirm)
    expect(confirm).toHaveAccessibleName('Deleting…')
    expect(confirm).toHaveAttribute('aria-disabled', 'true')
    expect(confirm).toHaveFocus()
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeInTheDocument()
    await user.click(confirm) // ignored while pending

    request.open()
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Something went wrong on the server. Please try again.',
    )
    expect(testStore.get('planning')).toEqual(PLANNING)

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Booking deleted, 14:00–15:00.')).toBeInTheDocument()
  })

  it('says so when the server reports the booking has ended (403)', async () => {
    errorOnce(403, 'FORBIDDEN', "This booking has already ended and can't be deleted.")
    const { user, dialog } = await openDelete('Planning, 14:00–15:00')

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      "This booking has already ended, so it can't be deleted.",
    )
    expect(dialog).toHaveAccessibleName("Booking can't be deleted")
    expect(within(dialog).queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Close' })).toHaveFocus()
  })

  it('follows the clock: a booking that ends while the dialog is open can no longer be deleted', async () => {
    const { user, dialog } = await openDelete('Design review, 10:00–11:00')

    await act(() => vi.advanceTimersByTimeAsync(40 * 60_000)) // 11:00

    expect(dialog).toHaveAccessibleName("Booking can't be deleted")
    expect(within(dialog).getByRole('button', { name: 'Close' })).toHaveFocus()

    await user.click(within(dialog).getByRole('button', { name: 'Close' }))
    // Its Delete button is gone, so focus goes to the row.
    expect(rowOf('Design review')).toHaveFocus()
  })

  it('returns the panel to idle when the booking open in it is deleted', async () => {
    const { user } = renderWithProviders(<BookingsPage />)
    await user.click(await screen.findByRole('button', { name: 'Edit Planning, 14:00–15:00' }))
    expect(screen.getByRole('complementary', { name: 'Edit booking' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Delete Planning, 14:00–15:00' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))

    expect(await screen.findByText('Booking deleted, 14:00–15:00.')).toBeInTheDocument()
    expect(screen.getByRole('complementary', { name: 'Book the room' })).toBeInTheDocument()
  })

  it('announces the time the dialog showed, if another client moved the booking', async () => {
    const { user, dialog, queryClient } = await openDelete('Planning, 14:00–15:00')
    testStore.save({ ...PLANNING, start: '12:00', end: '13:00' })
    await act(() => queryClient.invalidateQueries())
    await waitFor(() => expect(dialog).toHaveTextContent('12:00–13:00'))

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    expect(await screen.findByText('Booking deleted, 12:00–13:00.')).toBeInTheDocument()
  })

  describe('when the dialog was closed before the delete succeeds', () => {
    async function closeWhileDeleting() {
      const request = gate()
      server.use(http.delete('*/api/bookings/:id', () => request.opened, { once: true }))
      const rendered = await openDelete('Planning, 14:00–15:00')
      const { user, dialog } = rendered
      await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
      await user.click(within(dialog).getByRole('button', { name: 'Close' }))
      expect(screen.getByRole('button', { name: 'Delete Planning, 14:00–15:00' })).toHaveFocus()
      const finish = async () => {
        request.open()
        expect(await screen.findByText('Booking deleted, 14:00–15:00.')).toBeInTheDocument()
        await waitFor(() => expect(within(agenda()).queryByText('Planning')).toBeNull())
      }
      return { ...rendered, finish }
    }

    it('moves focus on from the row that disappears', async () => {
      const { finish } = await closeWhileDeleting()

      await finish()

      expect(rowOf('Retro')).toHaveFocus()
    })

    it('moves focus on from the form that closes with the booking', async () => {
      const { user, finish } = await closeWhileDeleting()
      await user.click(screen.getByRole('button', { name: 'Edit Planning, 14:00–15:00' }))
      expect(screen.getByLabelText('Start')).toHaveFocus()

      await finish()

      expect(screen.getByRole('complementary', { name: 'Book the room' })).toBeInTheDocument()
      expect(rowOf('Retro')).toHaveFocus()
    })

    it('moves focus on from the panel that locked because the booking started', async () => {
      setFakeNow(new Date(2026, 2, 10, 13, 59, 30))
      const { user, finish } = await closeWhileDeleting()
      await user.click(screen.getByRole('button', { name: 'Edit Planning, 14:00–15:00' }))
      await act(() => vi.advanceTimersByTimeAsync(30_000)) // 14:00
      const locked = screen.getByRole('complementary', { name: "Booking can't be edited" })
      expect(within(locked).getByRole('button', { name: 'Close' })).toHaveFocus()

      await finish()

      expect(rowOf('Retro')).toHaveFocus()
    })

    it('leaves focus alone when it is somewhere else', async () => {
      const { user, finish } = await closeWhileDeleting()
      await user.click(screen.getByLabelText('Date'))

      await finish()

      expect(screen.getByLabelText('Date')).toHaveFocus()
    })
  })

  it('shows a server error without waiting for the list to refresh', async () => {
    const { user, dialog } = await openDelete('Planning, 14:00–15:00')
    const refresh = gate()
    server.use(http.get('*/api/bookings', () => refresh.opened))
    errorOnce(500, 'INTERNAL', 'Server error.')

    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Server error.')
    refresh.open()
  })

  it.each([
    [500, 'INTERNAL', 'Server error.', 'Server error.'],
    [403, 'FORBIDDEN', 'Ended.', "This booking has already ended, so it can't be deleted."],
  ])(
    'reports a delete that fails (%i) after the dialog was closed',
    async (status, code, message, reason) => {
      const request = gate()
      errorOnce(status, code, message, request.opened)
      const { user, dialog } = await openDelete('Planning, 14:00–15:00')
      await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
      await user.click(within(dialog).getByRole('button', { name: 'Close' }))

      request.open()

      expect(await screen.findByRole('alert')).toHaveTextContent(
        `Couldn't delete Planning, Tue 10 Mar, 14:00–15:00. ${reason}`,
      )
      // A retry that works clears the message.
      await user.click(screen.getByRole('button', { name: 'Delete Planning, 14:00–15:00' }))
      await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
      expect(await screen.findByText('Booking deleted, 14:00–15:00.')).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    },
  )
})

it('shows a save that fails while the delete dialog covers the page', async () => {
  const save = gate()
  server.use(
    http.patch('*/api/bookings/:id', async () => {
      await save.opened
      return HttpResponse.json(
        { error: { code: 'INTERNAL', message: 'Server error.' } },
        { status: 500 },
      )
    }),
  )
  const { user } = renderWithProviders(<BookingsPage />)
  await user.click(await screen.findByRole('button', { name: 'Edit Planning, 14:00–15:00' }))
  await user.click(screen.getByRole('button', { name: 'Save changes' }))
  await user.click(screen.getByRole('button', { name: 'Close' }))
  await user.click(screen.getByRole('button', { name: 'Delete Retro, 16:00–17:00' }))
  const dialog = screen.getByRole('dialog', { name: 'Delete booking?' })

  save.open()

  const message = "Couldn't save Planning, Tue 10 Mar, 14:00–15:00. Server error."
  expect(await within(dialog).findByRole('alert')).toHaveTextContent(message)

  // The page keeps it until dismissed, so the next dialog doesn't repeat it.
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  expect(screen.getByRole('alert')).toHaveTextContent(message)
  await user.click(screen.getByRole('button', { name: 'Delete Retro, 16:00–17:00' }))
  expect(within(screen.getByRole('dialog')).queryByRole('alert')).not.toBeInTheDocument()
})

describe('deleting a booking while its edit is still saving', () => {
  /** Saves an edit of Planning whose answer waits for `answer.open()`, then deletes Planning. */
  async function deleteWhileSaving(respond?: () => Response) {
    const answer = gate()
    server.use(
      http.patch(
        '*/api/bookings/:id',
        async () => {
          await answer.opened
          return respond?.() // without it, the mock server answers: 404 by then
        },
        { once: true },
      ),
    )
    const rendered = renderWithProviders(<BookingsPage />)
    const { user, queryClient } = rendered
    await user.click(await screen.findByRole('button', { name: 'Edit Planning, 14:00–15:00' }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await user.click(screen.getByRole('button', { name: 'Delete Planning, 14:00–15:00' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText('Booking deleted, 14:00–15:00.')).toBeInTheDocument()
    await waitFor(() => expect(queryClient.isFetching()).toBe(0))

    const finishSave = async () => {
      answer.open()
      await waitFor(() => expect(queryClient.isMutating()).toBe(0))
      await waitFor(() => expect(queryClient.isFetching()).toBe(0))
    }
    return { ...rendered, finishSave }
  }

  it('ignores a late 404: the panel stays idle and focus stays put', async () => {
    const { finishSave } = await deleteWhileSaving()

    await finishSave()

    expect(screen.getByRole('complementary', { name: 'Book the room' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(rowOf('Retro')).toHaveFocus()
  })

  it('does not bring the booking back on a late 200, even if the refresh fails', async () => {
    const { finishSave } = await deleteWhileSaving(() => HttpResponse.json(PLANNING))
    server.use(
      http.get('*/api/bookings', () =>
        HttpResponse.json(
          { error: { code: 'INTERNAL', message: 'Server error.' } },
          { status: 500 },
        ),
      ),
    )

    await finishSave()

    expect(await within(agenda()).findByRole('alert')).toHaveTextContent(/may be out of date/)
    expect(within(agenda()).queryByText('Planning')).not.toBeInTheDocument()
    expect(screen.queryByText(/^Booking updated/)).not.toBeInTheDocument()
    expect(rowOf('Retro')).toHaveFocus()
  })
})
