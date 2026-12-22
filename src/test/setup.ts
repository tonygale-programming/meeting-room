import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { server, testDemoState, testStore } from '../mocks/node'
import { installMatchMedia, resetViewport } from './viewport'

installMatchMedia()

// jsdom has no modal dialogs: enough of <dialog> for the mobile booking form.
if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
}

// jsdom has no layout, so there is nothing to scroll.
Element.prototype.scrollIntoView ??= () => {}

// Any request without a handler is a bug in the test or the code.
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))

afterEach(() => {
  // Vitest globals are off, so RTL cannot register auto-cleanup itself.
  cleanup()
  server.resetHandlers()
  testStore.reset()
  testDemoState.reset()
  resetViewport()
})

afterAll(() => server.close())
