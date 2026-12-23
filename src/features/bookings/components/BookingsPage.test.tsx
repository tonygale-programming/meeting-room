import { onlineManager } from '@tanstack/react-query'
import { act, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { Booking } from '../../../domain/types'
import { server, testStore } from '../../../mocks/node'
import { renderWithProviders, setFakeNow } from '../../../test/render'
import { BookingsPage } from './BookingsPage'

// Tuesday 10 March 2026, 10:20 local time.
const NOW = new Date(2026, 2, 10, 10, 20)
const TODAY = '2026-03-10'

const booking = (date: string, start: string, end: string, title?: string): Booking => ({
  id: `${date}-${start}`,
  date,
  start,
  end,
  ...(title === undefined ? {} : { title }),
})

const serverError = () =>
  HttpResponse.json(
    { error: { code: 'INTERNAL', message: 'The server is down.' } },
    { status: 500 },
  )

beforeEach(() => {
  setFakeNow(NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

/** The agenda section, named by its date heading. */
const agenda = () => screen.getByRole('region', { name: /\d{4}$/ })

/** Each agenda row's text, e.g. "10:00–11:00Design reviewIn progress" or "11:00–14:00FreeBook". */
async function agendaRows(): Promise<string[]> {
  const list = await within(agenda()).findByRole('list')
  return within(list)
    .getAllByRole('listitem')
    .map((item) => item.textContent ?? '')
}

const dayHeading = () => within(agenda()).getByRole('heading', { level: 2 })
const findInAgenda = (text: string) => within(agenda()).findByText(text)

describe('agenda', () => {
  it('shows a loading state, then bookings and free slots in time order', async () => {
    testStore.reset([
      booking(TODAY, '14:00', '15:00', '  '), // a blank title from outside data
      booking(TODAY, '09:00', '09:30', 'Standup'),
      booking(TODAY, '10:00', '11:00', 'Design review'),
    ])
    renderWithProviders(<BookingsPage />)

    expect(screen.getByText('Loading bookings…')).toBeInTheDocument()
    expect(dayHeading()).toHaveTextContent('Tuesday, 10 March 2026')

    expect(await agendaRows()).toEqual([
      '09:00–09:30StandupEnded',
      '10:00–11:00Design reviewIn progressDelete',
      '11:00–14:00FreeBook',
      '14:00–15:00UntitledEditDelete',
      '15:00–18:00FreeBook',
    ])
    expect(screen.queryByText('Loading bookings…')).not.toBeInTheDocument()
  })

  it('updates statuses as time passes, without a refetch', async () => {
    testStore.reset([booking(TODAY, '10:00', '11:00', 'Design review')])
    renderWithProviders(<BookingsPage />)
    expect(await agendaRows()).toContain('10:00–11:00Design reviewIn progressDelete')

    await act(() => vi.advanceTimersByTimeAsync(40 * 60_000)) // 11:00

    expect(await agendaRows()).toContain('10:00–11:00Design reviewEnded')
  })

  it('treats a time as past as soon as its minute begins, like the server', async () => {
    setFakeNow(new Date(2026, 2, 10, 9, 29, 30))
    testStore.reset([booking(TODAY, '09:00', '09:30', 'Standup')])
    renderWithProviders(<BookingsPage />)
    expect(await agendaRows()).toEqual([
      '09:00–09:30StandupIn progressDelete',
      '09:30–18:00FreeBook',
    ])

    // useNow ticks at exactly 09:30:00; at 09:30:30 the server rejects a 09:30 start too.
    await act(() => vi.advanceTimersByTimeAsync(60_000))

    expect(await agendaRows()).toEqual(['09:00–09:30StandupEnded', '09:45–18:00FreeBook'])
  })

  it('keeps focus on "Book" when the start of its slot passes', async () => {
    renderWithProviders(<BookingsPage />)
    const book = await screen.findByRole('button', { name: 'Book 10:30–18:00' })
    book.focus()

    await act(() => vi.advanceTimersByTimeAsync(10 * 60_000)) // 10:30

    expect(screen.getByRole('button', { name: 'Book 10:45–18:00' })).toHaveFocus()
  })

  it('shows the empty state with the time still free today', async () => {
    renderWithProviders(<BookingsPage />)

    expect(await findInAgenda('No bookings for this day.')).toBeInTheDocument()
    // Not 09:00: that time has passed.
    expect(await agendaRows()).toEqual(['10:30–18:00FreeBook'])
  })

  it('says when no free time is left today, with or without bookings', async () => {
    setFakeNow(new Date(2026, 2, 10, 17, 45))
    renderWithProviders(<BookingsPage />)

    expect(await findInAgenda('No free time left today.')).toBeInTheDocument()
    expect(within(agenda()).queryByText('No bookings for this day.')).not.toBeInTheDocument()
    expect(within(agenda()).queryByRole('list')).not.toBeInTheDocument()
  })

  it('says when no free time is left, although the day has bookings', async () => {
    setFakeNow(new Date(2026, 2, 10, 16, 50))
    testStore.reset([
      booking(TODAY, '15:00', '17:00', 'Workshop'),
      booking(TODAY, '17:00', '17:40', 'Wrap-up'), // leaves 20 minutes: too short to book
      booking('2026-03-11', '09:00', '11:00'),
      booking('2026-03-11', '11:00', '13:00'),
      booking('2026-03-11', '13:00', '15:00'),
      booking('2026-03-11', '15:00', '17:00'),
      booking('2026-03-11', '17:00', '17:45'),
    ])
    const { user } = renderWithProviders(<BookingsPage />)

    expect(await findInAgenda('No free time left today.')).toBeInTheDocument()
    expect(await agendaRows()).toEqual([
      '15:00–17:00WorkshopIn progressDelete',
      '17:00–17:40Wrap-upEditDelete',
    ])

    await user.click(screen.getByRole('button', { name: 'Next day' }))
    expect(await findInAgenda('No free time left on this day.')).toBeInTheDocument()
  })
})

describe('errors and recovery', () => {
  it('shows an error with a retry that recovers', async () => {
    testStore.reset([booking(TODAY, '14:00', '15:00', 'Planning')])
    server.use(http.get('*/api/bookings', serverError, { once: true }))
    const { user } = renderWithProviders(<BookingsPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't load the bookings. The server is down.",
    )
    // Nothing to pick or press yet, so the panel must not suggest it.
    expect(screen.getByText("You can book once this day's bookings have loaded.")).toBeVisible()
    expect(screen.queryByText(/Pick a free slot/)).not.toBeInTheDocument()

    screen.getByRole('button', { name: 'Retry' }).focus()
    await user.keyboard('{Enter}')

    expect(await agendaRows()).toContain('14:00–15:00PlanningEditDelete')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText(/Pick a free slot/)).toBeVisible()
    // The Retry button is gone, so focus must not fall back to the top of the page.
    expect(dayHeading()).toHaveFocus()
  })

  it.each([403, 404])(
    'does not blame a booking when the list itself answers %i',
    async (status) => {
      // E.g. a static host without the mock API's service worker.
      server.use(
        http.get('*/api/bookings', () => new HttpResponse('<html>Oops</html>', { status })),
      )
      renderWithProviders(<BookingsPage />)

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent("Couldn't load the bookings.")
      expect(alert).not.toHaveTextContent('This booking')
    },
  )

  it('keeps the list when a background refresh fails, and retries', async () => {
    testStore.reset([booking(TODAY, '14:00', '15:00', 'Planning')])
    const { user, queryClient } = renderWithProviders(<BookingsPage />)
    expect(await agendaRows()).toContain('14:00–15:00PlanningEditDelete')

    server.use(http.get('*/api/bookings', serverError, { once: true }))
    testStore.reset([
      booking(TODAY, '14:00', '15:00', 'Planning'),
      booking(TODAY, '16:00', '17:00', 'Retro'),
    ])
    await act(() => queryClient.invalidateQueries())

    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't refresh the bookings, so they may be out of date. The server is down.",
    )
    expect(await agendaRows()).toContain('14:00–15:00PlanningEditDelete')

    await user.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByText('Retro')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(dayHeading()).toHaveFocus()
  })

  it('shows an error instead of loading forever while offline, and recovers on reconnect', async () => {
    onTestFinished(() => onlineManager.setOnline(true))
    onlineManager.setOnline(false)
    testStore.reset([booking(TODAY, '14:00', '15:00', 'Planning')])
    server.use(http.get('*/api/bookings', () => HttpResponse.error(), { once: true }))
    renderWithProviders(<BookingsPage />)

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't reach the server.")

    // No click on Retry: the browser's `online` event refetches failed queries.
    act(() => {
      window.dispatchEvent(new Event('online'))
    })

    expect(await agendaRows()).toContain('14:00–15:00PlanningEditDelete')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('day navigation', () => {
  it('navigates between days, with past days read-only', async () => {
    testStore.reset([
      booking('2026-03-09', '10:00', '11:00', 'Yesterday meeting'),
      booking('2026-03-11', '13:10', '14:00', 'Client call'),
    ])
    const { user } = renderWithProviders(<BookingsPage />)
    await findInAgenda('No bookings for this day.')

    await user.click(screen.getByRole('button', { name: 'Next day' }))
    expect(dayHeading()).toHaveTextContent('Wednesday, 11 March 2026')
    expect(await agendaRows()).toEqual([
      '09:00–13:10FreeBook',
      '13:10–14:00Client callEditDelete',
      '14:00–18:00FreeBook',
    ])

    await user.click(screen.getByRole('button', { name: 'Previous day' }))
    await user.click(screen.getByRole('button', { name: 'Previous day' }))
    expect(dayHeading()).toHaveTextContent('Monday, 9 March 2026')
    expect(screen.getByText('This day is in the past. Its bookings are read-only.')).toBeVisible()
    expect(await agendaRows()).toEqual(['10:00–11:00Yesterday meetingEnded'])
    expect(screen.queryByRole('button', { name: 'New booking' })).not.toBeInTheDocument()
    expect(screen.getByText('Past date: read-only.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Today' }))
    expect(dayHeading()).toHaveTextContent('Tuesday, 10 March 2026')
    expect(screen.getByRole('button', { name: 'New booking' })).toBeInTheDocument()
  })

  it('picks a day typed into a cleared date input', async () => {
    testStore.reset([booking('2026-04-02', '09:00', '10:00', 'Offsite prep')])
    const { user } = renderWithProviders(<BookingsPage />)
    const dateInput = screen.getByLabelText('Date')
    expect(dateInput).toHaveValue(TODAY)

    // The browser reports '' while the value is incomplete; that must not reset the input.
    await user.clear(dateInput)
    await user.type(dateInput, '2026-04-02')

    expect(dayHeading()).toHaveTextContent('Thursday, 2 April 2026')
    expect(await agendaRows()).toContain('09:00–10:00Offsite prepEditDelete')
  })

  it('ignores partial years while typing and restores the date on blur', async () => {
    const { user } = renderWithProviders(<BookingsPage />)
    const dateInput = screen.getByLabelText('Date')

    // Chrome reports 0202-01-15 after the third digit of the year.
    await user.clear(dateInput)
    await user.type(dateInput, '0202-01-15')
    expect(dayHeading()).toHaveTextContent('Tuesday, 10 March 2026')

    await user.tab()
    expect(dateInput).toHaveValue(TODAY)
  })

  it('stops at the last date the calendar can show', async () => {
    const { user } = renderWithProviders(<BookingsPage />)
    const dateInput = screen.getByLabelText('Date')

    await user.clear(dateInput)
    await user.type(dateInput, '9999-12-31')

    expect(dayHeading()).toHaveTextContent('Friday, 31 December 9999')
    expect(screen.getByRole('button', { name: 'Next day' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Previous day' })).toBeEnabled()
  })
})
