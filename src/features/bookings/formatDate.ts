import { parseDateKey } from '../../domain/time'
import type { DateKey } from '../../domain/types'

const longDate = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

const shortDate = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
})

/** "Tuesday, 10 March 2026" */
export const formatLongDate = (date: DateKey): string => longDate.format(parseDateKey(date))

/** "Tue 10 Mar" */
export const formatShortDate = (date: DateKey): string => shortDate.format(parseDateKey(date))
