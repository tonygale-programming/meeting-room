import { useEffect, useState } from 'react'

const MINUTE_MS = 60_000

/**
 * The current time, updated as each minute begins, so statuses and availability change on time
 * (10:59 → 11:00) rather than up to a minute late. Also updated when the tab becomes visible
 * again, because browsers throttle timers in background tabs.
 *
 * Its value within a minute doesn't matter: the domain compares at minute precision.
 */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout> | undefined

    const tick = () => {
      const current = new Date()
      setNow(current)
      clearTimeout(timeoutId)
      timeoutId = setTimeout(tick, MINUTE_MS - (current.getTime() % MINUTE_MS))
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') tick()
    }

    tick()
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      clearTimeout(timeoutId)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])

  return now
}
