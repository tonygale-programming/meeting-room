import type { DateKey, DayStatus, TimeOfDay } from './types'

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/
const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const MINUTES_PER_DAY = 24 * 60

const pad2 = (value: number): string => String(value).padStart(2, '0')

export function isValidTime(value: string): boolean {
  return TIME_PATTERN.test(value)
}

/** `HH:mm` → minutes since midnight. Throws on malformed input; call `isValidTime` first for untrusted values. */
export function timeToMinutes(time: TimeOfDay): number {
  const match = TIME_PATTERN.exec(time)
  if (!match) {
    throw new Error(`Invalid time "${time}", expected HH:mm`)
  }
  return Number(match[1]) * 60 + Number(match[2])
}

/** Minutes since midnight → `HH:mm`. */
export function minutesToTime(minutes: number): TimeOfDay {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes >= MINUTES_PER_DAY) {
    throw new RangeError(`Minutes out of range: ${minutes}`)
  }
  return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`
}

export function formatTimeRange(start: TimeOfDay, end: TimeOfDay): string {
  return `${start}–${end}`
}

/** True for a well-formed `YYYY-MM-DD` that exists in the calendar (rejects 2026-02-30). */
export function isValidDateKey(value: string): boolean {
  const match = DATE_KEY_PATTERN.exec(value)
  if (!match) {
    return false
  }
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

/**
 * Local calendar date of `date`.
 * Never use `toISOString()` for this: it converts to UTC and gives the wrong day near midnight.
 */
export function toDateKey(date: Date): DateKey {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

/** `YYYY-MM-DD` → local midnight of that day. Throws on invalid input. */
export function parseDateKey(dateKey: DateKey): Date {
  if (!isValidDateKey(dateKey)) {
    throw new Error(`Invalid date "${dateKey}", expected YYYY-MM-DD`)
  }
  const [year, month, day] = dateKey.split('-').map(Number) as [number, number, number]
  return new Date(year, month - 1, day)
}

export function addDays(dateKey: DateKey, days: number): DateKey {
  const date = parseDateKey(dateKey)
  date.setDate(date.getDate() + days)
  return toDateKey(date)
}

/** Exact local time of day in minutes, including fractions (10:00:30 → 600.5). */
export function minutesOfDay(date: Date): number {
  return (
    date.getHours() * 60 +
    date.getMinutes() +
    date.getSeconds() / 60 +
    date.getMilliseconds() / 60_000
  )
}

export function getDayStatus(dateKey: DateKey, now: Date): DayStatus {
  const today = toDateKey(now)
  // Lexicographic order matches chronological order for YYYY-MM-DD.
  if (dateKey < today) return 'past'
  if (dateKey > today) return 'future'
  return 'today'
}
