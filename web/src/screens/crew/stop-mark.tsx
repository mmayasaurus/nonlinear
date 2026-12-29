/** The square of "Stop everything". Words always stand beside it. */
export function StopMark({ size = 10 }: { size?: number }) {
  return (
    <svg className="stop-mark" width={size} height={size} aria-hidden="true">
      <rect width={size} height={size} rx="2" />
    </svg>
  )
}
