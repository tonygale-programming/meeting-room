import { delay, http, HttpResponse } from 'msw'
import { isRecord } from '../domain/guards'
import { getBookingPermissions, normalizeTitle, validateBooking } from '../domain/rules'
import { isValidDateKey } from '../domain/time'
import type { Booking, BookingInput, ValidationIssue } from '../domain/types'
import { findConcurrentBooking } from './demo/concurrentBooking'
import type { DemoState } from './demo/demoState'
import type { BookingStore } from './store'

type ErrorCode = 'VALIDATION' | 'CONFLICT' | 'NOT_FOUND' | 'FORBIDDEN' | 'INTERNAL'

type HandlerOptions = {
  /** Demo switches (simulated concurrent booking). */
  demo?: DemoState
}

// `*` matches any origin, so the handlers also work with VITE_API_BASE_URL set.
const COLLECTION = '*/api/bookings'
const ITEM = '*/api/bookings/:id'

/**
 * The mock bookings API. It validates every request on its own, using the same domain rules
 * as the UI, so the UI's checks are a convenience and never the only safeguard.
 */
export function createHandlers(store: BookingStore, { demo }: HandlerOptions = {}) {
  /**
   * Rule 8 demo: act as if another user had just booked part of the requested time.
   * Returns false (and stays armed) when no valid booking could have taken any of it.
   */
  const simulateConcurrentBooking = (booking: BookingInput): boolean => {
    if (!demo?.getSnapshot().simulateConflict) return false
    const other = findConcurrentBooking(booking, store.list(booking.date), new Date())
    if (!other) return false
    demo.update({ simulateConflict: false })
    store.save({ id: crypto.randomUUID(), ...other })
    return true
  }

  /** 400 if a rule other than overlap is broken, 409 if the only problem is an overlap. */
  const rejectInvalid = (booking: BookingInput, editingId?: string): Response | undefined => {
    const issues = validateBooking(booking, {
      bookings: store.list(booking.date),
      now: new Date(),
      editingId,
    })
    const ruleIssues = issues.filter((issue) => issue.code !== 'OVERLAP')
    const [firstRuleIssue] = ruleIssues
    if (firstRuleIssue) {
      return errorResponse(400, 'VALIDATION', firstRuleIssue.message, { issues: ruleIssues })
    }
    const overlap = issues.find(isOverlap)
    if (overlap) {
      return errorResponse(409, 'CONFLICT', overlap.message, {
        conflictingBooking: overlap.conflictingBooking,
      })
    }
    return undefined
  }

  /**
   * Validates the request. Only a valid request can trigger the simulated concurrent booking,
   * which then turns it into a real 409 through the normal overlap check.
   */
  const checkBooking = (booking: BookingInput, editingId?: string): Response | undefined => {
    const rejection = rejectInvalid(booking, editingId)
    if (rejection || !simulateConcurrentBooking(booking)) return rejection
    return rejectInvalid(booking, editingId)
  }

  return [
    http.get(COLLECTION, ({ request }) =>
      safely(async () => {
        await delay()
        const date = new URL(request.url).searchParams.get('date')
        if (!date || !isValidDateKey(date)) {
          return errorResponse(400, 'VALIDATION', 'Query parameter "date" must be YYYY-MM-DD.')
        }
        return HttpResponse.json(store.list(date))
      }),
    ),

    http.post(COLLECTION, ({ request }) =>
      safely(async () => {
        await delay()
        const parsed = parseCreateBody(await readJson(request))
        if ('error' in parsed) return errorResponse(400, 'VALIDATION', parsed.error)
        const { input } = parsed

        const rejection = checkBooking(input)
        if (rejection) return rejection

        const booking: Booking = { id: crypto.randomUUID(), ...input }
        store.save(booking)
        return HttpResponse.json(booking, { status: 201 })
      }),
    ),

    http.patch(ITEM, ({ request, params }) =>
      safely(async () => {
        await delay()
        const body = await readJson(request)
        // No `await` from here to `store.save`: a DELETE in between would be undone by the save.
        const existing = store.get(String(params.id))
        if (!existing) {
          return errorResponse(404, 'NOT_FOUND', 'This booking no longer exists.')
        }
        if (!getBookingPermissions(existing, new Date()).canEdit) {
          return errorResponse(
            403,
            'FORBIDDEN',
            "This booking has already started and can't be edited.",
          )
        }

        const changes = parseUpdateBody(body)
        if (!changes) {
          return errorResponse(400, 'VALIDATION', 'Body fields must be strings.')
        }
        if (changes.date !== undefined && changes.date !== existing.date) {
          return errorResponse(400, 'VALIDATION', "A booking can't be moved to another date.")
        }

        const title = changes.title === undefined ? existing.title : normalizeTitle(changes.title)
        const updated: Booking = {
          id: existing.id,
          date: existing.date,
          start: changes.start ?? existing.start,
          end: changes.end ?? existing.end,
          ...(title === undefined ? {} : { title }),
        }

        const rejection = checkBooking(updated, existing.id)
        if (rejection) return rejection

        store.save(updated)
        return HttpResponse.json(updated)
      }),
    ),

    http.delete(ITEM, ({ params }) =>
      safely(async () => {
        await delay()
        const existing = store.get(String(params.id))
        if (!existing) {
          return errorResponse(404, 'NOT_FOUND', 'This booking no longer exists.')
        }
        if (!getBookingPermissions(existing, new Date()).canDelete) {
          return errorResponse(
            403,
            'FORBIDDEN',
            "This booking has already ended and can't be deleted.",
          )
        }
        store.remove(existing.id)
        return new HttpResponse(null, { status: 204 })
      }),
    ),
  ]
}

function errorResponse(status: number, code: ErrorCode, message: string, details?: unknown) {
  return HttpResponse.json(
    { error: { code, message, ...(details === undefined ? {} : { details }) } },
    { status },
  )
}

/** Unexpected exceptions become a 500 with the standard error body. */
async function safely(resolve: () => Promise<Response>): Promise<Response> {
  try {
    return await resolve()
  } catch (error) {
    console.error('[mock api]', error)
    return errorResponse(500, 'INTERNAL', 'Something went wrong on the server. Please try again.')
  }
}

function isOverlap(issue: ValidationIssue): issue is Extract<ValidationIssue, { code: 'OVERLAP' }> {
  return issue.code === 'OVERLAP'
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    return undefined
  }
}

const isOptionalString = (value: unknown): value is string | undefined =>
  value === undefined || typeof value === 'string'

function parseCreateBody(body: unknown): { input: BookingInput } | { error: string } {
  if (!isRecord(body)) return { error: 'Body must be a JSON object.' }
  const { date, start, end, title } = body
  if (typeof date !== 'string' || typeof start !== 'string' || typeof end !== 'string') {
    return { error: 'Body must include date, start and end.' }
  }
  if (!isOptionalString(title)) return { error: 'Title must be a string.' }
  const normalizedTitle = normalizeTitle(title)
  return {
    input: {
      date,
      start,
      end,
      ...(normalizedTitle === undefined ? {} : { title: normalizedTitle }),
    },
  }
}

function parseUpdateBody(body: unknown): Partial<BookingInput> | undefined {
  if (!isRecord(body)) return undefined
  const { date, start, end, title } = body
  if (
    !isOptionalString(date) ||
    !isOptionalString(start) ||
    !isOptionalString(end) ||
    !isOptionalString(title)
  ) {
    return undefined
  }
  return { date, start, end, title }
}
