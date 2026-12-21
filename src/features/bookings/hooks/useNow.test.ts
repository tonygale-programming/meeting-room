import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useNow } from './useNow'

afterEach(() => {
  vi.useRealTimers()
})

describe('useNow', () => {
  it('returns the current time and updates exactly as each minute begins', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 2, 10, 10, 59, 30))
    const { result } = renderHook(() => useNow())
    expect(result.current).toEqual(new Date(2026, 2, 10, 10, 59, 30))

    act(() => vi.advanceTimersByTime(29_999))
    expect(result.current).toEqual(new Date(2026, 2, 10, 10, 59, 30))

    act(() => vi.advanceTimersByTime(1))
    expect(result.current).toEqual(new Date(2026, 2, 10, 11, 0, 0))

    act(() => vi.advanceTimersByTime(60_000))
    expect(result.current).toEqual(new Date(2026, 2, 10, 11, 1, 0))
  })
})
