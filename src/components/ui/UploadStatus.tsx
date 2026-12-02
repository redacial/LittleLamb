// The progress line shown while a photo/video uploads in the background (D88). Announced politely
// to screen readers; tells the person the page isn't waiting on it.
export function UploadStatus({ pct, keepTabOpen = false }: { pct: number; keepTabOpen?: boolean }) {
  return (
    <p role="status" className="text-sm font-bold text-ll-sage-deep">
      Uploading… {pct}%
      <span className="block font-normal text-ll-ink">
        {keepTabOpen
          ? 'You can keep going — it’ll finish in the background. Just keep this tab open.'
          : 'You can keep going while it finishes.'}
      </span>
    </p>
  )
}
