import { useState } from 'react'
import { toDateKey } from '../../../domain/time'
import { useNow } from '../hooks/useNow'
import { Agenda } from './Agenda'
import styles from './BookingsPage.module.css'
import { DayNavigator } from './DayNavigator'

export function BookingsPage() {
  const now = useNow()
  const today = toDateKey(now)
  // Starts on today; later ticks of `now` don't move the user's chosen date.
  const [date, setDate] = useState(today)

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Meeting room</h1>
        <DayNavigator date={date} today={today} onDateChange={setDate} />
      </header>
      <main className={styles.main}>
        <Agenda date={date} now={now} />
      </main>
    </div>
  )
}
