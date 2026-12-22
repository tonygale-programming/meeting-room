import { describe, expect, it } from 'vitest'
import type { Booking } from '../../domain/types'
import { changedFields, changeStart, draftFromBooking, draftFromSlot } from './panel'

const DATE = '2026-03-11'
const booking = (id: string, start: string, end: string): Booking => ({
  id,
  date: DATE,
  start,
  end,
})

describe('draftFromSlot', () => {
  it('pre-fills one hour from the slot start', () => {
    expect(draftFromSlot({ start: '09:30', end: '12:00' })).toEqual({
      start: '09:30',
      end: '10:30',
      title: '',
    })
  })

  it('caps the end at the slot end and keeps a given title', () => {
    expect(draftFromSlot({ start: '17:15', end: '18:00' }, 'Retro')).toEqual({
      start: '17:15',
      end: '18:00',
      title: 'Retro',
    })
  })
})

describe('changedFields', () => {
  const planning: Booking = { ...booking('p', '14:00', '15:00'), title: 'Planning' }
  const draft = draftFromBooking(planning)

  it('is empty when nothing changed, ignoring spaces around the title', () => {
    expect(changedFields(planning, { ...draft, title: ' Planning ' })).toEqual({})
    expect(changedFields(booking('p', '14:00', '15:00'), { ...draft, title: '' })).toEqual({})
  })

  it('leaves out the time when only the title changed', () => {
    expect(changedFields(planning, { ...draft, title: 'Roadmap' })).toEqual({ title: 'Roadmap' })
    expect(changedFields(planning, { ...draft, title: ' ' })).toEqual({ title: '' })
  })

  it('sends start and end together when either changed, without the title', () => {
    expect(changedFields(planning, { ...draft, end: '15:30' })).toEqual({
      start: '14:00',
      end: '15:30',
    })
  })
})

describe('changeStart', () => {
  const bookings = [booking('a', '12:00', '13:00')]
  const context = { date: DATE, bookings }
  const draft = { start: '09:00', end: '10:00', title: 'Retro' }

  it('keeps the duration when that end is available', () => {
    expect(changeStart(draft, '10:15', context)).toEqual({
      start: '10:15',
      end: '11:15',
      title: 'Retro',
    })
  })

  it('moves the end to the first available one when the duration no longer fits', () => {
    // 11:30–12:30 would overlap the 12:00 booking; 12:00 is the first available end.
    expect(changeStart(draft, '11:30', context)).toMatchObject({ start: '11:30', end: '12:00' })
  })

  it('keeps an off-grid duration', () => {
    // A 50-minute booking moved to 14:15 ends at 15:05, which is not on the grid.
    const clientCall = { start: '13:10', end: '14:00', title: '' }
    const context = { date: DATE, bookings: [booking('c', '13:10', '14:00')], editingId: 'c' }
    expect(changeStart(clientCall, '14:15', context)).toMatchObject({
      start: '14:15',
      end: '15:05',
    })
  })

  it('ignores the edited booking itself', () => {
    const edited = { start: '12:00', end: '13:00', title: '' }
    expect(changeStart(edited, '12:15', { ...context, editingId: 'a' })).toMatchObject({
      start: '12:15',
      end: '13:15',
    })
  })
})
