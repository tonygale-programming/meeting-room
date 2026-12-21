import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Booking } from '../domain/types'
import { createLocalStorageStore, createMemoryStore } from './store'

const booking = (id: string, start: string, end: string, date = '2026-12-21'): Booking => ({
  id,
  date,
  start,
  end,
})

describe('createMemoryStore', () => {
  it('lists the bookings of a date sorted by start', () => {
    const store = createMemoryStore([
      booking('b', '13:00', '14:00'),
      booking('x', '09:00', '10:00', '2026-12-22'),
      booking('a', '09:00', '10:00'),
    ])
    expect(store.list('2026-12-21').map((b) => b.id)).toEqual(['a', 'b'])
  })

  it('inserts, replaces, removes and resets', () => {
    const store = createMemoryStore()

    store.save(booking('a', '09:00', '10:00'))
    store.save({ ...booking('a', '09:00', '10:00'), title: 'Renamed' })
    expect(store.get('a')?.title).toBe('Renamed')
    expect(store.list('2026-12-21')).toHaveLength(1)

    expect(store.remove('a')).toBe(true)
    expect(store.remove('a')).toBe(false)

    store.reset([booking('b', '11:00', '12:00')])
    expect(store.list('2026-12-21').map((b) => b.id)).toEqual(['b'])
  })
})

describe('createLocalStorageStore', () => {
  const KEY = 'test:bookings'

  beforeEach(() => {
    localStorage.clear()
  })

  it('seeds an empty storage once and persists it', () => {
    const seed = vi.fn<() => Booking[]>(() => [booking('seeded', '09:00', '10:00')])
    const store = createLocalStorageStore({ key: KEY, seed })

    expect(store.list('2026-12-21').map((b) => b.id)).toEqual(['seeded'])
    expect(store.get('seeded')).toBeDefined()
    expect(seed).toHaveBeenCalledTimes(1)
    expect(JSON.parse(localStorage.getItem(KEY) ?? 'null')).toHaveLength(1)
  })

  it('shares data between instances, like two browser tabs', () => {
    const seed = () => []
    const tabA = createLocalStorageStore({ key: KEY, seed })
    const tabB = createLocalStorageStore({ key: KEY, seed })

    tabA.save(booking('a', '09:00', '10:00'))

    expect(tabB.get('a')).toEqual(booking('a', '09:00', '10:00'))
  })

  it.each([
    ['corrupted JSON', '{not json'],
    ['a wrong shape', JSON.stringify([{ id: 1 }])],
    ['a non-array', JSON.stringify({ bookings: [] })],
    [
      'a row with the right types but a bad time format',
      JSON.stringify([{ id: 'x', date: '2026-12-21', start: '9:00', end: '10:00' }]),
    ],
  ])('replaces %s with seed data', (_, stored) => {
    localStorage.setItem(KEY, stored)
    const store = createLocalStorageStore({
      key: KEY,
      seed: () => [booking('seeded', '09:00', '10:00')],
    })

    expect(store.list('2026-12-21').map((b) => b.id)).toEqual(['seeded'])
  })
})
