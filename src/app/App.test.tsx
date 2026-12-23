import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Booking } from '../domain/types'
import { testDemoState, testStore } from '../mocks/node'
import { setFakeNow } from '../test/render'

const TODAY = '2026-03-10'
const SAMPLE: Booking = { id: 's', date: TODAY, start: '14:00', end: '15:00', title: 'Sample' }
const OWN: Booking = { id: 'o', date: TODAY, start: '11:00', end: '12:00', title: 'My meeting' }

const backend = vi.hoisted(() => ({ used: false }))

// The browser backend needs a service worker, so the demo controls drive the test backend instead.
vi.mock('../mocks/browser', () => ({
  get demoState() {
    backend.used = true
    return testDemoState
  },
  resetDemoData: () => testStore.reset([SAMPLE]),
}))

/** Opens the app at `url`. Its modules are fresh, since VITE_API_MOCKING is read on import. */
async function openApp(url: string) {
  window.history.replaceState(null, '', url)
  const { App } = await import('./App')
  render(<App />)
  await screen.findByText('My meeting')
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
}

async function openDemoControls(user: ReturnType<typeof userEvent.setup>) {
  const controls = await screen.findByRole('region', { name: 'Demo controls' })
  await user.click(within(controls).getByText('Demo controls'))
  return within(controls)
}

beforeEach(() => {
  setFakeNow(new Date(2026, 2, 10, 10, 20))
  testStore.reset([OWN])
  backend.used = false
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.resetModules()
  window.history.replaceState(null, '', '/')
})

describe('demo controls', () => {
  it.each(['/', '/?demo=false'])('are absent at %s', async (url) => {
    await openApp(url)

    expect(backend.used).toBe(false)
    expect(screen.queryByText('Demo controls')).not.toBeInTheDocument()
  })

  it('are absent when the mock API is disabled', async () => {
    vi.stubEnv('VITE_API_MOCKING', 'disabled')
    await openApp('/?demo=true')

    expect(backend.used).toBe(false)
    expect(screen.queryByText('Demo controls')).not.toBeInTheDocument()
  })

  it('make the next booking fail with a 409, once', async () => {
    const user = await openApp('/?demo=true')
    const controls = await openDemoControls(user)
    const simulate = controls.getByRole('checkbox', { name: 'Simulate a concurrent booking' })
    expect(simulate).not.toBeChecked()

    await user.click(simulate)
    expect(simulate).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Book 12:00–18:00' }))
    await user.click(screen.getByRole('button', { name: 'Create booking' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Another team')
    expect(simulate).not.toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Book 13:00–18:00' }))
    await user.click(screen.getByRole('button', { name: 'Create booking' }))
    expect(await screen.findByText('Booking created, 13:00–14:00.')).toBeInTheDocument()
  })

  it('reset the data and refresh the agenda', async () => {
    const user = await openApp('/?demo=true')
    const controls = await openDemoControls(user)

    await user.click(controls.getByRole('button', { name: 'Reset demo data' }))

    expect(controls.getByRole('status')).toHaveTextContent('Demo data reset.')
    expect(await screen.findByText('Sample')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('My meeting')).not.toBeInTheDocument())
  })

  it('reset the conflict switch and close the open form', async () => {
    const user = await openApp('/?demo=true')
    const controls = await openDemoControls(user)
    const simulate = controls.getByRole('checkbox', { name: 'Simulate a concurrent booking' })
    await user.click(simulate)
    await user.click(screen.getByRole('button', { name: 'Edit My meeting, 11:00–12:00' }))
    expect(screen.getByRole('complementary', { name: 'Edit booking' })).toBeInTheDocument()

    const reset = controls.getByRole('button', { name: 'Reset demo data' })
    await user.click(reset)

    expect(simulate).not.toBeChecked()
    expect(screen.getByRole('complementary', { name: 'Book the room' })).toBeInTheDocument()
    expect(reset).toHaveFocus()
    expect(await screen.findByText('Sample')).toBeInTheDocument()
  })

  it('hide the reset message after a few seconds, counted from the last reset', async () => {
    const user = await openApp('/?demo=true')
    const controls = await openDemoControls(user)
    const reset = controls.getByRole('button', { name: 'Reset demo data' })
    const status = controls.getByRole('status')

    await user.click(reset)
    await act(() => vi.advanceTimersByTimeAsync(3000))
    await user.click(reset)
    await act(() => vi.advanceTimersByTimeAsync(3000))
    expect(status).toHaveTextContent('Demo data reset.')

    await act(() => vi.advanceTimersByTimeAsync(1500))
    expect(status).toBeEmptyDOMElement()
  })
})
