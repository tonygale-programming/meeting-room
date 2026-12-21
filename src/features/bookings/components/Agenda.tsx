import { useId } from 'react'
import { getDayStatus, parseDateKey } from '../../../domain/time'
import type { Booking, BookingStatus, DateKey, TimeRange } from '../../../domain/types'
import { getAgendaItems } from '../agenda'
import { useBookings } from '../hooks/useBookings'
import styles from './Agenda.module.css'

type AgendaProps = {
  date: DateKey
  now: Date
}

const longDate = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

/** The bookings and free slots of one day, with loading, error and empty states. */
export function Agenda({ date, now }: AgendaProps) {
  const headingId = useId()
  const day = getDayStatus(date, now)
  const { data: bookings, error, isPending, isFetching, refetch } = useBookings(date)

  const retry = () => {
    if (!isFetching) void refetch()
  }

  return (
    <section aria-labelledby={headingId} className={styles.agenda}>
      <header className={styles.header}>
        {/* Polite live region: a day change is announced, not only "Loading bookings…". */}
        <h2 id={headingId} className={styles.heading} aria-live="polite">
          {longDate.format(parseDateKey(date))}
        </h2>
        {day === 'today' && <span className={styles.dayTag}>Today</span>}
        {/* Background refetches are not announced: the list stays usable while it runs. */}
        {isFetching && bookings !== undefined && !error && (
          <span className={styles.updating}>Updating…</span>
        )}
      </header>

      {day === 'past' && (
        <p className={styles.note}>This day is in the past. Its bookings are read-only.</p>
      )}

      {isPending ? (
        <AgendaSkeleton />
      ) : bookings === undefined ? (
        <LoadError
          message={`Couldn't load the bookings. ${error?.message ?? ''}`}
          retrying={isFetching}
          onRetry={retry}
        />
      ) : (
        <>
          {error && (
            <LoadError
              message={`Couldn't refresh the bookings, so they may be out of date. ${error.message}`}
              retrying={isFetching}
              onRetry={retry}
            />
          )}
          <AgendaList date={date} bookings={bookings} now={now} />
        </>
      )}
    </section>
  )
}

function AgendaList({ date, bookings, now }: { date: DateKey; bookings: Booking[]; now: Date }) {
  const items = getAgendaItems({ date, bookings, now })
  const day = getDayStatus(date, now)
  // Past days are covered by the read-only note. Otherwise say so whenever nothing is bookable,
  // with or without bookings (e.g. late today, or gaps shorter than the minimum duration).
  const noFreeTime =
    day !== 'past' && !items.some((item) => item.kind === 'free')
      ? day === 'today'
        ? 'No free time left today.'
        : 'No free time left on this day.'
      : undefined

  return (
    <>
      {noFreeTime ? (
        <p className={styles.empty}>{noFreeTime}</p>
      ) : (
        bookings.length === 0 && <p className={styles.empty}>No bookings for this day.</p>
      )}
      {items.length > 0 && (
        <ol className={styles.list}>
          {items.map((item) =>
            item.kind === 'booking' ? (
              <BookingRow key={item.booking.id} booking={item.booking} status={item.status} />
            ) : (
              <FreeSlotRow key={`free-${item.slot.start}`} slot={item.slot} />
            ),
          )}
        </ol>
      )}
    </>
  )
}

/** Upcoming bookings need no badge or extra style. */
const STATUS_DISPLAY: Record<BookingStatus, { label: string; className?: string } | undefined> = {
  upcoming: undefined,
  ongoing: { label: 'In progress', className: styles.ongoing },
  ended: { label: 'Ended', className: styles.ended },
}

function BookingRow({ booking, status }: { booking: Booking; status: BookingStatus }) {
  const display = STATUS_DISPLAY[status]
  // Outside data may carry a blank title; show it like a missing one.
  const title = booking.title?.trim() || undefined
  return (
    <li className={[styles.row, display?.className].filter(Boolean).join(' ')}>
      <TimeRangeText range={booking} />
      <span className={title ? styles.title : `${styles.title} ${styles.untitled}`}>
        {title ?? 'Untitled'}
      </span>
      {display && <span className={styles.badge}>{display.label}</span>}
    </li>
  )
}

function FreeSlotRow({ slot }: { slot: TimeRange }) {
  return (
    <li className={`${styles.row} ${styles.free}`}>
      <TimeRangeText range={slot} />
      <span className={styles.title}>Free</span>
    </li>
  )
}

function TimeRangeText({ range }: { range: TimeRange }) {
  return (
    <span className={styles.time}>
      <time>{range.start}</time>–<time>{range.end}</time>
    </span>
  )
}

function AgendaSkeleton() {
  return (
    <div aria-busy="true">
      <p role="status" className="visually-hidden">
        Loading bookings…
      </p>
      <div aria-hidden="true" className={styles.list}>
        {[1, 2, 3].map((row) => (
          <div key={row} className={`${styles.row} ${styles.skeleton}`} />
        ))}
      </div>
    </div>
  )
}

type LoadErrorProps = {
  message: string
  retrying: boolean
  onRetry: () => void
}

function LoadError({ message, retrying, onRetry }: LoadErrorProps) {
  return (
    <div className={styles.error}>
      <p role="alert">{message}</p>
      {/* aria-disabled rather than disabled, so a focused button keeps focus while retrying. */}
      <button type="button" aria-disabled={retrying} onClick={onRetry}>
        {retrying ? 'Retrying…' : 'Retry'}
      </button>
    </div>
  )
}
