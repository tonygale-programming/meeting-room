import { act, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { Booking } from '../../../domain/types'
import { server, testDemoState, testStore } from '../../../mocks/node'
import { renderWithProviders, setFakeNow } from '../../../test/render'
import { setViewportWidth } from '../../../test/viewport'
import { BookingsPage } from './BookingsPage'

// Tuesday 10 March 2026, 10:20. Free today: 11:00–14:00 and 15:00–18:00.
const TODAY = '2026-03-10'
const DESIGN_REVIEW: Booking = {
  id: 'design',
  date: TODAY,
  start: '10:00',
  end: '11:00',
  title: 'Design review',
}
const PLANNING: Booking = {
  id: 'planning',
  date: TODAY,
  start: '14:00',
  end: '15:00',
  title: 'Planning',
}

beforeEach(() => {
  setFakeNow(new Date(2026, 2, 10, 10, 20))
  testStore.reset([DESIGN_REVIEW, PLANNING])
})

afterEach(() => {
  vi.useRealTimers()
})

const agenda = () => screen.getByRole('region', { name: /\d{4}$/ })
const panel = (name: string) => screen.getByRole('complementary', { name })
const rowOf = (text: string) => within(agenda()).getByText(text).closest('li')

async function agendaRows(): Promise<string[]> {
  const list = await within(agenda()).findByRole('list')
  return within(list)
    .getAllByRole('listitem')
    .map((item) => item.textContent ?? '')
}

/** Holds a request until `open()`; a handler that awaits it then falls through to the mock server. */
function gate() {
  let open = () => {}
  const opened = new Promise<void>((resolve) => {
    open = resolve
  })
  return { opened, open }
}

async function openBooking(range: string) {
  const rendered = renderWithProviders(<BookingsPage />)
  await rendered.user.click(await screen.findByRole('button', { name: `Book ${range}` }))
  return { ...rendered, form: panel('New booking') }
}

describe('creating a booking', () => {
  it('pre-fills a free slot, saves, announces and focuses the new booking', async () => {
    const { user, form } = await openBooking('11:00–14:00')

    expect(within(form).getByLabelText('Start')).toHaveFocus()
    expect(within(form).getByLabelText('Start')).toHaveValue('11:00')
    expect(within(form).getByLabelText('End')).toHaveValue('12:00')
    expect(await agendaRows()).toContain('11:00–14:00FreeSelectedBook')

    await user.type(within(form).getByLabelText(/Title/), 'Retro')
    await user.click(within(form).getByRole('button', { name: 'Create booking' }))

    expect(await screen.findByText('Booking created, 11:00–12:00.')).toBeInTheDocument()
    expect(panel('Book the room')).toBeInTheDocument()
    expect(await agendaRows()).toContain('11:00–12:00RetroEditDelete')
    expect(rowOf('Retro')).toHaveFocus()
  })

  it('keeps the duration when the start changes, if that end is free', async () => {
    const { user, form } = await openBooking('11:00–14:00')
    const start = within(form).getByLabelText('Start')
    const end = within(form).getByLabelText('End')

    await user.selectOptions(start, '12:00')
    expect(end).toHaveValue('13:00')

    // 13:30–14:30 would overlap Planning (14:00): the end moves to the first free one.
    await user.selectOptions(start, '13:30')
    expect(end).toHaveValue('14:00')
  })

  it('disables past and taken times in the pickers', async () => {
    const { form } = await openBooking('11:00–14:00')
    const option = (label: string, name: string) =>
      within(within(form).getByLabelText(label)).getByRole('option', { name })

    expect(option('Start', '09:00')).toBeDisabled() // past
    expect(option('Start', '10:30')).toBeDisabled() // Design review
    expect(option('Start', '13:30')).toBeEnabled()
    expect(option('Start', '13:45')).toBeDisabled() // 15 minutes before Planning: too short
    expect(option('Start', '14:00')).toBeDisabled() // Planning
    expect(option('Start', '15:00')).toBeEnabled() // touches Planning
    expect(option('End', '11:30')).toBeEnabled()
    expect(option('End', '13:00')).toBeEnabled() // exactly 2 h
  })

  it('flags a start that passes while the form is open, and does not submit it', async () => {
    setFakeNow(new Date(2026, 2, 10, 10, 59, 30))
    const { user, form } = await openBooking('11:00–14:00')
    const start = within(form).getByLabelText('Start')
    expect(start).not.toHaveAttribute('aria-invalid')

    await act(() => vi.advanceTimersByTimeAsync(30_000)) // 11:00

    expect(start).toHaveDisplayValue('11:00 (unavailable)')
    expect(start).toHaveAttribute('aria-invalid', 'true')
    expect(start).toHaveAccessibleDescription('This start time has already passed.')

    await user.click(within(form).getByRole('button', { name: 'Create booking' }))
    expect(start).toHaveFocus()
    expect(testStore.list(TODAY)).toHaveLength(2) // nothing was created
  })

  it('sends one request however often the form is submitted while saving', async () => {
    const save = gate()
    let requests = 0
    server.use(
      http.post('*/api/bookings', () => {
        requests += 1
        return save.opened // then the mock server answers
      }),
    )
    const { user, form } = await openBooking('11:00–14:00')
    const submit = within(form).getByRole('button', { name: 'Create booking' })

    await user.click(submit)
    expect(submit).toHaveAccessibleName('Saving…')
    expect(submit).toHaveAttribute('aria-disabled', 'true')
    expect(submit).toHaveFocus()
    await user.click(submit)
    await user.type(within(form).getByLabelText(/Title/), '{Enter}')

    save.open()
    expect(await screen.findByText('Booking created, 11:00–12:00.')).toBeInTheDocument()
    expect(requests).toBe(1)
  })

  it('flags a selection that a refetch shows as taken, and does not submit it', async () => {
    const { user, form, queryClient } = await openBooking('11:00–14:00')

    testStore.save({
      id: 'other',
      date: TODAY,
      start: '11:00',
      end: '11:30',
      title: 'Another team',
    })
    await act(() => queryClient.invalidateQueries())

    // TanStack Query notifies components on a timer, so wait for the re-render.
    const start = await within(form).findByDisplayValue('11:00 (unavailable)')
    expect(start).toHaveAttribute('aria-invalid', 'true')
    expect(start).toHaveAccessibleDescription(
      // The ⚠ icon is aria-hidden.
      'Overlaps with an existing booking 11:00–11:30 (Another team).',
    )

    await user.click(within(form).getByRole('button', { name: 'Create booking' }))
    expect(start).toHaveFocus()
    expect(testStore.list(TODAY)).toHaveLength(3) // nothing was created
  })

  it('on a 409, keeps the input, refreshes the list and marks the conflicting booking', async () => {
    testDemoState.update({ simulateConflict: true })
    const { user, form } = await openBooking('15:00–18:00')
    await user.type(within(form).getByLabelText(/Title/), 'Retro')

    await user.click(within(form).getByRole('button', { name: 'Create booking' }))

    expect(await within(form).findByRole('alert')).toHaveTextContent(
      "Someone just booked 15:00–16:00 ('Another team'). Choose another time.",
    )
    expect(within(form).getByLabelText(/Title/)).toHaveValue('Retro')
    expect(within(form).getByLabelText('Start')).toHaveDisplayValue('15:00 (unavailable)')
    expect(within(form).getByLabelText('Start')).toHaveFocus()
    expect(await agendaRows()).toContain('15:00–16:00Another teamJust bookedEditDelete')

    // Another free slot: only the time changes, the title stays.
    await user.click(screen.getByRole('button', { name: 'Book 16:00–18:00' }))
    expect(within(form).getByLabelText(/Title/)).toHaveValue('Retro')
    expect(within(form).getByLabelText('Start')).toHaveValue('16:00')
    expect(within(form).queryByRole('alert')).not.toBeInTheDocument()
    expect(within(agenda()).queryByText('Just booked')).not.toBeInTheDocument()

    await user.click(within(form).getByRole('button', { name: 'Create booking' }))
    expect(await screen.findByText('Booking created, 16:00–17:00.')).toBeInTheDocument()
  })

  it('removes the conflict alert once the conflicting booking is deleted', async () => {
    testDemoState.update({ simulateConflict: true })
    const { user, form } = await openBooking('15:00–18:00')
    await user.type(within(form).getByLabelText(/Title/), 'Retro')
    await user.click(within(form).getByRole('button', { name: 'Create booking' }))
    await within(form).findByRole('alert')

    await user.click(screen.getByRole('button', { name: 'Delete Another team, 15:00–16:00' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(within(form).queryByRole('alert')).not.toBeInTheDocument())
    expect(within(form).getByLabelText('Start')).toHaveDisplayValue('15:00')
    expect(within(form).getByLabelText(/Title/)).toHaveValue('Retro')

    await user.click(within(form).getByRole('button', { name: 'Create booking' }))
    expect(await screen.findByText('Booking created, 15:00–16:00.')).toBeInTheDocument()
  })

  it('keeps the conflict alert if the list could not be refreshed', async () => {
    testDemoState.update({ simulateConflict: true })
    const { user, form } = await openBooking('15:00–18:00')
    server.use(http.get('*/api/bookings', () => HttpResponse.error()))

    await user.click(within(form).getByRole('button', { name: 'Create booking' }))

    // The old list doesn't have the conflicting booking, which doesn't mean it is gone.
    expect(await within(agenda()).findByRole('alert')).toHaveTextContent(/may be out of date/)
    expect(await within(form).findByRole('alert')).toHaveTextContent('Someone just booked')
  })

  it.each([
    {
      failure: 'a 500',
      respond: () =>
        HttpResponse.json(
          { error: { code: 'INTERNAL', message: 'Server error.' } },
          { status: 500 },
        ),
      message: 'Server error.',
    },
    {
      // E.g. the server's clock is ahead of the browser's.
      failure: 'a 400',
      respond: () =>
        HttpResponse.json(
          { error: { code: 'VALIDATION', message: 'This start time has already passed.' } },
          { status: 400 },
        ),
      message: 'This start time has already passed.',
    },
    {
      failure: 'a lost connection',
      respond: () => HttpResponse.error(),
      message: "Couldn't reach the server.",
    },
  ])('shows $failure in the form, keeps the input and can save again', async (testCase) => {
    server.use(http.post('*/api/bookings', testCase.respond, { once: true }))
    const { user, form } = await openBooking('11:00–14:00')
    await user.selectOptions(within(form).getByLabelText('End'), '12:30')
    await user.type(within(form).getByLabelText(/Title/), 'Retro')

    await user.click(within(form).getByRole('button', { name: 'Create booking' }))

    expect(await within(form).findByRole('alert')).toHaveTextContent(testCase.message)
    expect(within(form).getByLabelText('Start')).toHaveValue('11:00')
    expect(within(form).getByLabelText('End')).toHaveValue('12:30')
    expect(within(form).getByLabelText(/Title/)).toHaveValue('Retro')

    await user.click(within(form).getByRole('button', { name: 'Create booking' }))
    expect(await screen.findByText('Booking created, 11:00–12:30.')).toBeInTheDocument()
  })

  it('shows the new booking even if the refresh after saving fails', async () => {
    const { user, form } = await openBooking('11:00–14:00')
    await user.type(within(form).getByLabelText(/Title/), 'Retro')
    server.use(
      http.get('*/api/bookings', () =>
        HttpResponse.json(
          { error: { code: 'INTERNAL', message: 'Server error.' } },
          { status: 500 },
        ),
      ),
    )

    await user.click(within(form).getByRole('button', { name: 'Create booking' }))

    expect(await screen.findByText('Booking created, 11:00–12:00.')).toBeInTheDocument()
    expect(await within(agenda()).findByRole('alert')).toHaveTextContent(/may be out of date/)
    expect(await agendaRows()).toContain('11:00–12:00RetroEditDelete')
    expect(rowOf('Retro')).toHaveFocus()
  })

  it('lets a closed form finish saving without blocking the next one', async () => {
    const saveA = gate()
    const saveB = gate()
    server.use(
      http.post('*/api/bookings', () => saveA.opened, { once: true }),
      http.post('*/api/bookings', () => saveB.opened, { once: true }),
    )
    const { user, form } = await openBooking('11:00–14:00')
    await user.click(within(form).getByRole('button', { name: 'Create booking' }))
    // Closing doesn't stop the request, so the button doesn't say Cancel.
    await user.click(within(form).getByRole('button', { name: 'Close' }))

    await user.click(screen.getByRole('button', { name: 'Book 15:00–18:00' }))
    const formB = panel('New booking')
    await user.click(within(formB).getByRole('button', { name: 'Create booking' }))
    expect(within(formB).getByRole('button', { name: 'Saving…' })).toBeInTheDocument()

    // Save A finishes first: form B is still saving.
    saveA.open()
    expect(await screen.findByText('Booking created, 11:00–12:00.')).toBeInTheDocument()
    expect(within(formB).getByRole('button', { name: 'Saving…' })).toBeInTheDocument()

    saveB.open()
    expect(await screen.findByText('Booking created, 15:00–16:00.')).toBeInTheDocument()
    expect(await agendaRows()).toEqual(
      expect.arrayContaining(['11:00–12:00UntitledEditDelete', '15:00–16:00UntitledEditDelete']),
    )
  })

  it('shows a server error without waiting for the list to refresh', async () => {
    const { user, form } = await openBooking('11:00–14:00')
    const refresh = gate()
    server.use(
      http.get('*/api/bookings', () => refresh.opened),
      http.post('*/api/bookings', () =>
        HttpResponse.json(
          { error: { code: 'INTERNAL', message: 'Server error.' } },
          { status: 500 },
        ),
      ),
    )

    await user.click(within(form).getByRole('button', { name: 'Create booking' }))

    expect(await within(form).findByRole('alert')).toHaveTextContent('Server error.')
    refresh.open()
  })

  it.each([
    [500, 'INTERNAL', 'Server error.'],
    [409, 'CONFLICT', 'Someone else has just booked this time.'],
  ])('reports a save that fails (%i) after the form was closed', async (status, code, reason) => {
    const save = gate()
    server.use(
      http.post('*/api/bookings', async () => {
        await save.opened
        return HttpResponse.json({ error: { code, message: 'Server error.' } }, { status })
      }),
    )
    const { user, form } = await openBooking('11:00–14:00')
    await user.type(within(form).getByLabelText(/Title/), 'Retro')
    await user.click(within(form).getByRole('button', { name: 'Create booking' }))
    // Changing the date closes the form too, so the message names the day.
    await user.click(screen.getByRole('button', { name: 'Next day' }))

    save.open()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      `Couldn't save Retro, Tue 10 Mar, 11:00–12:00. ${reason}`,
    )
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(within(agenda()).getByRole('heading', { level: 2 })).toHaveFocus()
  })

  it('keeps the form open when Today is chosen on today', async () => {
    const { user, form } = await openBooking('11:00–14:00')
    await user.type(within(form).getByLabelText(/Title/), 'Retro')

    await user.click(screen.getByRole('button', { name: 'Today' }))

    expect(within(panel('New booking')).getByLabelText(/Title/)).toHaveValue('Retro')
  })

  it('cancels back to the button that opened the form', async () => {
    const { user, form } = await openBooking('11:00–14:00')

    await user.click(within(form).getByRole('button', { name: 'Cancel' }))

    expect(panel('Book the room')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Book 11:00–14:00' })).toHaveFocus()
  })

  it('returns focus to the trigger in Safari, which does not focus a clicked button', async () => {
    // Without the default action of mousedown, a click doesn't move focus.
    const keepFocus = (event: Event) => event.preventDefault()
    document.addEventListener('mousedown', keepFocus)
    onTestFinished(() => document.removeEventListener('mousedown', keepFocus))
    const { user, form } = await openBooking('11:00–14:00')

    await user.click(within(form).getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Book 11:00–14:00' })).toHaveFocus()

    const deleteButton = screen.getByRole('button', { name: 'Delete Planning, 14:00–15:00' })
    await user.click(deleteButton)
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    expect(deleteButton).toHaveFocus()
  })

  it('cancels with Escape', async () => {
    const { user } = await openBooking('11:00–14:00')

    await user.keyboard('{Escape}')

    expect(panel('Book the room')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Book 11:00–14:00' })).toHaveFocus()
  })

  it('closes the form when the date changes', async () => {
    const { user } = await openBooking('11:00–14:00')

    await user.click(screen.getByRole('button', { name: 'Next day' }))

    expect(panel('Book the room')).toBeInTheDocument()
  })
})

describe('editing a booking', () => {
  async function openEdit() {
    const rendered = renderWithProviders(<BookingsPage />)
    await rendered.user.click(
      await screen.findByRole('button', { name: 'Edit Planning, 14:00–15:00' }),
    )
    return { ...rendered, form: panel('Edit booking') }
  }

  it('can be offered only for upcoming bookings', async () => {
    renderWithProviders(<BookingsPage />)
    expect(await agendaRows()).toContain('10:00–11:00Design reviewIn progressDelete')
  })

  it('saves a longer time that overlaps only the booking itself', async () => {
    const { user, form } = await openEdit()
    expect(within(form).getByLabelText(/Title/)).toHaveValue('Planning')
    expect(await agendaRows()).toContain('14:00–15:00PlanningEditingEditDelete')

    await user.selectOptions(within(form).getByLabelText('End'), '15:30')
    await user.click(within(form).getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText('Booking updated, 14:00–15:30.')).toBeInTheDocument()
    expect(await agendaRows()).toContain('14:00–15:30PlanningEditDelete')
  })

  it('on a 409, keeps the changes, refreshes the list and can save another time', async () => {
    const { user, form } = await openEdit()
    await user.selectOptions(within(form).getByLabelText('End'), '16:00')
    const title = within(form).getByLabelText(/Title/)
    await user.clear(title)
    await user.type(title, 'Roadmap')
    // Another client books 15:30 after this list was loaded.
    testStore.save({
      id: 'other',
      date: TODAY,
      start: '15:30',
      end: '16:30',
      title: 'Another team',
    })

    await user.click(within(form).getByRole('button', { name: 'Save changes' }))

    expect(await within(form).findByRole('alert')).toHaveTextContent(
      "Someone just booked 15:30–16:30 ('Another team'). Choose another time.",
    )
    expect(title).toHaveValue('Roadmap')
    expect(within(form).getByLabelText('Start')).toHaveValue('14:00')
    expect(within(form).getByLabelText('Start')).toHaveFocus()
    expect(within(form).getByLabelText('End')).toHaveDisplayValue('16:00 (unavailable)')
    expect(await agendaRows()).toEqual(
      expect.arrayContaining([
        '14:00–15:00PlanningEditingEditDelete',
        '15:30–16:30Another teamJust bookedEditDelete',
      ]),
    )
    expect(testStore.get(PLANNING.id)).toEqual(PLANNING)

    await user.selectOptions(within(form).getByLabelText('End'), '15:30')
    await user.click(within(form).getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Booking updated, 14:00–15:30.')).toBeInTheDocument()
    expect(testStore.get(PLANNING.id)).toEqual({ ...PLANNING, end: '15:30', title: 'Roadmap' })
  })

  it('announces a second save with the same message', async () => {
    const { user, form } = await openEdit()
    await user.click(within(form).getByRole('button', { name: 'Save changes' }))
    const first = await screen.findByText('Booking updated, 14:00–15:00.')

    await user.click(screen.getByRole('button', { name: 'Edit Planning, 14:00–15:00' }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    // Screen readers announce added content, so the same text must be a new element.
    await waitFor(() => expect(first).not.toBeInTheDocument())
    expect(screen.getByText('Booking updated, 14:00–15:00.')).toBeInTheDocument()
  })

  it('keeps a time that another tab changed when only the title was edited', async () => {
    const { user, form } = await openEdit()
    const title = within(form).getByLabelText(/Title/)
    await user.clear(title)
    await user.type(title, 'Roadmap')
    testStore.save({ ...PLANNING, start: '16:00', end: '17:00' })

    await user.click(within(form).getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText('Booking updated, 16:00–17:00.')).toBeInTheDocument()
    expect(testStore.get(PLANNING.id)).toEqual({
      ...PLANNING,
      start: '16:00',
      end: '17:00',
      title: 'Roadmap',
    })
  })

  it('saves only the title although the old time was taken after a move', async () => {
    const { user, form, queryClient } = await openEdit()
    testStore.save({ ...PLANNING, start: '16:00', end: '17:00' })
    testStore.save({ ...PLANNING, id: 'other', title: 'Another team' })
    await act(() => queryClient.invalidateQueries())
    const start = await within(form).findByDisplayValue('14:00 (unavailable)')
    expect(start).not.toHaveAttribute('aria-invalid')

    await user.type(within(form).getByLabelText(/Title/), ' 2')
    await user.click(within(form).getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText('Booking updated, 16:00–17:00.')).toBeInTheDocument()
    expect(testStore.get(PLANNING.id)?.title).toBe('Planning 2')
  })

  it('still checks a time the user changed', async () => {
    const { user, form, queryClient } = await openEdit()
    const end = within(form).getByLabelText('End')
    await user.selectOptions(end, '15:30')
    testStore.save({ ...PLANNING, id: 'other', start: '15:00', end: '16:00' })
    await act(() => queryClient.invalidateQueries())
    await within(form).findByDisplayValue('15:30 (unavailable)')

    await user.click(within(form).getByRole('button', { name: 'Save changes' }))

    expect(end).toHaveAttribute('aria-invalid', 'true')
    expect(testStore.get(PLANNING.id)).toEqual(PLANNING)
  })

  it('saves only the title although the old start has passed after a move', async () => {
    setFakeNow(new Date(2026, 2, 10, 13, 59, 30))
    const { user, form, queryClient } = await openEdit()
    await user.type(within(form).getByLabelText(/Title/), ' 2')
    testStore.save({ ...PLANNING, start: '16:00', end: '17:00' })
    await act(() => queryClient.invalidateQueries())
    expect(await agendaRows()).toContain('16:00–17:00PlanningEditingEditDelete')
    await act(() => vi.advanceTimersByTimeAsync(30_000)) // 14:00

    await user.click(within(form).getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText('Booking updated, 16:00–17:00.')).toBeInTheDocument()
    expect(testStore.get(PLANNING.id)?.title).toBe('Planning 2')
  })

  it('keeps a title that another tab changed when only the time was edited', async () => {
    const { user, form } = await openEdit()
    await user.selectOptions(within(form).getByLabelText('End'), '15:30')
    testStore.save({ ...PLANNING, title: 'Roadmap' })

    await user.click(within(form).getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText('Booking updated, 14:00–15:30.')).toBeInTheDocument()
    expect(testStore.get(PLANNING.id)).toEqual({ ...PLANNING, end: '15:30', title: 'Roadmap' })
  })

  it('says when the booking no longer exists (404)', async () => {
    const { user, form } = await openEdit()
    testStore.remove(PLANNING.id)

    await user.click(within(form).getByRole('button', { name: 'Save changes' }))

    const gone = await screen.findByRole('complementary', { name: 'Booking deleted' })
    expect(within(gone).getByRole('alert')).toHaveTextContent('This booking no longer exists.')
    await user.click(within(gone).getByRole('button', { name: 'Close' }))
    // The Edit button is gone with the booking: focus falls back to the day heading.
    expect(within(agenda()).getByRole('heading', { level: 2 })).toHaveFocus()
  })

  it('says when the server no longer allows editing (403)', async () => {
    server.use(
      http.patch(
        '*/api/bookings/:id',
        () =>
          HttpResponse.json(
            {
              error: {
                code: 'FORBIDDEN',
                message: "This booking has already started and can't be edited.",
              },
            },
            { status: 403 },
          ),
        { once: true },
      ),
    )
    const { user, form } = await openEdit()

    await user.click(within(form).getByRole('button', { name: 'Save changes' }))

    const locked = await screen.findByRole('complementary', { name: "Booking can't be edited" })
    expect(within(locked).getByRole('alert')).toHaveTextContent(
      'This booking has already started, so it can no longer be edited.',
    )
  })

  it('locks the form when the booking starts while it is open', async () => {
    setFakeNow(new Date(2026, 2, 10, 13, 59, 30))
    await openEdit()

    await act(() => vi.advanceTimersByTimeAsync(30_000)) // 14:00

    expect(panel("Booking can't be edited")).toBeInTheDocument()
  })

  it('follows a booking that another client moved before its old start', async () => {
    setFakeNow(new Date(2026, 2, 10, 13, 59, 30))
    const { queryClient } = await openEdit()
    testStore.save({ ...PLANNING, start: '16:00', end: '17:00' })
    await act(() => queryClient.invalidateQueries())
    expect(await agendaRows()).toContain('16:00–17:00PlanningEditingEditDelete')

    await act(() => vi.advanceTimersByTimeAsync(30_000)) // 14:00, Planning's old start

    expect(panel('Edit booking')).toBeInTheDocument()
  })

  it('locks the fields while saving, so no change is lost', async () => {
    const save = gate()
    server.use(http.patch('*/api/bookings/:id', () => save.opened, { once: true }))
    const { user, form } = await openEdit()
    const title = within(form).getByLabelText(/Title/)

    await user.click(within(form).getByRole('button', { name: 'Save changes' }))

    expect(within(form).getByLabelText('Start')).toBeDisabled()
    expect(within(form).getByLabelText('End')).toBeDisabled()
    await user.type(title, ' (moved)')
    expect(title).toHaveValue('Planning')

    save.open()
    expect(await screen.findByText('Booking updated, 14:00–15:00.')).toBeInTheDocument()
  })
})

describe('mobile layout', () => {
  it('opens the form in a dialog, with no panel while idle', async () => {
    setViewportWidth(375)
    const { user } = renderWithProviders(<BookingsPage />)
    await agendaRows()
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    const newBooking = screen.getByRole('button', { name: 'New booking' })
    await user.click(newBooking)
    const dialog = screen.getByRole('dialog', { name: 'New booking' })
    expect(within(dialog).getByLabelText('Start')).toHaveValue('11:00')
    // The dialog covers the agenda, so it names the day itself.
    expect(within(dialog).getByText('Tuesday, 10 March 2026')).toBeInTheDocument()
    expect(dialog).toHaveAccessibleDescription('Tuesday, 10 March 2026')

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(newBooking).toHaveFocus()
  })

  it('shows a failure from a closed form inside the form that covers the page', async () => {
    setViewportWidth(375)
    const save = gate()
    server.use(
      http.post('*/api/bookings', async () => {
        await save.opened
        return HttpResponse.json(
          { error: { code: 'INTERNAL', message: 'Server error.' } },
          { status: 500 },
        )
      }),
    )
    const { user } = renderWithProviders(<BookingsPage />)
    await user.click(await screen.findByRole('button', { name: 'Book 11:00–14:00' }))
    await user.click(screen.getByRole('button', { name: 'Create booking' }))
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Book 15:00–18:00' }))
    const dialog = screen.getByRole('dialog', { name: 'New booking' })

    save.open()

    const message = "Couldn't save Untitled, Tue 10 Mar, 11:00–12:00. Server error."
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(message)

    // Back on the page, it stays until dismissed.
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    await user.click(screen.getByRole('button', { name: 'Dismiss' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('announces a save that finishes while another form covers the page', async () => {
    setViewportWidth(375)
    const save = gate()
    server.use(http.post('*/api/bookings', () => save.opened, { once: true }))
    const { user } = renderWithProviders(<BookingsPage />)
    await user.click(await screen.findByRole('button', { name: 'Book 11:00–14:00' }))
    await user.click(screen.getByRole('button', { name: 'Create booking' }))
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Book 15:00–18:00' }))
    const status = within(screen.getByRole('dialog')).getByRole('status')
    expect(status).toBeEmptyDOMElement()

    save.open()

    await waitFor(() => expect(status).toHaveTextContent('Booking created, 11:00–12:00.'))
    // Announced once: the next dialog doesn't repeat it.
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Book 15:00–18:00' }))
    expect(within(screen.getByRole('dialog')).getByRole('status')).toBeEmptyDOMElement()
  })

  it('keeps the draft when the viewport crosses the breakpoint', async () => {
    const { user, form } = await openBooking('11:00–14:00')
    await user.type(within(form).getByLabelText(/Title/), 'Retro')
    await user.selectOptions(within(form).getByLabelText('End'), '12:30')

    act(() => setViewportWidth(375))
    const dialog = screen.getByRole('dialog', { name: 'New booking' })
    expect(within(dialog).getByLabelText(/Title/)).toHaveValue('Retro')
    expect(within(dialog).getByLabelText('End')).toHaveValue('12:30')
    expect(within(dialog).getByLabelText('Start')).toHaveFocus()

    act(() => setViewportWidth(1280))
    expect(within(panel('New booking')).getByLabelText(/Title/)).toHaveValue('Retro')
  })
})
