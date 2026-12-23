import { useEffect, useRef, useState } from 'react'
import { getBookingPermissions, getFreeSlots, sortByStart } from '../../../domain/rules'
import { formatTimeRange, getDayStatus, toDateKey } from '../../../domain/time'
import type { Booking, DateKey, TimeRange } from '../../../domain/types'
import type { AgendaSelection } from '../agenda'
import { formatShortDate } from '../formatDate'
import { useBookings } from '../hooks/useBookings'
import { useDeleteBooking } from '../hooks/useDeleteBooking'
import { useNow } from '../hooks/useNow'
import { useSaveBooking, type SaveResult } from '../hooks/useSaveBooking'
import {
  DELETE_ENDED_MESSAGE,
  draftFromBooking,
  draftFromSlot,
  isConflictCurrent,
  UNAVAILABLE_MESSAGE,
  type FormAlert,
  type PanelState,
} from '../panel'
import { Agenda } from './Agenda'
import { BookingPanel } from './BookingPanel'
import styles from './BookingsPage.module.css'
import { DayNavigator } from './DayNavigator'
import { DeleteDialog, type DeleteAlert } from './DeleteDialog'
import type { PageMessages } from './Dialog'

/** Where focus goes after the next render. The day heading is the fallback for a missing target. */
type FocusTarget =
  | { kind: 'element'; element: HTMLElement | null }
  | { kind: 'booking'; id: string }
  | { kind: 'heading' }

/** The open delete confirmation. `session` identifies one opening, like the form's. */
type DeleteState = { session: number; booking: Booking; pending: boolean; alert?: DeleteAlert }

/** A failure whose form or dialog was already closed, shown on the page until dismissed. */
type Notice = { message: string; bookingId?: string }

const IDLE: PanelState = { mode: 'idle' }

export function BookingsPage() {
  const now = useNow()
  const today = toDateKey(now)
  // Starts on today; later ticks of `now` don't move the user's chosen date.
  const [date, setDate] = useState(today)
  const [panel, setPanel] = useState<PanelState>(IDLE)
  const [conflictId, setConflictId] = useState<string>()
  const [announcement, setAnnouncement] = useState<PageMessages['announcement']>({
    id: 0,
    text: '',
  })
  const [notice, setNotice] = useState<Notice>()
  const [focusRequest, setFocusRequest] = useState(0)
  // The form session whose save is in flight. A closed form's save may still be running, so the
  // form shows "Saving…" only for its own save.
  const [savingSession, setSavingSession] = useState<number>()
  const [deleting, setDeleting] = useState<DeleteState>()
  const triggerRef = useRef<HTMLElement | null>(null)
  const deleteTriggerRef = useRef<HTMLElement | null>(null)
  const deleteSessionRef = useRef(0)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const noticeRef = useRef<HTMLDivElement>(null)
  // The current form session, and the booking it edits. Read after a request, when the state
  // captured before it may be old.
  const formRef = useRef<{ session: number; bookingId?: string }>({ session: 0 })
  // Deleted here: a late answer to an edit of one of these no longer matters.
  const deletedIdsRef = useRef(new Set<string>())
  // Set together with the state change that renders (or removes) the target.
  const focusTargetRef = useRef<FocusTarget>(undefined)

  const { data: bookings, error: listError } = useBookings(date)
  const { save } = useSaveBooking()
  const { remove } = useDeleteBooking()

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
      : withoutOldConflict(panel, listError ? undefined : bookings)

  // Focus moves after the render that shows its target, and after a closing dialog is gone.
  useEffect(() => {
    const focusTarget = focusTargetRef.current
    if (!focusTarget) return
    focusTargetRef.current = undefined
    const target =
      focusTarget.kind === 'element'
        ? focusTarget.element
        : focusTarget.kind === 'booking'
          ? findBookingRow(focusTarget.id)
          : null
    ;(target?.isConnected ? target : headingRef.current)?.focus()
  })

  // A failure can arrive while the user has scrolled away from the top of the page.
  useEffect(() => {
    if (notice) noticeRef.current?.scrollIntoView({ block: 'nearest' })
  }, [notice])

  const announce = (text: string) => setAnnouncement(({ id }) => ({ id: id + 1, text }))

  // The trigger comes from the click, not from `document.activeElement`: Safari doesn't focus a
  // button when it is clicked.
  const openForm = (
    trigger: HTMLElement,
    next: (session: number) => PanelState,
    bookingId?: string,
  ) => {
    triggerRef.current = trigger
    const session = formRef.current.session + 1
    formRef.current = { session, bookingId }
    setPanel(next(session))
    setConflictId(undefined)
    setFocusRequest((count) => count + 1)
  }

  const book = (slot: TimeRange, trigger: HTMLElement) =>
    openForm(trigger, (session) => ({
      mode: 'create',
      session,
      // A new booking already being drafted keeps its title: only the time changes.
      draft: draftFromSlot(slot, panel.mode === 'create' ? panel.draft.title : ''),
      submitted: false,
    }))

  const edit = (booking: Booking, trigger: HTMLElement) =>
    openForm(
      trigger,
      (session) => ({
        mode: 'edit',
        session,
        booking,
        draft: draftFromBooking(booking),
        submitted: false,
      }),
      booking.id,
    )

  /** Ends the current form session, so a late server answer can't reopen it. */
  const endSession = () => {
    formRef.current = { session: formRef.current.session + 1 }
    setPanel(IDLE)
    setConflictId(undefined)
  }

  const close = () => {
    endSession()
    focusTargetRef.current = { kind: 'element', element: triggerRef.current }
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

  /** Once a booking is saved or deleted, an older failure about it is out of date. */
  const clearNotice = (bookingId: string) =>
    setNotice((current) => (current?.bookingId === bookingId ? undefined : current))

  const dismissNotice = () => {
    setNotice(undefined)
    focusTargetRef.current = { kind: 'heading' }
  }

  const submit = async () => {
    if (panel.mode !== 'create' && panel.mode !== 'edit') return
    const { session, draft } = panel
    const editing = panel.mode === 'edit' ? panel.booking : undefined
    const editedId = editing?.id
    setSavingSession(session)
    const result = await save({ date, editing, draft })
    // Another form's save may have started meanwhile: only clear this one.
    setSavingSession((current) => (current === session ? undefined : current))
    if (editedId !== undefined && deletedIdsRef.current.has(editedId)) return
    const stillOpen = formRef.current.session === session
    if (result.kind !== 'saved' && !stillOpen) {
      setNotice({
        message: `Couldn't save ${describe(date, draft)}. ${saveFailureReason(result)}`,
        bookingId: editedId,
      })
      return
    }

    switch (result.kind) {
      case 'saved': {
        const { booking } = result
        announce(
          `Booking ${editedId === undefined ? 'created' : 'updated'}, ${formatTimeRange(booking.start, booking.end)}.`,
        )
        clearNotice(booking.id)
        if (stillOpen) {
          endSession()
          focusTargetRef.current = { kind: 'booking', id: booking.id }
        }
        break
      }
      case 'conflict':
        showAlert(session, { kind: 'conflict', conflictingBooking: result.conflictingBooking })
        setConflictId(result.conflictingBooking?.id)
        setFocusRequest((count) => count + 1)
        break
      case 'not-found':
      case 'forbidden':
        setPanel({
          mode: 'unavailable',
          reason: result.kind === 'not-found' ? 'deleted' : 'locked',
        })
        break
      case 'failed':
        showAlert(session, { kind: 'error', message: result.message })
        break
    }
  }

  // The list's copy, so the dialog follows a refetch (e.g. another client moved the booking).
  const bookingToDelete =
    deleting && (bookings?.find((item) => item.id === deleting.booking.id) ?? deleting.booking)

  const openDelete = (booking: Booking, trigger: HTMLElement) => {
    deleteTriggerRef.current = trigger
    deleteSessionRef.current += 1
    setDeleting({ session: deleteSessionRef.current, booking, pending: false })
  }

  const closeDelete = () => {
    if (!deleting) return
    deleteSessionRef.current += 1
    setDeleting(undefined)
    // The Delete button is gone if the booking ended meanwhile: focus its row instead.
    const trigger = deleteTriggerRef.current
    focusTargetRef.current = trigger?.isConnected
      ? { kind: 'element', element: trigger }
      : { kind: 'booking', id: deleting.booking.id }
  }

  const confirmDelete = async () => {
    if (!deleting || !bookingToDelete || deleting.pending) return
    const { session } = deleting
    const booking = bookingToDelete
    const updateDialog = (change: Partial<DeleteState>) =>
      setDeleting((current) => (current?.session === session ? { ...current, ...change } : current))

    // Picked before the list changes: focus moves to the next booking, else the previous one.
    const sorted = sortByStart(bookings ?? [])
    const index = sorted.findIndex((item) => item.id === booking.id)
    const neighbour = index === -1 ? undefined : (sorted[index + 1] ?? sorted[index - 1])

    updateDialog({ pending: true, alert: undefined })
    const result = await remove({ date, id: booking.id })
    const stillOpen = deleteSessionRef.current === session
    if (result.kind !== 'deleted' && !stillOpen) {
      // Deleted by another attempt: nothing failed for the user.
      if (deletedIdsRef.current.has(booking.id)) return
      const reason = result.kind === 'forbidden' ? DELETE_ENDED_MESSAGE : result.message
      setNotice({
        message: `Couldn't delete ${describe(date, booking)}. ${reason}`,
        bookingId: booking.id,
      })
      return
    }

    switch (result.kind) {
      case 'deleted': {
        announce(`Booking deleted, ${formatTimeRange(booking.start, booking.end)}.`)
        deletedIdsRef.current.add(booking.id)
        clearNotice(booking.id)
        const inPanel = formRef.current.bookingId === booking.id
        // If the dialog was closed early, focus moves only when it is on something that goes away:
        // the booking's row, or the panel (an aside or a dialog) that has it open.
        const focused = document.activeElement
        const losesFocus =
          findBookingRow(booking.id)?.contains(focused) ||
          (inPanel && focused?.closest('aside, dialog'))
        // A panel editing the deleted booking has nothing left to edit.
        if (inPanel) endSession()
        if (stillOpen) setDeleting(undefined)
        if (stillOpen || losesFocus) {
          focusTargetRef.current = neighbour
            ? { kind: 'booking', id: neighbour.id }
            : { kind: 'heading' }
        }
        break
      }
      case 'forbidden':
        updateDialog({ pending: false, alert: { kind: 'ended' } })
        break
      case 'failed':
        updateDialog({ pending: false, alert: { kind: 'error', message: result.message } })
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
      : !bookings
        ? "You can book once this day's bookings have loaded."
        : firstFreeSlot
          ? 'Pick a free slot in the agenda, or choose New booking.'
          : day === 'today'
            ? 'No free time left today.'
            : 'No free time left on this day.'

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Meeting room</h1>
        <DayNavigator date={date} today={today} onDateChange={changeDate} />
        {firstFreeSlot && (
          <button
            type="button"
            data-variant="primary"
            className={styles.newBooking}
            onClick={(event) => book(firstFreeSlot, event.currentTarget)}
          >
            New booking
          </button>
        )}
        {notice && (
          <div ref={noticeRef} className={styles.notice}>
            <p role="alert">{notice.message}</p>
            <button type="button" onClick={dismissNotice}>
              Dismiss
            </button>
          </div>
        )}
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
          onDelete={openDelete}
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
          messages={{ notice, announcement }}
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
      {deleting && bookingToDelete && (
        <DeleteDialog
          booking={bookingToDelete}
          now={now}
          pending={deleting.pending}
          alert={deleting.alert}
          messages={{ notice, announcement }}
          onConfirm={() => void confirmDelete()}
          onClose={closeDelete}
        />
      )}
      <p role="status" className="visually-hidden">
        <span key={announcement.id}>{announcement.text}</span>
      </p>
    </div>
  )
}

/** Drops a conflict alert that a fresh list shows is over. Without a fresh list, it stays. */
function withoutOldConflict(panel: PanelState, freshBookings: Booking[] | undefined): PanelState {
  if (panel.mode !== 'create' && panel.mode !== 'edit') return panel
  const conflictingBooking =
    panel.alert?.kind === 'conflict' ? panel.alert.conflictingBooking : undefined
  return !conflictingBooking ||
    !freshBookings ||
    isConflictCurrent(conflictingBooking, panel.draft, freshBookings)
    ? panel
    : { ...panel, alert: undefined }
}

/** Names a booking in a message that may show after the user moved to another day. */
function describe(date: DateKey, { start, end, title }: TimeRange & { title?: string }): string {
  return `${title?.trim() || 'Untitled'}, ${formatShortDate(date)}, ${formatTimeRange(start, end)}`
}

function saveFailureReason(result: Exclude<SaveResult, { kind: 'saved' }>): string {
  switch (result.kind) {
    case 'conflict':
      return 'Someone else has just booked this time.'
    case 'not-found':
      return UNAVAILABLE_MESSAGE.deleted
    case 'forbidden':
      return UNAVAILABLE_MESSAGE.locked
    case 'failed':
      return result.message
  }
}

function findBookingRow(id: string): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>('[data-booking-id]')].find(
    (element) => element.dataset.bookingId === id,
  )
}
