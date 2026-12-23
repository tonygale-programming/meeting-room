import { QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense, useState, type ComponentType } from 'react'
import { BookingsPage } from '../features/bookings/components/BookingsPage'
import { createQueryClient } from './queryClient'

/**
 * Reviewer controls for the mock API, loaded only when the URL has `?demo=true`. The condition is
 * known at build time, so with VITE_API_MOCKING=disabled they are not in the bundle at all.
 */
const LazyDemoPanel =
  import.meta.env.VITE_API_MOCKING === 'disabled'
    ? undefined
    : lazy<ComponentType<{ onReset: () => void }>>(() =>
        import('./DemoPanel').then(
          ({ DemoPanel }) => ({ default: DemoPanel }),
          (error: unknown) => {
            // Without this, a failed download would take the whole page down.
            console.error('Failed to load the demo controls', error)
            return { default: () => null }
          },
        ),
      )

const isDemoRequested = () => new URLSearchParams(window.location.search).get('demo') === 'true'

export function App() {
  const [queryClient] = useState(createQueryClient)
  // A demo reset replaces every booking, so the page starts over: no open form, today's date.
  const [demoResets, setDemoResets] = useState(0)
  return (
    <QueryClientProvider client={queryClient}>
      <BookingsPage key={demoResets} />
      {LazyDemoPanel && isDemoRequested() && (
        <Suspense fallback={null}>
          <LazyDemoPanel onReset={() => setDemoResets((count) => count + 1)} />
        </Suspense>
      )}
    </QueryClientProvider>
  )
}
