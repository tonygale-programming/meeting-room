import { useId, type RefObject } from 'react'
import { formatTimeRange, getDayStatus } from '../../../domain/time'
import type {
  Booking,
  BookingPermissions,
  BookingStatus,
  DateKey,
  TimeRange,
} from '../../../domain/types'
import { getAgendaItems, isWithin, type AgendaSelection } from '../agenda'
import { formatLongDate } from '../formatDate'
import { useBookings } from '../hooks/useBookings'
import styles from './Agenda.module.css'
import { cx } from './classNames'

type AgendaProps = {
  date: DateKey
  now: Date
  headingRef: RefObject<HTMLHeadingElement | null>
  selection?: AgendaSelection
  /** The booking a 409 reported, marked "Just booked". */
  conflictId?: string
  /** `trigger` is the clicked button, which gets focus back later. */
  onBook: (slot: TimeRange, trigger: HTMLElement) => void
  onEdit: (booking: Booking, trigger: HTMLElement) => void
  onDelete: (booking: Booking, trigger: HTMLElement) => void
}

/** The bookings and free slots of one day, with loading, error and empty states. */
export function Agenda({ date, now, headingRef, ...listProps }: AgendaProps) {
  const headingId = useId()
  const day = getDayStatus(date, now)
  const { data: bookings, error, isPending, isFetching, refetch } = useBookings(date)

  const retry = () => {
    if (isFetching) return
    void refetch()
    // The Retry button goes away: at once on a first load, otherwise when the refresh succeeds.
    headingRef.current?.focus()
  }

  return (
    <section aria-labelledby={headingId} className={styles.agenda}>
      <header className={styles.header}>
        {/* Polite live region: a day change is announced, not only "Loading bookings…". */}
        <h2
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className={styles.heading}
          aria-live="polite"
        >
          {formatLongDate(date)}
        </h2>
        {day === 'today' && <span className={styles.badge}>Today</span>}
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
          <AgendaList date={date} bookings={bookings} now={now} {...listProps} />
        </>
      )}
    </section>
  )
}

type AgendaListProps = Omit<AgendaProps, 'headingRef'> & { bookings: Booking[] }

function AgendaList({
  date,
  bookings,
  now,
  selection,
  conflictId,
  onBook,
  onEdit,
  onDelete,
}: AgendaListProps) {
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
              <BookingRow
                key={item.booking.id}
                booking={item.booking}
                status={item.status}
                permissions={item.permissions}
                editing={selection?.kind === 'edit' && selection.bookingId === item.booking.id}
                conflict={item.booking.id === conflictId}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ) : (
              <FreeSlotRow
                // Not the start: today's moves as time passes, and a new row would lose focus.
                key={`free-${item.slot.end}`}
                slot={item.slot}
                selected={selection?.kind === 'create' && isWithin(selection.range, item.slot)}
                onBook={onBook}
              />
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
  ongoing: { label: 'In progress' },
  ended: { label: 'Ended', className: styles.ended },
}

type BookingRowProps = Pick<AgendaProps, 'onEdit' | 'onDelete'> & {
  booking: Booking
  status: BookingStatus
  permissions: BookingPermissions
  editing: boolean
  conflict: boolean
}

function BookingRow({
  booking,
  status,
  permissions,
  editing,
  conflict,
  onEdit,
  onDelete,
}: BookingRowProps) {
  const display = STATUS_DISPLAY[status]
  // Outside data may carry a blank title; show it like a missing one.
  const title = booking.title?.trim() || undefined
  const name = `${title ?? 'Untitled'}, ${formatTimeRange(booking.start, booking.end)}`

  return (
    // Focusable (not tabbable), so focus can land on a booking after it is saved.
    <li
      tabIndex={-1}
      data-booking-id={booking.id}
      className={cx(
        styles.row,
        display?.className,
        editing && styles.selected,
        conflict && styles.conflict,
      )}
    >
      <TimeRangeText range={booking} />
      <span className={styles.details}>
        <span className={cx(styles.title, !title && styles.untitled)}>{title ?? 'Untitled'}</span>
        {conflict && <span className={cx(styles.badge, styles.danger)}>Just booked</span>}
        {editing && <span className={styles.badge}>Editing</span>}
        {display && <span className={styles.badge}>{display.label}</span>}
      </span>
      <span className={styles.actions}>
        {permissions.canEdit && (
          <button
            type="button"
            aria-label={`Edit ${name}`}
            onClick={(event) => onEdit(booking, event.currentTarget)}
          >
            Edit
          </button>
        )}
        {permissions.canDelete && (
          <button
            type="button"
            aria-label={`Delete ${name}`}
            onClick={(event) => onDelete(booking, event.currentTarget)}
          >
            Delete
          </button>
        )}
      </span>
    </li>
  )
}

type FreeSlotRowProps = Pick<AgendaProps, 'onBook'> & {
  slot: TimeRange
  selected: boolean
}

function FreeSlotRow({ slot, selected, onBook }: FreeSlotRowProps) {
  return (
    <li className={cx(styles.row, styles.free, selected && styles.selected)}>
      <TimeRangeText range={slot} />
      <span className={styles.details}>
        <span className={styles.title}>Free</span>
        {selected && <span className={styles.badge}>Selected</span>}
      </span>
      <span className={styles.actions}>
        <button
          type="button"
          aria-label={`Book ${formatTimeRange(slot.start, slot.end)}`}
          onClick={(event) => onBook(slot, event.currentTarget)}
        >
          Book
        </button>
      </span>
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
          <div key={row} className={cx(styles.row, styles.skeleton)} />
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
