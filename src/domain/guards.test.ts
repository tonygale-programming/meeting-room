import { describe, expect, it } from 'vitest'
import { isBooking, isRecord } from './guards'

const valid = { id: 'a', date: '2026-12-21', start: '09:00', end: '10:00' }

describe('isRecord', () => {
  it.each([null, [], 'text', 1, undefined])('rejects %j', (value) => {
    expect(isRecord(value)).toBe(false)
  })

  it('accepts a plain object', () => {
    expect(isRecord({})).toBe(true)
  })
})

describe('isBooking', () => {
  it('accepts a booking with or without a title', () => {
    expect(isBooking(valid)).toBe(true)
    expect(isBooking({ ...valid, title: 'Sync' })).toBe(true)
  })

  it.each([
    ['a missing id', { ...valid, id: undefined }],
    ['an empty id', { ...valid, id: '' }],
    ['a numeric id', { ...valid, id: 1 }],
    ['an empty date', { ...valid, date: '' }],
    ['a malformed date', { ...valid, date: '21.12.2026' }],
    ['an impossible date', { ...valid, date: '2027-02-30' }],
    ['an unpadded start', { ...valid, start: '9:00' }],
    ['an empty start', { ...valid, start: '' }],
    ['an impossible end', { ...valid, end: '25:00' }],
    ['a numeric title', { ...valid, title: 1 }],
  ])('rejects %s', (_, value) => {
    expect(isBooking(value)).toBe(false)
  })
})
