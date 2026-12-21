import { delay, http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { server } from '../mocks/node'
import { expectApiError } from '../test/errors'
import { ApiError, request } from './http'

describe('request', () => {
  it('sends JSON with query params and returns the parsed body', async () => {
    let received: unknown
    server.use(
      http.post('*/api/echo', async ({ request: req }) => {
        const url = new URL(req.url)
        received = {
          path: url.pathname,
          date: url.searchParams.get('date'),
          contentType: req.headers.get('Content-Type'),
          body: await req.json(),
        }
        return HttpResponse.json({ ok: true })
      }),
    )

    const result = await request('/api/echo', {
      method: 'POST',
      query: { date: '2026-12-21' },
      body: { title: 'Sync' },
    })

    expect(result).toEqual({ ok: true })
    expect(received).toEqual({
      path: '/api/echo',
      date: '2026-12-21',
      contentType: 'application/json',
      body: { title: 'Sync' },
    })
  })

  it('returns undefined for an empty body', async () => {
    server.use(http.delete('*/api/echo', () => new HttpResponse(null, { status: 204 })))
    await expect(request('/api/echo', { method: 'DELETE' })).resolves.toBeUndefined()
  })

  it('turns the standard error body into an ApiError', async () => {
    const details = { conflictingBooking: { id: 'a' } }
    server.use(
      http.get('*/api/echo', () =>
        HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'Taken.', details } },
          { status: 409 },
        ),
      ),
    )

    const error = await expectApiError(request('/api/echo'))
    expect(error).toMatchObject({ status: 409, code: 'CONFLICT', message: 'Taken.', details })
  })

  it.each([
    [400, 'VALIDATION'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [409, 'CONFLICT'],
    [500, 'INTERNAL'],
    [502, 'INTERNAL'],
  ] as const)('falls back to the status for a non-standard %i body', async (status, code) => {
    server.use(http.get('*/api/echo', () => new HttpResponse('<html>Oops</html>', { status })))

    const error = await expectApiError(request('/api/echo'))
    expect(error.status).toBe(status)
    expect(error.code).toBe(code)
    expect(error.message).not.toBe('')
  })

  it('ignores unknown error codes', async () => {
    server.use(
      http.get('*/api/echo', () =>
        HttpResponse.json({ error: { code: 'TEAPOT', message: 'No coffee' } }, { status: 418 }),
      ),
    )

    const error = await expectApiError(request('/api/echo'))
    expect(error.code).toBe('INTERNAL')
    expect(error.message).not.toBe('No coffee')
  })

  it('reports a failed connection as NETWORK', async () => {
    server.use(http.get('*/api/echo', () => HttpResponse.error()))

    const error = await expectApiError(request('/api/echo'))
    expect(error).toMatchObject({ status: 0, code: 'NETWORK' })
  })

  it('reports a connection that drops while the body is read as NETWORK', async () => {
    const brokenBody = new ReadableStream({
      start: (controller) => controller.error(new TypeError('terminated')),
    })
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(brokenBody, { status: 200 }))

    const error = await expectApiError(request('/api/echo'))
    expect(error).toMatchObject({ status: 0, code: 'NETWORK' })
  })

  it('rejects a successful response that is not JSON', async () => {
    server.use(http.get('*/api/echo', () => new HttpResponse('not json', { status: 200 })))

    const error = await expectApiError(request('/api/echo'))
    expect(error).toMatchObject({ status: 200, code: 'INTERNAL' })
  })

  it('rethrows cancellation as is, so it is not reported as an error', async () => {
    server.use(
      http.get('*/api/echo', async () => {
        await delay('infinite')
        return HttpResponse.json([])
      }),
    )
    const controller = new AbortController()

    const pending = request('/api/echo', { signal: controller.signal })
    controller.abort()

    const error = await pending.catch((reason: unknown) => reason)
    expect(error).not.toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ name: 'AbortError' })
  })
})
