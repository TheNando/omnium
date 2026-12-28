/** Ink bar for how many of `total` are done. */
export function ProgressBar({
  label,
  done,
  total,
}: {
  label: string;
  done: number;
  total: number;
}) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      class="mt-2.5 h-3.5 overflow-hidden rounded-full border-2 border-ink bg-surface"
    >
      <div
        class="h-full bg-ink transition-[width] motion-reduce:transition-none"
        style={{ width: `${(done / total) * 100}%` }}
      />
    </div>
  );
}
