import { useLayoutEffect, useRef, type ReactNode } from 'react'

type DialogProps = {
  labelledBy: string
  describedBy?: string
  className?: string
  onClose: () => void
  children: ReactNode
}

/**
 * A native modal `<dialog>`, open while mounted. Escape closes it through `onClose`, so the parent,
 * which owns the state, decides what happens and where focus goes.
 */
export function Dialog({ labelledBy, describedBy, className, onClose, children }: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  // A layout effect opens the dialog before the content's own effects move focus into it.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className={className}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      {children}
    </dialog>
  )
}
