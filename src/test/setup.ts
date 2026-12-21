import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { server, testDemoState, testStore } from '../mocks/node'

// Any request without a handler is a bug in the test or the code.
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))

afterEach(() => {
  // Vitest globals are off, so RTL cannot register auto-cleanup itself.
  cleanup()
  server.resetHandlers()
  testStore.reset()
  testDemoState.reset()
})

afterAll(() => server.close())
