import { motion } from 'framer-motion'
import { Card, CardLabel } from './ui'
import { useSpringIn } from '../lib/motion'
import { cn } from '../lib/cn'

/** Compact metric/summary card used across dashboards. Springs in on mount. */
export function SummaryCard({
  label,
  value,
  hint,
  accent,
}: {
  label: string
  value: React.ReactNode
  hint?: string
  accent?: boolean
}) {
  const springIn = useSpringIn()
  return (
    <motion.div {...springIn}>
      {/* Accent = the one highlight on a row, so it's a sage sticky note; the rest are paper. */}
      <Card surface={accent ? 'sage-note' : 'paper'}>
        <CardLabel>{label}</CardLabel>
        <p className="font-mono text-3xl font-medium leading-tight text-ll-ink">{value}</p>
        {/* Text on a note is always ink (DESIGN_SYSTEM.md §Sticky-note system). */}
        {hint && (
          <p className={cn('mt-1 text-sm', accent ? 'text-ll-ink' : 'text-ll-warm-gray')}>{hint}</p>
        )}
      </Card>
    </motion.div>
  )
}
