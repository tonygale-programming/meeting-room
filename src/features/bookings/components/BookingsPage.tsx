import { useEffect, useRef, useState } from 'react'
import { getBookingPermissions, getFreeSlots } from '../../../domain/rules'
import { formatTimeRange, getDayStatus, toDateKey } from '../../../domain/time'
import type { Booking, DateKey, TimeRange } from '../../../domain/types'
import type { AgendaSelection } from '../agenda'
import { useBookings } from '../hooks/useBookings'
import { useNow } from '../hooks/useNow'
import { useSaveBooking } from '../hooks/useSaveBooking'
import { draftFromBooking, draftFromSlot, type FormAlert, type PanelState } from '../panel'
import { Agenda } from './Agenda'
import { BookingPanel } from './BookingPanel'
import styles from './BookingsPage.module.css'
import { DayNavigator } from './DayNavigator'

/** Where focus goes after the next render: the element that opened the panel, or a booking. */
type FocusTarget = { kind: 'trigger' } | { kind: 'booking'; id: string }

const IDLE: PanelState = { mode: 'idle' }

export function BookingsPage() {
  const now = useNow()
  const today = toDateKey(now)
  // Starts on today; later ticks of `now` don't move the user's chosen date.
  const [date, setDate] = useState(today)
  const [panel, setPanel] = useState<PanelState>(IDLE)
  const [conflictId, setConflictId] = useState<string>()
  const [announcement, setAnnouncement] = useState('')
  const [focusRequest, setFocusRequest] = useState(0)
  // The form session whose save is in flight. A closed form's save may still be running, so the
  // form shows "Saving…" only for its own save.
  const [savingSession, setSavingSession] = useState<number>()
  const triggerRef = useRef<HTMLElement | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const sessionRef = useRef(0)
  // Set together with the state change that renders (or removes) the target.
  const focusTargetRef = useRef<FocusTarget>(undefined)

  const { data: bookings } = useBookings(date)
  const { save } = useSaveBooking()

  const day = getDayStatus(date, now)
  const freeSlots = bookings ? getFreeSlots({ date, bookings, now }) : []

  // Derived, not synced: a booking that started while open in the panel can't be edited anymore.
  // Checked on the list's copy, since another client may have moved it since the form opened.
  const editedBooking =
    panel.mode === 'edit'
      ? (bookings?.find((booking) => booking.id === panel.booking.id) ?? panel.booking)
      : undefined
  const panelView: PanelState =
    editedBooking && !getBookingPermissions(editedBooking, now).canEdit
      ? { mode: 'unavailable', reason: 'locked' }
      : panel

  // Focus moves after the render that shows its target, and after a closing dialog is gone.
  useEffect(() => {
    const focusTarget = focusTargetRef.current
    if (!focusTarget) return
    focusTargetRef.current = undefined
    const target =
      focusTarget.kind === 'trigger'
        ? triggerRef.current
        : [...document.querySelectorAll<HTMLElement>('[data-booking-id]')].find(
            (element) => element.dataset.bookingId === focusTarget.id,
          )
    ;(target?.isConnected ? target : headingRef.current)?.focus()
  })

  const rememberTrigger = () => {
    triggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
  }

  const openForm = (next: (session: number) => PanelState) => {
    rememberTrigger()
    sessionRef.current += 1
    setPanel(next(sessionRef.current))
    setConflictId(undefined)
    setFocusRequest((count) => count + 1)
  }

  const book = (slot: TimeRange) =>
    openForm((session) => ({
      mode: 'create',
      session,
      // A new booking already being drafted keeps its title: only the time changes.
      draft: draftFromSlot(slot, panel.mode === 'create' ? panel.draft.title : ''),
      submitted: false,
    }))

  const edit = (booking: Booking) =>
    openForm((session) => ({
      mode: 'edit',
      session,
      booking,
      draft: draftFromBooking(booking),
      submitted: false,
    }))

  /** Ends the current form session, so a late server answer can't reopen it. */
  const endSession = () => {
    sessionRef.current += 1
    setPanel(IDLE)
    setConflictId(undefined)
  }

  const close = () => {
    endSession()
    focusTargetRef.current = { kind: 'trigger' }
  }

  const changeDate = (next: DateKey) => {
    // "Today" while on today must not close the form.
    if (next === date) return
    setDate(next)
    endSession()
  }

  const showAlert = (session: number, alert: FormAlert) =>
    setPanel((current) =>
      (current.mode === 'create' || current.mode === 'edit') && current.session === session
        ? { ...current, alert }
        : current,
    )

  const submit = async () => {
    if (panel.mode !== 'create' && panel.mode !== 'edit') return
    const { session, draft } = panel
    const isEdit = panel.mode === 'edit'
    setSavingSession(session)
    const result = await save({ date, id: isEdit ? panel.booking.id : undefined, draft })
    // Another form's save may have started meanwhile: only clear this one.
    setSavingSession((current) => (current === session ? undefined : current))
    const stillOpen = sessionRef.current === session

    switch (result.kind) {
      case 'saved': {
        const { booking } = result
        setAnnouncement(
          `Booking ${isEdit ? 'updated' : 'created'}, ${formatTimeRange(booking.start, booking.end)}.`,
        )
        if (stillOpen) {
          endSession()
          focusTargetRef.current = { kind: 'booking', id: booking.id }
        }
        break
      }
      case 'conflict':
        showAlert(session, { kind: 'conflict', conflictingBooking: result.conflictingBooking })
        if (stillOpen) {
          setConflictId(result.conflictingBooking?.id)
          setFocusRequest((count) => count + 1)
        }
        break
      case 'not-found':
      case 'forbidden':
        if (stillOpen) {
          setPanel({
            mode: 'unavailable',
            reason: result.kind === 'not-found' ? 'deleted' : 'locked',
          })
        }
        break
      case 'failed':
        showAlert(session, { kind: 'error', message: result.message })
        break
    }
  }

  const selection: AgendaSelection | undefined =
    panelView.mode === 'create'
      ? { kind: 'create', range: panelView.draft }
      : panelView.mode === 'edit'
        ? { kind: 'edit', bookingId: panelView.booking.id }
        : undefined

  const firstFreeSlot = freeSlots[0]
  const idleMessage =
    day === 'past'
      ? 'Past date: read-only.'
      : bookings && !firstFreeSlot
        ? day === 'today'
          ? 'No free time left today.'
          : 'No free time left on this day.'
        : 'Pick a free slot in the agenda, or choose New booking.'

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>Meeting room</h1>
          {firstFreeSlot && (
            <button type="button" data-variant="primary" onClick={() => book(firstFreeSlot)}>
              New booking
            </button>
          )}
        </div>
        <DayNavigator date={date} today={today} onDateChange={changeDate} />
      </header>
      <main className={styles.layout}>
        <Agenda
          date={date}
          now={now}
          headingRef={headingRef}
          selection={selection}
          conflictId={conflictId}
          onBook={book}
          onEdit={edit}
        />
        <BookingPanel
          state={panelView}
          date={date}
          now={now}
          bookings={bookings ?? []}
          idleMessage={idleMessage}
          pending={
            (panelView.mode === 'create' || panelView.mode === 'edit') &&
            panelView.session === savingSession
          }
          focusRequest={focusRequest}
          onDraftChange={(draft) =>
            setPanel((current) =>
              current.mode === 'create' || current.mode === 'edit'
                ? { ...current, draft, alert: undefined }
                : current,
            )
          }
          onShowErrors={() =>
            setPanel((current) =>
              current.mode === 'create' || current.mode === 'edit'
                ? { ...current, submitted: true }
                : current,
            )
          }
          onSubmit={() => void submit()}
          onClose={close}
        />
      </main>
      <p role="status" className="visually-hidden">
        {announcement}
      </p>
    </div>
  )
}
