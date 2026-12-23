import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './fonts.css'
import './global.css'

/** Starts the MSW mock API unless VITE_API_MOCKING=disabled (e.g. with a real backend). */
async function enableMocking(): Promise<void> {
  if (import.meta.env.VITE_API_MOCKING === 'disabled') return
  const { worker } = await import('../mocks/browser')
  await worker.start({ onUnhandledFrame: 'bypass', quiet: import.meta.env.PROD })
}

function render(): void {
  const rootElement = document.getElementById('root')
  if (!rootElement) {
    throw new Error('Root element #root not found')
  }
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

enableMocking()
  .catch((error: unknown) => {
    // Render anyway: requests will fail and the UI shows its normal error states.
    console.error('Failed to start the mock API', error)
  })
  .finally(render)
