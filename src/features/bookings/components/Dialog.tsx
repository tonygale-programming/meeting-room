import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import styles from './Dialog.module.css'

/** The page's own messages: a late failure, and the last result announced to screen readers. */
export type PageMessages = {
  notice?: { message: string }
  /** A new id each time, so a message that repeats the last one is announced too. */
  announcement: { id: number; text: string }
}

type DialogProps = {
  labelledBy: string
  describedBy?: string
  className?: string
  messages: PageMessages
  onClose: () => void
  children: ReactNode
}

/**
 * A native modal `<dialog>`, open while mounted. Escape closes it through `onClose`, so the parent,
 * which owns the state, decides what happens and where focus goes.
 *
 * It covers the page and hides it from screen readers, so page messages that arrive while it is open
 * are repeated inside it. Older ones have been seen already.
 */
export function Dialog({
  labelledBy,
  describedBy,
  className,
  messages: { notice, announcement },
  onClose,
  children,
}: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [seen] = useState({ notice, announcement })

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
      {notice && notice !== seen.notice && (
        <p role="alert" className={styles.notice}>
          {notice.message}
        </p>
      )}
      {children}
      <p role="status" className="visually-hidden">
        {announcement.id !== seen.announcement.id && (
          <span key={announcement.id}>{announcement.text}</span>
        )}
      </p>
    </dialog>
  )
}
