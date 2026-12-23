import { describe, expect, it } from 'vitest'
import {
  findConflict,
  getBookingPermissions,
  getBookingStatus,
  getEndOptions,
  getFreeSlots,
  getStartOptions,
  normalizeTitle,
  rangesOverlap,
  sortByStart,
  validateBooking,
} from './rules'
import { minutesToTime, timeToMinutes } from './time'
import { MAX_DURATION_MINUTES } from './constants'
import type { Booking, BookingInput, TimeOption } from './types'

const TODAY = '2026-12-21'
const YESTERDAY = '2026-12-20'
const TOMORROW = '2026-12-22'

/** A moment on TODAY in local time. */
const at = (hours: number, minutes = 0, seconds = 0) =>
  new Date(2026, 11, 21, hours, minutes, seconds)

/** Early morning: every working-hours slot today is still in the future. */
const EARLY = at(7, 0)

const booking = (
  id: string,
  start: string,
  end: string,
  date = TODAY,
  title?: string,
): Booking => ({
  id,
  date,
  start,
  end,
  ...(title === undefined ? {} : { title }),
})

const input = (start: string, end: string, date = TODAY, title?: string): BookingInput => ({
  date,
  start,
  end,
  ...(title === undefined ? {} : { title }),
})

const codes = (issues: ReturnType<typeof validateBooking>) => issues.map((issue) => issue.code)

const valuesWhere = (options: TimeOption[], available: boolean) =>
  options.filter((option) => option.available === available).map((option) => option.value)

describe('rangesOverlap', () => {
  it('treats touching ranges as non-overlapping', () => {
    expect(rangesOverlap({ start: '10:00', end: '11:00' }, { start: '11:00', end: '12:00' })).toBe(
      false,
    )
    expect(rangesOverlap({ start: '11:00', end: '12:00' }, { start: '10:00', end: '11:00' })).toBe(
      false,
    )
  })

  it('detects partial overlap, containment and identical ranges', () => {
    expect(rangesOverlap({ start: '10:00', end: '11:00' }, { start: '10:30', end: '11:30' })).toBe(
      true,
    )
    expect(rangesOverlap({ start: '10:00', end: '12:00' }, { start: '10:30', end: '11:00' })).toBe(
      true,
    )
    expect(rangesOverlap({ start: '10:30', end: '11:00' }, { start: '10:00', end: '12:00' })).toBe(
      true,
    )
    expect(rangesOverlap({ start: '10:00', end: '11:00' }, { start: '10:00', end: '11:00' })).toBe(
      true,
    )
  })
})

describe('findConflict', () => {
  const bookings = [booking('a', '10:00', '11:00'), booking('b', '10:00', '11:00', TOMORROW)]

  it('ignores bookings on other dates', () => {
    expect(findConflict({ date: TOMORROW, start: '12:00', end: '13:00' }, bookings)).toBeUndefined()
    expect(findConflict({ date: TOMORROW, start: '10:30', end: '11:30' }, bookings)?.id).toBe('b')
  })

  it('skips the excluded booking', () => {
    expect(
      findConflict({ date: TODAY, start: '10:00', end: '11:00' }, bookings, 'a'),
    ).toBeUndefined()
  })
})

describe('validateBooking', () => {
  const validate = (
    value: BookingInput,
    bookings: Booking[] = [],
    now = EARLY,
    editingId?: string,
  ) => validateBooking(value, { bookings, now, editingId })

  it('accepts a valid booking', () => {
    expect(validate(input('10:00', '11:00'))).toEqual([])
  })

  describe('format', () => {
    it('reports every malformed field and skips the other rules', () => {
      const issues = validate({ date: '2026-02-30', start: '', end: '25:00' })
      expect(issues.map(({ code, field }) => [code, field])).toEqual([
        ['INVALID_DATE', 'date'],
        ['INVALID_TIME', 'start'],
        ['INVALID_TIME', 'end'],
      ])
    })
  })

  describe('rule 1: working hours', () => {
    it('accepts the first and last possible slots', () => {
      expect(validate(input('09:00', '09:30'))).toEqual([])
      expect(validate(input('17:30', '18:00'))).toEqual([])
    })

    const startMessage = 'Start must be between 09:00 and 17:30.'
    const endMessage = 'End must be between 09:30 and 18:00.'

    it('rejects a start before 09:00', () => {
      expect(validate(input('08:45', '09:30'))).toEqual([
        { code: 'OUTSIDE_WORKING_HOURS', field: 'start', message: startMessage },
      ])
    })

    it('rejects a start at or after 18:00 with the same message', () => {
      expect(validate(input('18:00', '18:30'))).toEqual([
        { code: 'OUTSIDE_WORKING_HOURS', field: 'start', message: startMessage },
        { code: 'OUTSIDE_WORKING_HOURS', field: 'end', message: endMessage },
      ])
    })

    it('rejects an end after 18:00', () => {
      expect(validate(input('17:30', '18:15'))).toEqual([
        { code: 'OUTSIDE_WORKING_HOURS', field: 'end', message: endMessage },
      ])
    })

    it('rejects an end before working hours with a message that fits that case', () => {
      expect(validate(input('08:00', '08:30'))).toEqual([
        { code: 'OUTSIDE_WORKING_HOURS', field: 'start', message: startMessage },
        { code: 'OUTSIDE_WORKING_HOURS', field: 'end', message: endMessage },
      ])
    })
  })

  describe('rule 2: start < end', () => {
    it.each([
      ['10:00', '10:00'],
      ['11:00', '10:00'],
    ])('rejects %s–%s', (start, end) => {
      expect(validate(input(start, end))).toMatchObject([
        { code: 'END_NOT_AFTER_START', field: 'time' },
      ])
    })
  })

  describe('rules 3–4: duration', () => {
    it('accepts exactly 30 minutes and exactly 2 hours', () => {
      expect(validate(input('10:00', '10:30'))).toEqual([])
      expect(validate(input('10:00', '12:00'))).toEqual([])
    })

    it('rejects less than 30 minutes', () => {
      expect(codes(validate(input('10:00', '10:29')))).toEqual(['TOO_SHORT'])
    })

    it('rejects more than 2 hours', () => {
      expect(codes(validate(input('10:00', '12:01')))).toEqual(['TOO_LONG'])
    })

    it('accepts off-grid times: the step is a UI choice, not a rule', () => {
      expect(validate(input('10:10', '10:47'))).toEqual([])
    })
  })

  describe('rule 5: no overlap', () => {
    const existing = [booking('a', '10:00', '11:00', TODAY, 'Standup')]

    it('allows bookings that touch an existing one', () => {
      expect(validate(input('09:00', '10:00'), existing)).toEqual([])
      expect(validate(input('11:00', '12:00'), existing)).toEqual([])
    })

    it.each([
      ['09:30', '10:30'],
      ['10:30', '11:30'],
      ['10:15', '10:45'],
      ['09:30', '11:30'],
      ['10:00', '11:00'],
    ])('rejects %s–%s and names the conflicting booking', (start, end) => {
      expect(validate(input(start, end), existing)).toEqual([
        {
          code: 'OVERLAP',
          field: 'time',
          message: 'Overlaps with an existing booking 10:00–11:00 (Standup).',
          conflictingBooking: existing[0],
        },
      ])
    })

    it('ignores bookings on other dates', () => {
      expect(validate(input('10:00', '11:00', TOMORROW), existing)).toEqual([])
    })
  })

  describe('rule 6: no past time', () => {
    it('rejects past dates', () => {
      expect(validate(input('10:00', '11:00', YESTERDAY), [], at(8))).toMatchObject([
        { code: 'PAST_DATE', field: 'date' },
      ])
    })

    it('rejects a start earlier than now today', () => {
      expect(validate(input('10:00', '11:00'), [], at(10, 7))).toMatchObject([
        { code: 'PAST_TIME', field: 'start' },
      ])
    })

    it('accepts a start in the next minute, a second before it begins', () => {
      expect(validate(input('10:00', '11:00'), [], at(9, 59, 59))).toEqual([])
    })

    it('rejects a start as soon as its minute begins (minute precision)', () => {
      expect(codes(validate(input('10:00', '11:00'), [], at(10, 0, 0)))).toEqual(['PAST_TIME'])
    })

    it('rejects a start a few seconds in the past', () => {
      expect(codes(validate(input('10:00', '11:00'), [], at(10, 0, 30)))).toEqual(['PAST_TIME'])
    })

    it('accepts any working time on a future date', () => {
      expect(validate(input('09:00', '10:00', TOMORROW), [], at(17, 59))).toEqual([])
    })
  })

  describe('rule 7: editing does not conflict with itself', () => {
    const existing = [booking('a', '10:00', '11:00'), booking('b', '12:00', '13:00')]

    it('allows saving the same time', () => {
      expect(validate(input('10:00', '11:00'), existing, EARLY, 'a')).toEqual([])
    })

    it('allows moving within its own slot', () => {
      expect(validate(input('10:30', '11:30'), existing, EARLY, 'a')).toEqual([])
    })

    it('still reports overlap with other bookings', () => {
      const issues = validate(input('11:30', '12:30'), existing, EARLY, 'a')
      expect(issues).toMatchObject([{ code: 'OVERLAP', conflictingBooking: { id: 'b' } }])
    })
  })

  describe('title', () => {
    it('accepts 100 characters after trimming', () => {
      expect(validate(input('10:00', '11:00', TODAY, `  ${'a'.repeat(100)}  `))).toEqual([])
    })

    it('rejects 101 characters', () => {
      expect(validate(input('10:00', '11:00', TODAY, 'a'.repeat(101)))).toMatchObject([
        { code: 'TITLE_TOO_LONG', field: 'title' },
      ])
    })

    it('is reported together with format errors', () => {
      expect(codes(validate({ date: TODAY, start: '', end: '', title: 'a'.repeat(101) }))).toEqual([
        'TITLE_TOO_LONG',
        'INVALID_TIME',
        'INVALID_TIME',
      ])
    })
  })

  it('reports independent problems together', () => {
    expect(codes(validate(input('08:00', '08:10', YESTERDAY), [], at(9)))).toEqual([
      'OUTSIDE_WORKING_HOURS',
      'OUTSIDE_WORKING_HOURS',
      'TOO_SHORT',
      'PAST_DATE',
    ])
  })
})

describe('normalizeTitle', () => {
  it('trims and drops blank titles', () => {
    expect(normalizeTitle('  Sync  ')).toBe('Sync')
    expect(normalizeTitle('   ')).toBeUndefined()
    expect(normalizeTitle(undefined)).toBeUndefined()
  })
})

describe('getStartOptions', () => {
  it('offers every 15-minute start from 09:00 to 17:30 on a free future day', () => {
    const options = getStartOptions({ date: TOMORROW, bookings: [], now: EARLY })
    expect(options).toHaveLength(35)
    expect(options[0]).toEqual({ value: '09:00', available: true })
    expect(options.at(-1)).toEqual({ value: '17:30', available: true })
    expect(options.every((option) => option.available)).toBe(true)
  })

  it('marks past starts unavailable today', () => {
    const options = getStartOptions({ date: TODAY, bookings: [], now: at(10, 7) })
    expect(valuesWhere(options, false).at(-1)).toBe('10:00')
    expect(valuesWhere(options, true)[0]).toBe('10:15')
  })

  it('marks everything unavailable on a past date', () => {
    const options = getStartOptions({ date: YESTERDAY, bookings: [], now: EARLY })
    expect(options.some((option) => option.available)).toBe(false)
  })

  // '2027-02-30' sorts after today as a string, so a naive check would treat it as a future date.
  it.each(['2027-02-30', '', 'not-a-date'])(
    'marks everything unavailable on an invalid date "%s" but keeps the selection',
    (date) => {
      const options = getStartOptions({ date, bookings: [], now: EARLY, selected: '10:10' })
      expect(options.some((option) => option.available)).toBe(false)
      expect(options.map((option) => option.value)).toContain('10:10')
    },
  )

  it('marks starts unavailable when even the shortest booking would overlap', () => {
    const options = getStartOptions({
      date: TODAY,
      bookings: [booking('a', '10:00', '11:00')],
      now: EARLY,
    })
    const unavailable = valuesWhere(options, false)
    expect(unavailable).toEqual(['09:45', '10:00', '10:15', '10:30', '10:45'])
  })

  it('does not block starts with the booking being edited', () => {
    const options = getStartOptions({
      date: TODAY,
      bookings: [booking('a', '10:00', '11:00')],
      now: EARLY,
      editingId: 'a',
    })
    expect(options.every((option) => option.available)).toBe(true)
  })

  it('keeps a selected start that became unavailable', () => {
    const options = getStartOptions({
      date: TODAY,
      bookings: [booking('x', '10:00', '11:00')],
      now: EARLY,
      selected: '10:00',
    })
    expect(options.find((option) => option.value === '10:00')).toEqual({
      value: '10:00',
      available: false,
    })
  })

  it('inserts an off-grid selected start in order', () => {
    const options = getStartOptions({ date: TOMORROW, bookings: [], now: EARLY, selected: '10:10' })
    const values = options.map((option) => option.value)
    expect(values.slice(values.indexOf('10:00'), values.indexOf('10:00') + 3)).toEqual([
      '10:00',
      '10:10',
      '10:15',
    ])
    expect(options).toHaveLength(36)
  })

  it('ignores an empty selection', () => {
    expect(
      getStartOptions({ date: TOMORROW, bookings: [], now: EARLY, selected: '' }),
    ).toHaveLength(35)
  })
})

describe('getEndOptions', () => {
  it('offers ends from start + 30 min to start + 2 h', () => {
    const options = getEndOptions({ date: TOMORROW, start: '10:00', bookings: [] })
    expect(options.map((option) => option.value)).toEqual([
      '10:30',
      '10:45',
      '11:00',
      '11:15',
      '11:30',
      '11:45',
      '12:00',
    ])
    expect(options.every((option) => option.available)).toBe(true)
  })

  it('stops at the end of the working day', () => {
    const options = getEndOptions({ date: TOMORROW, start: '17:00', bookings: [] })
    expect(options.map((option) => option.value)).toEqual(['17:30', '17:45', '18:00'])
  })

  it('marks ends that would overlap the next booking unavailable, but allows touching it', () => {
    const options = getEndOptions({
      date: TOMORROW,
      start: '10:00',
      bookings: [booking('a', '11:00', '12:00', TOMORROW)],
    })
    expect(valuesWhere(options, true)).toEqual(['10:30', '10:45', '11:00'])
  })

  it('does not block ends with the booking being edited', () => {
    const options = getEndOptions({
      date: TOMORROW,
      start: '10:00',
      bookings: [booking('a', '10:00', '11:00', TOMORROW)],
      editingId: 'a',
    })
    expect(options.every((option) => option.available)).toBe(true)
  })

  it('keeps a selected end outside the allowed range, marked unavailable', () => {
    const options = getEndOptions({
      date: TOMORROW,
      start: '10:00',
      bookings: [],
      selected: '13:00',
    })
    expect(options.at(-1)).toEqual({ value: '13:00', available: false })
  })

  it('offers only the selected value when there is no valid start', () => {
    expect(getEndOptions({ date: TOMORROW, start: '', bookings: [], selected: '11:00' })).toEqual([
      { value: '11:00', available: false },
    ])
    expect(getEndOptions({ date: TOMORROW, start: '', bookings: [] })).toEqual([])
  })

  it.each(['2027-02-30', ''])('marks everything unavailable on an invalid date "%s"', (date) => {
    const options = getEndOptions({ date, start: '10:00', bookings: [], selected: '11:00' })
    expect(options.length).toBeGreaterThan(0)
    expect(options.some((option) => option.available)).toBe(false)
  })

  describe('off-grid bookings', () => {
    it('offers the start of the next booking as an end', () => {
      const bookings = [
        booking('a', '09:00', '10:10', TOMORROW),
        booking('b', '10:40', '11:30', TOMORROW),
      ]
      const options = getEndOptions({ date: TOMORROW, start: '10:10', bookings })
      expect(valuesWhere(options, true)).toEqual(['10:40'])
    })

    it('keeps exact 30-minute and 2-hour ends for an off-grid start', () => {
      const bookings = [
        booking('a', '09:00', '10:10', TOMORROW),
        booking('b', '13:00', '14:00', TOMORROW),
      ]
      const options = getEndOptions({ date: TOMORROW, start: '10:10', bookings })
      expect(options.map((option) => option.value)).toEqual([
        '10:40',
        '10:45',
        '11:00',
        '11:15',
        '11:30',
        '11:45',
        '12:00',
        '12:10',
      ])
      expect(options.every((option) => option.available)).toBe(true)
    })
  })
})

describe('getStartOptions with off-grid bookings', () => {
  it('offers the end of a booking as a start', () => {
    const bookings = [
      booking('a', '09:00', '10:10', TOMORROW),
      booking('b', '10:40', '11:30', TOMORROW),
    ]
    const options = getStartOptions({ date: TOMORROW, bookings, now: EARLY })
    const around = options.filter((option) => option.value >= '10:00' && option.value <= '10:30')
    expect(around).toEqual([
      { value: '10:00', available: false },
      { value: '10:10', available: true },
      { value: '10:15', available: false },
      { value: '10:30', available: false },
    ])
  })

  it("offers the edited booking's own off-grid start and end again", () => {
    const bookings = [booking('a', '13:10', '13:55', TOMORROW)]
    const context = { date: TOMORROW, bookings, editingId: 'a' }
    expect(getStartOptions({ ...context, now: EARLY })).toContainEqual({
      value: '13:10',
      available: true,
    })
    expect(getEndOptions({ ...context, start: '13:15' })).toContainEqual({
      value: '13:55',
      available: true,
    })
    // Only when editing: for others, 13:55 is the start of a free gap, not an end.
    expect(getStartOptions({ date: TOMORROW, bookings, now: EARLY })).not.toContainEqual(
      expect.objectContaining({ value: '13:10' }),
    )
  })

  it('ignores boundaries of bookings on other dates', () => {
    const options = getStartOptions({
      date: TOMORROW,
      bookings: [booking('x', '09:00', '10:10', TODAY)],
      now: EARLY,
    })
    expect(options.map((option) => option.value)).not.toContain('10:10')
  })
})

describe('invariant: the agenda and the time pickers agree', () => {
  type Day = { date: string; bookings: Booking[]; now: Date; editingId?: string }
  type Scenario = Day & { name: string }

  /** Every free slot's start is an available start, and its longest end an available end. */
  const expectFreeSlotsPickable = ({ date, bookings, now, editingId }: Day, label = '') => {
    const startOptions = getStartOptions({ date, bookings, now, editingId })
    for (const slot of getFreeSlots({ date, bookings, now })) {
      expect(
        startOptions.find((option) => option.value === slot.start),
        `${label} start ${slot.start}`,
      ).toEqual({ value: slot.start, available: true })

      const longestEnd = minutesToTime(
        Math.min(timeToMinutes(slot.end), timeToMinutes(slot.start) + MAX_DURATION_MINUTES),
      )
      const endOptions = getEndOptions({ date, start: slot.start, bookings, editingId })
      expect(
        endOptions.find((option) => option.value === longestEnd),
        `${label} end ${longestEnd} for start ${slot.start}`,
      ).toEqual({ value: longestEnd, available: true })
    }
  }

  /** The reverse: every range the pickers allow lies inside one free slot. */
  const expectPickableRangesFree = ({ date, bookings, now }: Day, label = '') => {
    const slots = getFreeSlots({ date, bookings, now })
    const inSlot = (start: string, end: string) =>
      slots.some(
        (slot) =>
          timeToMinutes(slot.start) <= timeToMinutes(start) &&
          timeToMinutes(end) <= timeToMinutes(slot.end),
      )

    const starts = valuesWhere(getStartOptions({ date, bookings, now }), true)
    for (const start of starts) {
      const ends = valuesWhere(getEndOptions({ date, start, bookings }), true)
      expect(ends.length, `${label} ends for ${start}`).toBeGreaterThan(0)
      for (const end of ends) {
        expect(inSlot(start, end), `${label} ${start}–${end} is not in a free slot`).toBe(true)
      }
    }
  }

  const scenarios: Scenario[] = [
    { name: 'empty future day', date: TOMORROW, bookings: [], now: EARLY },
    {
      name: 'off-grid gap of exactly 30 minutes',
      date: TOMORROW,
      bookings: [
        booking('a', '09:00', '10:10', TOMORROW),
        booking('b', '10:40', '11:30', TOMORROW),
      ],
      now: EARLY,
    },
    {
      name: 'off-grid gap longer than 2 hours',
      date: TOMORROW,
      bookings: [
        booking('a', '09:00', '10:10', TOMORROW),
        booking('b', '13:00', '14:00', TOMORROW),
      ],
      now: EARLY,
    },
    {
      name: 'today, mid-morning, off-grid bookings',
      date: TODAY,
      bookings: [booking('a', '11:05', '11:50'), booking('b', '13:20', '15:00')],
      now: at(10, 7),
    },
    {
      name: 'today, during an ongoing off-grid booking',
      date: TODAY,
      bookings: [booking('a', '10:00', '10:40')],
      now: at(10, 30),
    },
    {
      // Regression: the agenda rounded now up to 14:45 and hid the bookable 14:40–15:12.
      name: 'today, an off-grid booking ends between now and the next grid time',
      date: TODAY,
      bookings: [booking('a', '13:00', '14:40'), booking('b', '15:12', '17:16')],
      now: at(14, 36),
    },
    {
      // Regression: the agenda showed 17:00–19:00 as free.
      name: "another client's booking after working hours",
      date: TOMORROW,
      bookings: [
        booking('a', '09:00', '17:00', TOMORROW),
        booking('b', '19:00', '20:00', TOMORROW),
      ],
      now: EARLY,
    },
  ]

  it.each(scenarios)('every free slot can be picked: $name', (scenario) => {
    expect(getFreeSlots(scenario).length).toBeGreaterThan(0)
    expectFreeSlotsPickable(scenario)
  })

  it('every free slot can be picked in edit mode (the edited booking is free for itself)', () => {
    expectFreeSlotsPickable({
      date: TOMORROW,
      bookings: [
        booking('a', '10:00', '10:50', TOMORROW),
        booking('b', '11:20', '12:00', TOMORROW),
      ],
      now: EARLY,
      editingId: 'b',
    })
  })

  it.each(scenarios)('every pickable range is in a free slot: $name', (scenario) => {
    expectPickableRangesFree(scenario)
  })

  it('holds in both directions for random days with off-grid bookings', () => {
    // Small seeded PRNG (mulberry32), so a failure is reproducible.
    let seed = 20261221
    const random = () => {
      seed = (seed + 0x6d2b79f5) | 0
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    const randomInt = (min: number, max: number) => min + Math.floor(random() * (max - min + 1))

    for (let run = 0; run < 300; run++) {
      const date = random() < 0.7 ? TODAY : TOMORROW
      const now = at(randomInt(8, 18), randomInt(0, 59), randomInt(0, 59))
      const bookings: Booking[] = []
      let cursor = 9 * 60 + randomInt(0, 60)
      while (cursor + 30 <= 18 * 60) {
        const end = Math.min(cursor + randomInt(30, 120), 18 * 60)
        bookings.push(
          booking(`b${bookings.length}`, minutesToTime(cursor), minutesToTime(end), date),
        )
        cursor = end + randomInt(0, 90)
      }

      const day = { date, bookings, now }
      const label = `run ${run}: ${date} now ${now.toTimeString().slice(0, 8)} ${bookings
        .map((b) => `${b.start}–${b.end}`)
        .join(', ')} |`
      expectFreeSlotsPickable(day, label)
      expectPickableRangesFree(day, label)
    }
  })
})

describe('getFreeSlots', () => {
  it('returns the whole working day when nothing is booked', () => {
    expect(getFreeSlots({ date: TOMORROW, bookings: [], now: EARLY })).toEqual([
      { start: '09:00', end: '18:00' },
    ])
  })

  it('returns the gaps between unsorted bookings and ignores other dates', () => {
    const bookings = [
      booking('c', '17:45', '18:00', TOMORROW),
      booking('a', '10:00', '11:00', TOMORROW),
      booking('b', '11:00', '12:00', TOMORROW),
      booking('x', '13:00', '14:00', TODAY),
    ]
    expect(getFreeSlots({ date: TOMORROW, bookings, now: EARLY })).toEqual([
      { start: '09:00', end: '10:00' },
      { start: '12:00', end: '17:45' },
    ])
  })

  it('skips gaps shorter than the minimum duration', () => {
    const bookings = [
      booking('a', '09:00', '10:00', TOMORROW),
      booking('b', '10:15', '18:00', TOMORROW),
    ]
    expect(getFreeSlots({ date: TOMORROW, bookings, now: EARLY })).toEqual([])
  })

  it('starts today from now, rounded up to the grid', () => {
    expect(getFreeSlots({ date: TODAY, bookings: [], now: at(10, 7) })).toEqual([
      { start: '10:15', end: '18:00' },
    ])
  })

  it('starts today at an off-grid booking end that has not passed yet', () => {
    const bookings = [booking('a', '13:00', '14:40'), booking('b', '15:12', '17:16')]
    expect(getFreeSlots({ date: TODAY, bookings, now: at(14, 36) })).toEqual([
      { start: '14:40', end: '15:12' },
      { start: '17:16', end: '18:00' },
    ])
    expect(
      getFreeSlots({ date: TODAY, bookings: [booking('a', '15:00', '16:12')], now: at(16, 5) }),
    ).toEqual([{ start: '16:12', end: '18:00' }])
  })

  it('skips the rest of an ongoing booking today', () => {
    const bookings = [booking('a', '10:00', '11:00')]
    expect(getFreeSlots({ date: TODAY, bookings, now: at(10, 30) })).toEqual([
      { start: '11:00', end: '18:00' },
    ])
  })

  it('stays within working hours when another client has booked outside them', () => {
    const bookings = [
      booking('a', '07:00', '08:00', TOMORROW),
      booking('b', '10:00', '16:00', TOMORROW),
      booking('c', '19:00', '20:00', TOMORROW),
      booking('d', '21:00', '22:00', TOMORROW),
    ]
    expect(getFreeSlots({ date: TOMORROW, bookings, now: EARLY })).toEqual([
      { start: '09:00', end: '10:00' },
      { start: '16:00', end: '18:00' },
    ])
  })

  it('returns nothing late in the day or on past dates', () => {
    expect(getFreeSlots({ date: TODAY, bookings: [], now: at(17, 31) })).toEqual([])
    expect(getFreeSlots({ date: YESTERDAY, bookings: [], now: EARLY })).toEqual([])
  })

  it.each(['2027-02-30', ''])('returns nothing on an invalid date "%s"', (date) => {
    expect(getFreeSlots({ date, bookings: [], now: EARLY })).toEqual([])
  })
})

describe('sortByStart', () => {
  it('sorts by start without mutating the input', () => {
    const bookings = [booking('b', '12:00', '13:00'), booking('a', '09:00', '10:00')]
    expect(sortByStart(bookings).map((b) => b.id)).toEqual(['a', 'b'])
    expect(bookings.map((b) => b.id)).toEqual(['b', 'a'])
  })
})

describe('getBookingStatus / getBookingPermissions', () => {
  const meeting = booking('a', '10:00', '11:00')

  it('upcoming bookings can be edited and deleted', () => {
    expect(getBookingStatus(meeting, at(9, 59))).toBe('upcoming')
    expect(getBookingPermissions(meeting, at(9, 59))).toEqual({ canEdit: true, canDelete: true })
    expect(getBookingStatus(booking('b', '09:00', '10:00', TOMORROW), at(17))).toBe('upcoming')
  })

  it('ongoing bookings (from start, inclusive) can only be deleted', () => {
    expect(getBookingStatus(meeting, at(10, 0))).toBe('ongoing')
    expect(getBookingStatus(meeting, at(10, 59, 59))).toBe('ongoing')
    expect(getBookingPermissions(meeting, at(10, 30))).toEqual({ canEdit: false, canDelete: true })
  })

  it('ended bookings (from end, inclusive) are read-only', () => {
    expect(getBookingStatus(meeting, at(11, 0))).toBe('ended')
    expect(getBookingPermissions(meeting, at(11, 0))).toEqual({ canEdit: false, canDelete: false })
    expect(getBookingStatus(booking('b', '17:00', '18:00', YESTERDAY), at(8))).toBe('ended')
  })
})
