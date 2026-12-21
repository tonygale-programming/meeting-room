import { QueryClient } from '@tanstack/react-query'
import { isApiError } from '../api/http'

const MAX_QUERY_RETRIES = 2

/**
 * Retries only failures that can go away on their own (network, 5xx).
 * A 4xx answer won't change, and mutations are never retried automatically:
 * the user decides, after seeing the error.
 *
 * `networkMode: 'always'`: requests are sent even when the browser reports being offline, so an
 * unreachable server shows the error state with Retry instead of loading (or saving) forever.
 * `refetchOnReconnect` must then be set explicitly: TanStack Query turns it off by default in
 * 'always' mode. With it, stale queries (including failed ones) refetch when the connection
 * returns, so the list recovers by itself.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        networkMode: 'always',
        refetchOnReconnect: true,
        retry: (failureCount, error) =>
          failureCount < MAX_QUERY_RETRIES &&
          isApiError(error) &&
          (error.code === 'NETWORK' || error.code === 'INTERNAL'),
      },
      mutations: { networkMode: 'always', retry: false },
    },
  })
}
