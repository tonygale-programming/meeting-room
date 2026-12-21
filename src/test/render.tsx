import { QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { vi } from 'vitest'
import { createQueryClient } from '../app/queryClient'

/**
 * Renders `ui` with the app's own QueryClient defaults; only query retries are off, so errors show
 * at once. UI tests control time with fake timers, so `user` advances them while it waits.
 */
export function renderWithProviders(ui: ReactElement) {
  const queryClient = createQueryClient()
  const defaults = queryClient.getDefaultOptions()
  queryClient.setDefaultOptions({ ...defaults, queries: { ...defaults.queries, retry: false } })
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  return {
    user,
    queryClient,
    ...render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>),
  }
}

/** Fake timers that still run on their own, so MSW and TanStack Query work as usual. */
export function setFakeNow(now: Date): void {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.setSystemTime(now)
}
