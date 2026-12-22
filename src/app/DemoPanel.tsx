import { useQueryClient } from '@tanstack/react-query'
import { bookingKeys } from '../features/bookings/hooks/bookingKeys'
import { demoState, resetDemoData } from '../mocks/browser'
import { DemoControls } from '../mocks/demo/DemoControls'

/** Connects the demo controls to the mock backend and the app's cache. */
export function DemoPanel() {
  const queryClient = useQueryClient()
  return (
    <DemoControls
      demoState={demoState}
      onReset={() => {
        resetDemoData()
        void queryClient.invalidateQueries({ queryKey: bookingKeys.all })
      }}
    />
  )
}
