export type DemoSettings = {
  /**
   * The next create or edit behaves as if another user booked the requested time a moment
   * earlier, so the server answers 409 (business rule 8). One-shot: it switches itself off.
   */
  simulateConflict: boolean
}

/** A tiny observable store, so the demo panel can use `useSyncExternalStore`. */
export type DemoState = {
  getSnapshot(): DemoSettings
  update(changes: Partial<DemoSettings>): void
  subscribe(listener: () => void): () => void
  reset(): void
}

const INITIAL_SETTINGS: DemoSettings = { simulateConflict: false }

export function createDemoState(): DemoState {
  let settings = INITIAL_SETTINGS
  const listeners = new Set<() => void>()

  const update = (changes: Partial<DemoSettings>) => {
    settings = { ...settings, ...changes }
    listeners.forEach((listener) => listener())
  }

  return {
    getSnapshot: () => settings,
    update,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    reset: () => update(INITIAL_SETTINGS),
  }
}
