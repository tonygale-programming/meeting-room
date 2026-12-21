import { expect } from 'vitest'
import { ApiError } from '../api/http'

/** Awaits a promise that must reject with an ApiError and returns that error. */
export async function expectApiError(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  )
  expect(error).toBeInstanceOf(ApiError)
  return error as ApiError
}
