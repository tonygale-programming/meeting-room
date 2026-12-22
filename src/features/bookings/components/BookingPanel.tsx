import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import type { Booking, DateKey } from '../../../domain/types'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { DESKTOP_MEDIA_QUERY, type Draft, type PanelState } from '../panel'
import { BookingForm } from './BookingForm'
import styles from './BookingPanel.module.css'

type BookingPanelProps = {
  state: PanelState
  date: DateKey
  now: Date
  bookings: readonly Booking[]
  /** What the idle panel says (desktop only). */
  idleMessage: string
  pending: boolean
  focusRequest: number
  onDraftChange: (draft: Draft) => void
  onShowErrors: () => void
  onSubmit: () => void
  onClose: () => void
}

/**
 * The same content in two hosts: a sticky side panel on desktop, a full-screen dialog on mobile.
 * All state lives in the parent, so crossing the breakpoint (which swaps the host) loses nothing.
 */
export function BookingPanel({ state, onClose, ...contentProps }: BookingPanelProps) {
  const isDesktop = useMediaQuery(DESKTOP_MEDIA_QUERY)
  const headingId = useId()

  const content = (
    <PanelContent state={state} headingId={headingId} onClose={onClose} {...contentProps} />
  )

  if (isDesktop) {
    return (
      // Escape from any field inside is a keyboard shortcut, not a missing interactive control.
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
      <aside
        aria-labelledby={headingId}
        className={styles.aside}
        // Escape cancels here too, like the dialog does on mobile.
        onKeyDown={(event) => {
          if (event.key === 'Escape' && state.mode !== 'idle') {
            event.preventDefault()
            onClose()
          }
        }}
      >
        {content}
      </aside>
    )
  }
  if (state.mode === 'idle') return null
  return (
    <DialogHost labelledBy={headingId} onClose={onClose}>
      {content}
    </DialogHost>
  )
}

function PanelContent({
  state,
  headingId,
  date,
  now,
  bookings,
  idleMessage,
  pending,
  focusRequest,
  onDraftChange,
  onShowErrors,
  onSubmit,
  onClose,
}: Omit<BookingPanelProps, 'state'> & { state: PanelState; headingId: string }) {
  switch (state.mode) {
    case 'idle':
      return (
        <>
          <h2 id={headingId} className={styles.heading}>
            Book the room
          </h2>
          <p className={styles.text}>{idleMessage}</p>
        </>
      )
    case 'create':
    case 'edit':
      return (
        <>
          <h2 id={headingId} className={styles.heading}>
            {state.mode === 'edit' ? 'Edit booking' : 'New booking'}
          </h2>
          <BookingForm
            mode={state.mode}
            date={date}
            now={now}
            bookings={bookings}
            editingId={state.mode === 'edit' ? state.booking.id : undefined}
            draft={state.draft}
            submitted={state.submitted}
            alert={state.alert}
            pending={pending}
            focusRequest={focusRequest}
            onDraftChange={onDraftChange}
            onShowErrors={onShowErrors}
            onSubmit={onSubmit}
            onCancel={onClose}
          />
        </>
      )
    case 'unavailable':
      return <Unavailable reason={state.reason} headingId={headingId} onClose={onClose} />
  }
}

const UNAVAILABLE_TEXT = {
  deleted: { heading: 'Booking deleted', message: 'This booking no longer exists.' },
  // Neutral: a 403 doesn't say whether the booking is ongoing or has ended.
  locked: {
    heading: "Booking can't be edited",
    message: 'This booking has already started, so it can no longer be edited.',
  },
}

type UnavailableProps = {
  reason: 'deleted' | 'locked'
  headingId: string
  onClose: () => void
}

function Unavailable({ reason, headingId, onClose }: UnavailableProps) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    closeRef.current?.focus()
  }, [reason])

  const text = UNAVAILABLE_TEXT[reason]
  return (
    <>
      <h2 id={headingId} className={styles.heading}>
        {text.heading}
      </h2>
      <p role="alert" className={styles.text}>
        {text.message}
      </p>
      <button ref={closeRef} type="button" onClick={onClose}>
        Close
      </button>
    </>
  )
}

type DialogHostProps = {
  labelledBy: string
  onClose: () => void
  children: ReactNode
}

function DialogHost({ labelledBy, onClose, children }: DialogHostProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  // A layout effect opens the dialog before the form's own effect moves focus into it.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={labelledBy}
      className={styles.dialog}
      // Escape: close through the parent, which owns the state and restores focus.
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      {children}
    </dialog>
  )
}
