import { useId, useState } from 'react'
import { addDays, isValidDateKey } from '../../../domain/time'
import type { DateKey } from '../../../domain/types'
import styles from './DayNavigator.module.css'

// Four-digit years only. While a year is typed digit by digit, Chrome reports values such as
// 0202-01-15, which must not navigate. The bounds also stop prev/next at the calendar's edges,
// where the date helpers can't represent the result.
const MIN_DATE: DateKey = '1000-01-01'
const MAX_DATE: DateKey = '9999-12-31'

const isSelectable = (value: string): boolean =>
  isValidDateKey(value) && value >= MIN_DATE && value <= MAX_DATE

type DayNavigatorProps = {
  date: DateKey
  today: DateKey
  onDateChange: (date: DateKey) => void
}

export function DayNavigator({ date, today, onDateChange }: DayNavigatorProps) {
  const inputId = useId()
  // The input shows its own draft, which is incomplete ('') while the user types. Binding it to
  // `date` directly would reset the browser's typing buffer on every incomplete value.
  const [draft, setDraft] = useState(date)
  const [draftDate, setDraftDate] = useState(date)
  if (draftDate !== date) {
    // The date changed (buttons, or a completed draft): show it.
    setDraftDate(date)
    setDraft(date)
  }

  const previous = addDays(date, -1)
  const next = addDays(date, 1)

  return (
    <nav aria-label="Choose a day" className={styles.nav}>
      <label htmlFor={inputId} className="visually-hidden">
        Date
      </label>
      <div className={styles.stepper}>
        <button
          type="button"
          className={styles.step}
          aria-label="Previous day"
          title="Previous day"
          disabled={!isSelectable(previous)}
          onClick={() => onDateChange(previous)}
        >
          <Chevron path="M10 4 6 8l4 4" />
        </button>
        <input
          id={inputId}
          type="date"
          required
          min={MIN_DATE}
          max={MAX_DATE}
          value={draft}
          onChange={(event) => {
            const value = event.target.value
            setDraft(value)
            if (isSelectable(value)) onDateChange(value)
          }}
          // Leaving an incomplete draft shows the current date again.
          onBlur={() => setDraft(date)}
        />
        <button
          type="button"
          className={styles.step}
          aria-label="Next day"
          title="Next day"
          disabled={!isSelectable(next)}
          onClick={() => onDateChange(next)}
        >
          <Chevron path="m6 4 4 4-4 4" />
        </button>
      </div>
      <button type="button" onClick={() => onDateChange(today)}>
        Today
      </button>
    </nav>
  )
}

function Chevron({ path }: { path: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className={styles.chevron}>
      <path d={path} />
    </svg>
  )
}
