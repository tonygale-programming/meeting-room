/**
 * A `window.matchMedia` for jsdom that answers width queries from a simulated viewport width,
 * so tests can cross the layout breakpoint. Supports `(min-width: Npx)` and `(max-width: Npx)`.
 */
const DEFAULT_WIDTH = 1280

let width = DEFAULT_WIDTH
const listeners = new Set<() => void>()

function matches(query: string): boolean {
  const conditions = [...query.matchAll(/\((min|max)-width:\s*(\d+)px\)/g)]
  return conditions.every(([, kind, value]) =>
    kind === 'min' ? width >= Number(value) : width <= Number(value),
  )
}

export function installMatchMedia(): void {
  window.matchMedia = (query: string) =>
    ({
      media: query,
      get matches() {
        return matches(query)
      },
      onchange: null,
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
      addListener: (listener: () => void) => listeners.add(listener),
      removeListener: (listener: () => void) => listeners.delete(listener),
      dispatchEvent: () => true,
    }) as unknown as MediaQueryList
}

/** Resizes the simulated viewport and notifies every media query listener. */
export function setViewportWidth(next: number): void {
  width = next
  listeners.forEach((listener) => listener())
}

export function resetViewport(): void {
  width = DEFAULT_WIDTH
  listeners.clear()
}
