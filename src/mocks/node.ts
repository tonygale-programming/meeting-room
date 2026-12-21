import { setupServer } from 'msw/node'
import { createDemoState } from './demo/demoState'
import { createHandlers } from './handlers'
import { createMemoryStore } from './store'

/** Test backend: in-memory, empty, and reset after every test (see src/test/setup.ts). */
export const testStore = createMemoryStore()
export const testDemoState = createDemoState()

export const server = setupServer(...createHandlers(testStore, { demo: testDemoState }))
