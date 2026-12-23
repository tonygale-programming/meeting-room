import { useQueryClient } from '@tanstack/react-query'
import { bookingKeys } from '../features/bookings/hooks/bookingKeys'
import { demoState, resetDemoData } from '../mocks/browser'
import { DemoControls } from '../mocks/demo/DemoControls'

type DemoPanelProps = {
  /** Called after a reset, so the page can start over too. */
  onReset: () => void
}

/** Connects the demo controls to the mock backend and the app's cache. */
export function DemoPanel({ onReset }: DemoPanelProps) {
  const queryClient = useQueryClient()
  return (
    <DemoControls
      demoState={demoState}
      onReset={() => {
        demoState.reset()
        resetDemoData()
        void queryClient.invalidateQueries({ queryKey: bookingKeys.all })
        onReset()
      }}
    />
  )
}
