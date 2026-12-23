import { useEffect, useId, useRef, type FormEvent } from 'react'
import { TITLE_MAX_LENGTH } from '../../../domain/constants'
import { getEndOptions, getStartOptions, validateBooking } from '../../../domain/rules'
import { formatTimeRange } from '../../../domain/time'
import type { Booking, DateKey, IssueField, TimeOption } from '../../../domain/types'
import { changeStart, isTimeChanged, type Draft, type FormAlert } from '../panel'
import styles from './BookingForm.module.css'
import { cx } from './classNames'

type BookingFormProps = {
  mode: 'create' | 'edit'
  date: DateKey
  now: Date
  bookings: readonly Booking[]
  /** The booking being edited, as it was when the form opened. */
  editing?: Booking
  draft: Draft
  submitted: boolean
  alert?: FormAlert
  pending: boolean
  /** Changes when the start field should get focus (opening the form, a 409). */
  focusRequest: number
  onDraftChange: (draft: Draft) => void
  onShowErrors: () => void
  onSubmit: () => void
  onCancel: () => void
}

export function BookingForm({
  mode,
  date,
  now,
  bookings,
  editing,
  draft,
  submitted,
  alert,
  pending,
  focusRequest,
  onDraftChange,
  onShowErrors,
  onSubmit,
  onCancel,
}: BookingFormProps) {
  const id = useId()
  const ids = {
    start: `${id}-start`,
    end: `${id}-end`,
    title: `${id}-title`,
    counter: `${id}-counter`,
    error: (field: string) => `${id}-${field}-error`,
  }
  const startRef = useRef<HTMLSelectElement>(null)
  const endRef = useRef<HTMLSelectElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)

  // Also runs on mount, so focus returns to the form after it moves between the panel and the
  // dialog (crossing the breakpoint).
  useEffect(() => {
    startRef.current?.focus()
  }, [focusRequest])

  // Server data only changes how options are displayed; the draft stays the user's.
  const editingId = editing?.id
  const context = { date, bookings, editingId }
  const startOptions = getStartOptions({ ...context, now, selected: draft.start })
  const endOptions = getEndOptions({ ...context, start: draft.start, selected: draft.end })
  // An untouched time isn't sent, so it isn't checked either: another client may have moved the
  // booking, and its old time may be taken or past. The server still validates the result.
  const checkTime = !editing || isTimeChanged(editing, draft)
  const issues = validateBooking(
    { date, start: draft.start, end: draft.end, title: draft.title },
    { bookings, now, editingId },
  ).filter((issue) => checkTime || issue.field === 'title')

  // A selection that became unavailable (time passed, or a refetch showed it taken) is reported
  // at once; other errors wait for the first submit.
  const showsUnavailable =
    !isAvailable(startOptions, draft.start) || !isAvailable(endOptions, draft.end)
  const selectionTaken = checkTime && showsUnavailable
  const errorFor = (...fields: IssueField[]): string | undefined =>
    submitted || selectionTaken
      ? issues.find((issue) => fields.includes(issue.field))?.message
      : undefined
  const errors = {
    start: errorFor('start'),
    end: errorFor('end'),
    // Range problems (order, duration, overlap) belong to both selects.
    time: errorFor('time', 'date'),
    title: errorFor('title'),
  }

  const describedBy = (...entries: Array<[string, string | undefined]>) =>
    entries
      .filter(([, error]) => error)
      .map(([field]) => ids.error(field))
      .join(' ') || undefined

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (pending) return
    if (issues.length > 0) {
      onShowErrors()
      const fields = new Set(issues.map((issue) => issue.field))
      const first =
        fields.has('start') || fields.has('time') || fields.has('date')
          ? startRef
          : fields.has('end')
            ? endRef
            : titleRef
      first.current?.focus()
      return
    }
    onSubmit()
  }

  return (
    <form className={styles.form} noValidate onSubmit={handleSubmit}>
      {alert && (
        <div role="alert" className={styles.alert}>
          {alertMessage(alert)}
        </div>
      )}

      <fieldset className={styles.time}>
        <legend className="visually-hidden">Time</legend>
        <div className={cx(styles.timeFields, showsUnavailable && styles.stacked)}>
          <div className={styles.field}>
            <label htmlFor={ids.start}>Start</label>
            <select
              id={ids.start}
              ref={startRef}
              value={draft.start}
              // Locked while saving, so a change can't be lost when the save closes the form.
              disabled={pending}
              aria-invalid={Boolean(errors.start || errors.time) || undefined}
              aria-describedby={describedBy(['start', errors.start], ['time', errors.time])}
              onChange={(event) => onDraftChange(changeStart(draft, event.target.value, context))}
            >
              <TimeOptions options={startOptions} selected={draft.start} />
            </select>
            {errors.start && <FieldError id={ids.error('start')} message={errors.start} />}
          </div>
          <div className={styles.field}>
            <label htmlFor={ids.end}>End</label>
            <select
              id={ids.end}
              ref={endRef}
              value={draft.end}
              disabled={pending}
              aria-invalid={Boolean(errors.end || errors.time) || undefined}
              aria-describedby={describedBy(['end', errors.end], ['time', errors.time])}
              onChange={(event) => onDraftChange({ ...draft, end: event.target.value })}
            >
              <TimeOptions options={endOptions} selected={draft.end} />
            </select>
            {errors.end && <FieldError id={ids.error('end')} message={errors.end} />}
          </div>
        </div>
        {errors.time && <FieldError id={ids.error('time')} message={errors.time} />}
      </fieldset>

      <div className={styles.field}>
        <label htmlFor={ids.title}>Title (optional)</label>
        <input
          id={ids.title}
          ref={titleRef}
          type="text"
          maxLength={TITLE_MAX_LENGTH}
          value={draft.title}
          readOnly={pending}
          aria-invalid={Boolean(errors.title) || undefined}
          aria-describedby={cx(ids.counter, errors.title && ids.error('title'))}
          onChange={(event) => onDraftChange({ ...draft, title: event.target.value })}
        />
        <p id={ids.counter} className={styles.hint}>
          <span className={styles.count}>
            {draft.title.length}/{TITLE_MAX_LENGTH}
          </span>{' '}
          characters
        </p>
        {errors.title && <FieldError id={ids.error('title')} message={errors.title} />}
      </div>

      <div className={styles.actions}>
        {/* aria-disabled keeps focus on the button while saving; the handler ignores clicks. */}
        <button type="submit" data-variant="primary" aria-disabled={pending}>
          {pending ? 'Saving…' : mode === 'edit' ? 'Save changes' : 'Create booking'}
        </button>
        {/* Closing doesn't stop a save that was already sent. */}
        <button type="button" onClick={onCancel}>
          {pending ? 'Close' : 'Cancel'}
        </button>
      </div>
    </form>
  )
}

function isAvailable(options: TimeOption[], value: string): boolean {
  return options.find((option) => option.value === value)?.available ?? false
}

/** Unavailable options are disabled, except the current selection, which is labelled instead. */
function TimeOptions({ options, selected }: { options: TimeOption[]; selected: string }) {
  return options.map((option) => (
    <option
      key={option.value}
      value={option.value}
      disabled={!option.available && option.value !== selected}
    >
      {option.available || option.value !== selected
        ? option.value
        : `${option.value} (unavailable)`}
    </option>
  ))
}

function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} className={styles.error}>
      <span aria-hidden="true">⚠ </span>
      {message}
    </p>
  )
}

function alertMessage(alert: FormAlert): string {
  if (alert.kind === 'error') return alert.message
  const booking = alert.conflictingBooking
  if (!booking) return 'Someone just booked this time. Choose another time.'
  const title = booking.title ? ` ('${booking.title}')` : ''
  return `Someone just booked ${formatTimeRange(booking.start, booking.end)}${title}. Choose another time.`
}
