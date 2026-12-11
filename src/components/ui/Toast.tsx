// Toast — the app's shared, ephemeral status surface.
//
// Reason for existing: booking confirmation succeeded SILENTLY (the modal closed and the calendar
// just updated), and so did approve/reject and settings saves. A parent booking childcare — the
// single most consequential action on the platform — got no confirmation at all. This gives every
// success/status a small, announced, self-dismissing acknowledgement without blocking the page.
//
// Design: DESIGN_SYSTEM.md tokens (sage = success, terra = error), gentle spring per §Motion,
// bottom-anchored on mobile so it clears the thumb zone, top-right on larger screens.
import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { springGentle } from '../../lib/motion'
import { cn } from '../../lib/cn'
import { ToastContext, type ToastVariant } from './toast-context'

interface ToastItem {
  id: number
  message: string
  variant: ToastVariant
}

/** How long a success/info toast lingers before auto-dismissing. Errors never auto-dismiss. */
const TIMEOUT_MS = 5000

export function ToastProvider({
  children,
  timeoutMs = TIMEOUT_MS,
}: {
  children: React.ReactNode
  /** Override the auto-dismiss delay (tests use a short one). */
  timeoutMs?: number
}) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  // Monotonic id source. A ref, not state, so incrementing never triggers a render.
  const nextId = useRef(0)
  // Track timers so we can clear them on manual dismiss and on unmount (no setState-after-unmount).
  const timers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map())

  const dismiss = useCallback((id: number) => {
    const t = timers.current.get(id)
    if (t) {
      clearTimeout(t)
      timers.current.delete(id)
    }
    setToasts((list) => list.filter((x) => x.id !== id))
  }, [])

  // Start (or restart) a toast's auto-dismiss timer. Errors never get one: WCAG 2.2.1 — an error
  // that disappears on its own is gone before a screen-reader user or slow reader can act on it.
  const arm = useCallback(
    (id: number, variant: ToastVariant) => {
      if (variant === 'error') return
      const prev = timers.current.get(id)
      if (prev) clearTimeout(prev)
      timers.current.set(id, setTimeout(() => dismiss(id), timeoutMs))
    },
    [dismiss, timeoutMs],
  )

  // Pause while the user is hovering or has focus inside the toast; re-arm a full timer on leave.
  const pause = useCallback((id: number) => {
    const t = timers.current.get(id)
    if (t) {
      clearTimeout(t)
      timers.current.delete(id)
    }
  }, [])

  const show = useCallback(
    (message: string, variant: ToastVariant = 'success') => {
      const id = nextId.current++
      setToasts((list) => [...list, { id, message, variant }])
      arm(id, variant)
    },
    [arm],
  )

  // Clear any live timers if the provider itself unmounts.
  useEffect(() => {
    const map = timers.current
    return () => {
      map.forEach((t) => clearTimeout(t))
      map.clear()
    }
  }, [])

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      <ToastViewport toasts={toasts} onDismiss={dismiss} onPause={pause} onResume={arm} />
    </ToastContext.Provider>
  )
}

const VARIANT_STYLE: Record<ToastVariant, string> = {
  success: 'border-ll-sage bg-ll-sage-light text-ll-sage-deep',
  info: 'border-ll-warm-gray bg-white text-ll-ink',
  error: 'border-red-400 bg-white text-red-700',
}

const VARIANT_GLYPH: Record<ToastVariant, string> = {
  success: '✓',
  info: 'ℹ',
  error: '!',
}

function ToastViewport({
  toasts,
  onDismiss,
  onPause,
  onResume,
}: {
  toasts: ToastItem[]
  onDismiss: (id: number) => void
  onPause: (id: number) => void
  onResume: (id: number, variant: ToastVariant) => void
}) {
  const prefersReduced = useReducedMotion()
  const errors = toasts.filter((t) => t.variant === 'error')
  const others = toasts.filter((t) => t.variant !== 'error')
  const list = (items: ToastItem[]) => (
    <AnimatePresence initial={false}>
      {items.map((t) => (
        <ToastCard
          key={t.id}
          toast={t}
          reduced={!!prefersReduced}
          onDismiss={onDismiss}
          onPause={onPause}
          onResume={onResume}
        />
      ))}
    </AnimatePresence>
  )
  return (
    // Fixed, non-blocking: pointer-events only on the toasts themselves, not the empty column.
    // Two live regions (WCAG 4.1.3): errors go to role="alert" so they interrupt and are heard
    // right away; everything else stays polite so it never talks over the user.
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-4 sm:items-end">
      {/* Mounted only while an error exists: role="alert" announces on insertion, and an empty
          always-on alert region would read as a second "alert" on every page. */}
      {errors.length > 0 && (
        <div role="alert" aria-live="assertive" className="contents">
          {list(errors)}
        </div>
      )}
      <div role="status" aria-live="polite" className="contents">
        {list(others)}
      </div>
    </div>
  )
}

function ToastCard({
  toast: t,
  reduced,
  onDismiss,
  onPause,
  onResume,
}: {
  toast: ToastItem
  reduced: boolean
  onDismiss: (id: number) => void
  onPause: (id: number) => void
  onResume: (id: number, variant: ToastVariant) => void
}) {
  const motionProps = reduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15 } }
    : {
        initial: { opacity: 0, y: 16, scale: 0.96 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, y: 8, scale: 0.97 },
        transition: springGentle,
      }
  return (
    <motion.div
      layout={!reduced}
      {...motionProps}
      onMouseEnter={() => onPause(t.id)}
      onMouseLeave={() => onResume(t.id, t.variant)}
      onFocus={() => onPause(t.id)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onResume(t.id, t.variant)
      }}
      className={cn(
        'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-ll-card border-1.5 px-4 py-3 shadow-lift',
        VARIANT_STYLE[t.variant],
      )}
    >
      <span aria-hidden="true" className="mt-0.5 font-mono text-sm leading-none">
        {VARIANT_GLYPH[t.variant]}
      </span>
      <p className="flex-1 text-sm font-semibold">{t.message}</p>
      <button
        type="button"
        onClick={() => onDismiss(t.id)}
        aria-label="Dismiss"
        className="-mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-current/70 transition-colors hover:bg-black/5 hover:text-current focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-current"
      >
        <span aria-hidden="true" className="text-sm leading-none">✕</span>
      </button>
    </motion.div>
  )
}
