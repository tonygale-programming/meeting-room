import { QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { BookingsPage } from '../features/bookings/components/BookingsPage'
import { createQueryClient } from './queryClient'

export function App() {
  const [queryClient] = useState(createQueryClient)
  return (
    <QueryClientProvider client={queryClient}>
      <BookingsPage />
    </QueryClientProvider>
  )
}
