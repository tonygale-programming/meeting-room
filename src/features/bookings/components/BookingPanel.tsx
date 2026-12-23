import { useEffect, useId, useRef } from 'react'
import type { Booking, DateKey } from '../../../domain/types'
import { formatLongDate } from '../formatDate'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { DESKTOP_MEDIA_QUERY, UNAVAILABLE_MESSAGE, type Draft, type PanelState } from '../panel'
import { BookingForm } from './BookingForm'
import styles from './BookingPanel.module.css'
import { Dialog, type PageMessages } from './Dialog'

type BookingPanelProps = {
  state: PanelState
  date: DateKey
  now: Date
  bookings: readonly Booking[]
  /** What the idle panel says (desktop only). */
  idleMessage: string
  pending: boolean
  focusRequest: number
  messages: PageMessages
  onDraftChange: (draft: Draft) => void
  onShowErrors: () => void
  onSubmit: () => void
  onClose: () => void
}

/**
 * The same content in two hosts: a sticky side panel on desktop, a full-screen dialog on mobile.
 * All state lives in the parent, so crossing the breakpoint (which swaps the host) loses nothing.
 */
export function BookingPanel({ messages, ...contentProps }: BookingPanelProps) {
  const { state, date, onClose } = contentProps
  const isDesktop = useMediaQuery(DESKTOP_MEDIA_QUERY)
  const headingId = useId()
  const dateId = useId()

  const heading = (
    <h2 id={headingId} className={styles.heading}>
      {panelHeading(state)}
    </h2>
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
        {heading}
        <div className={styles.card}>
          <PanelContent {...contentProps} />
        </div>
      </aside>
    )
  }
  if (state.mode === 'idle') return null
  return (
    <Dialog
      labelledBy={headingId}
      describedBy={dateId}
      className={styles.dialog}
      messages={messages}
      onClose={onClose}
    >
      <header>
        {heading}
        {/* The dialog covers the agenda, which shows the date on desktop. */}
        <p id={dateId} className={styles.text}>
          {formatLongDate(date)}
        </p>
      </header>
      <PanelContent {...contentProps} />
    </Dialog>
  )
}

const UNAVAILABLE_HEADING = {
  deleted: 'Booking deleted',
  locked: "Booking can't be edited",
}

function panelHeading(state: PanelState): string {
  switch (state.mode) {
    case 'idle':
      return 'Book the room'
    case 'create':
      return 'New booking'
    case 'edit':
      return 'Edit booking'
    case 'unavailable':
      return UNAVAILABLE_HEADING[state.reason]
  }
}

function PanelContent({
  state,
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
}: Omit<BookingPanelProps, 'messages'>) {
  switch (state.mode) {
    case 'idle':
      return <p className={styles.text}>{idleMessage}</p>
    case 'create':
    case 'edit':
      return (
        <BookingForm
          mode={state.mode}
          date={date}
          now={now}
          bookings={bookings}
          editing={state.mode === 'edit' ? state.booking : undefined}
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
      )
    case 'unavailable':
      return <Unavailable reason={state.reason} onClose={onClose} />
  }
}

type UnavailableProps = {
  reason: 'deleted' | 'locked'
  onClose: () => void
}

function Unavailable({ reason, onClose }: UnavailableProps) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    closeRef.current?.focus()
  }, [reason])

  return (
    <>
      <p role="alert" className={styles.text}>
        {UNAVAILABLE_MESSAGE[reason]}
      </p>
      <button ref={closeRef} type="button" onClick={onClose}>
        Close
      </button>
    </>
  )
}
