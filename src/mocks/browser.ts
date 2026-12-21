import { setupWorker } from 'msw/browser'
import { createDemoState } from './demo/demoState'
import { createHandlers } from './handlers'
import { createSeedBookings } from './seed'
import { createLocalStorageStore } from './store'

const store = createLocalStorageStore({
  key: 'meeting-room:bookings:v1',
  seed: () => createSeedBookings(new Date()),
})

export const demoState = createDemoState()

export const worker = setupWorker(...createHandlers(store, { demo: demoState }))

/** Replaces all data with fresh demo bookings around today. */
export function resetDemoData(): void {
  store.reset(createSeedBookings(new Date()))
}
