import { useEffect, useId, useState, useSyncExternalStore } from 'react'
import styles from './DemoControls.module.css'
import type { DemoState } from './demoState'

const RESET_MESSAGE_MS = 4000

type DemoControlsProps = {
  demoState: DemoState
  /** Replaces all bookings with the sample data and refreshes what the page shows. */
  onReset: () => void
}

/**
 * Lets a reviewer trigger a 409 without a second tab, and start over with fresh data.
 * A `<section>`, not an `<aside>`: in this app an aside is the booking panel.
 */
export function DemoControls({ demoState, onReset }: DemoControlsProps) {
  const { simulateConflict } = useSyncExternalStore(demoState.subscribe, demoState.getSnapshot)
  // A new id each time, so a second reset is announced too and shows for its full time.
  const [resetMessage, setResetMessage] = useState<{ id: number; visible: boolean }>({
    id: 0,
    visible: false,
  })
  const hintId = useId()

  useEffect(() => {
    if (!resetMessage.visible) return
    const timer = setTimeout(
      () => setResetMessage((current) => ({ ...current, visible: false })),
      RESET_MESSAGE_MS,
    )
    return () => clearTimeout(timer)
  }, [resetMessage])

  return (
    <section aria-label="Demo controls" className={styles.panel}>
      <details>
        <summary className={styles.summary}>Demo controls</summary>
        <div className={styles.content}>
          <div>
            <label className={styles.switch}>
              <input
                type="checkbox"
                checked={simulateConflict}
                aria-describedby={hintId}
                onChange={(event) => demoState.update({ simulateConflict: event.target.checked })}
              />
              Simulate a concurrent booking
            </label>
            <p id={hintId} className={styles.hint}>
              Just before your next valid create or edit, another team books part of that time, so
              the server answers 409. Then this turns itself off.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onReset()
              setResetMessage(({ id }) => ({ id: id + 1, visible: true }))
            }}
          >
            Reset demo data
          </button>
          <p role="status" className={`${styles.hint} ${styles.status}`}>
            {resetMessage.visible && <span key={resetMessage.id}>Demo data reset.</span>}
          </p>
        </div>
      </details>
    </section>
  )
}
