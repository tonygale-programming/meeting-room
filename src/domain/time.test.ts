import { describe, expect, it } from 'vitest'
import {
  addDays,
  getDayStatus,
  isValidDateKey,
  isValidTime,
  minutesOfDay,
  minutesToTime,
  parseDateKey,
  timeToMinutes,
  toDateKey,
} from './time'

describe('isValidTime', () => {
  it.each(['00:00', '09:00', '17:30', '23:59'])('accepts %s', (value) => {
    expect(isValidTime(value)).toBe(true)
  })

  it.each(['', '9:00', '24:00', '10:60', '10:5', '10-00', ' 10:00', '10:00:00'])(
    'rejects "%s"',
    (value) => {
      expect(isValidTime(value)).toBe(false)
    },
  )
})

describe('timeToMinutes / minutesToTime', () => {
  it('converts both ways', () => {
    expect(timeToMinutes('00:00')).toBe(0)
    expect(timeToMinutes('09:15')).toBe(555)
    expect(timeToMinutes('18:00')).toBe(1080)
    expect(minutesToTime(0)).toBe('00:00')
    expect(minutesToTime(555)).toBe('09:15')
    expect(minutesToTime(1439)).toBe('23:59')
  })

  it('throws on malformed input', () => {
    expect(() => timeToMinutes('9:00')).toThrow('Invalid time "9:00"')
    expect(() => minutesToTime(-1)).toThrow(RangeError)
    expect(() => minutesToTime(1440)).toThrow(RangeError)
    expect(() => minutesToTime(10.5)).toThrow(RangeError)
  })
})

describe('isValidDateKey', () => {
  it.each(['2026-12-21', '2024-02-29', '2026-01-01'])('accepts %s', (value) => {
    expect(isValidDateKey(value)).toBe(true)
  })

  it.each(['', '2026-2-1', '2026-13-01', '2026-02-30', '2025-02-29', '21-12-2026', '2026/12/21'])(
    'rejects "%s"',
    (value) => {
      expect(isValidDateKey(value)).toBe(false)
    },
  )
})

describe('toDateKey', () => {
  // Near midnight toISOString() would give the neighbouring day in any non-UTC timezone.
  it('uses the local date just after midnight', () => {
    expect(toDateKey(new Date(2026, 11, 21, 0, 30))).toBe('2026-12-21')
  })

  it('uses the local date just before midnight', () => {
    expect(toDateKey(new Date(2026, 11, 21, 23, 30))).toBe('2026-12-21')
  })

  it('pads month and day', () => {
    expect(toDateKey(new Date(2026, 0, 5))).toBe('2026-01-05')
  })
})

describe('parseDateKey', () => {
  it('returns local midnight', () => {
    const date = parseDateKey('2026-12-21')
    expect([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours()]).toEqual([
      2026, 11, 21, 0,
    ])
  })

  it('throws on invalid input', () => {
    expect(() => parseDateKey('2026-02-30')).toThrow('Invalid date "2026-02-30"')
  })
})

describe('addDays', () => {
  it('crosses month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDays('2026-12-21', 0)).toBe('2026-12-21')
  })
})

describe('minutesOfDay', () => {
  it('includes seconds as a fraction', () => {
    expect(minutesOfDay(new Date(2026, 11, 21, 10, 0, 0))).toBe(600)
    expect(minutesOfDay(new Date(2026, 11, 21, 10, 0, 30))).toBe(600.5)
  })
})

describe('getDayStatus', () => {
  const now = new Date(2026, 11, 21, 12, 0)

  it('classifies dates relative to now', () => {
    expect(getDayStatus('2026-12-20', now)).toBe('past')
    expect(getDayStatus('2026-12-21', now)).toBe('today')
    expect(getDayStatus('2026-12-22', now)).toBe('future')
    expect(getDayStatus('2025-12-31', now)).toBe('past')
  })
})
