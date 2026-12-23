import { useEffect, useId, useRef } from 'react'
import { getBookingPermissions, getBookingStatus } from '../../../domain/rules'
import { formatTimeRange } from '../../../domain/time'
import type { Booking } from '../../../domain/types'
import { DELETE_ENDED_MESSAGE } from '../panel'
import styles from './DeleteDialog.module.css'
import { Dialog, type PageMessages } from './Dialog'

/** A server answer the dialog shows. `ended` is a 403: the booking ended before the delete. */
export type DeleteAlert = { kind: 'ended' } | { kind: 'error'; message: string }

type DeleteDialogProps = {
  /** The list's latest copy of the booking, so the text follows its status. */
  booking: Booking
  now: Date
  pending: boolean
  alert?: DeleteAlert
  messages: PageMessages
  onConfirm: () => void
  onClose: () => void
}

/** Asks before deleting. An ongoing booking is ended early, which frees the rest of its time. */
export function DeleteDialog({
  booking,
  now,
  pending,
  alert,
  messages,
  onConfirm,
  onClose,
}: DeleteDialogProps) {
  const headingId = useId()
  const descriptionId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)
  // Derived as well as reported by the server: a booking can end while the dialog is open.
  const ended = alert?.kind === 'ended' || !getBookingPermissions(booking, now).canDelete
  const ongoing = getBookingStatus(booking, now) === 'ongoing'
  const title = booking.title?.trim() || 'Untitled'
  const range = formatTimeRange(booking.start, booking.end)

  // The safe choice is focused first, and again when Delete disappears.
  useEffect(() => {
    closeRef.current?.focus()
  }, [ended])

  return (
    <Dialog
      labelledBy={headingId}
      describedBy={descriptionId}
      className={styles.dialog}
      messages={messages}
      onClose={onClose}
    >
      <h2 id={headingId} className={styles.heading}>
        {ended ? "Booking can't be deleted" : 'Delete booking?'}
      </h2>
      <div id={descriptionId} className={styles.text}>
        <p>
          <strong>{title}</strong>, <span className={styles.range}>{range}</span>
        </p>
        {ended ? (
          <p role="alert">{DELETE_ENDED_MESSAGE}</p>
        ) : ongoing ? (
          <p>
            This meeting is in progress. Deleting it ends the booking now and frees the room until{' '}
            {booking.end}.
          </p>
        ) : (
          <p>This can't be undone.</p>
        )}
      </div>
      {!ended && alert?.kind === 'error' && (
        <p role="alert" className={styles.error}>
          {alert.message}
        </p>
      )}
      <div className={styles.actions}>
        {/* "Close" while deleting: closing doesn't stop the request. */}
        <button ref={closeRef} type="button" onClick={onClose}>
          {ended || pending ? 'Close' : 'Cancel'}
        </button>
        {!ended && (
          <button
            type="button"
            data-variant="danger"
            // aria-disabled rather than disabled, so the focused button keeps focus.
            aria-disabled={pending}
            onClick={() => {
              if (!pending) onConfirm()
            }}
          >
            {pending ? 'Deleting…' : 'Delete'}
          </button>
        )}
      </div>
    </Dialog>
  )
}
