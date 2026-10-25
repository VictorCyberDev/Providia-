export default function Loading() {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-4 pt-2">
      <span className="sr-only">Loading your career picture</span>
      <div className="h-9 w-2/3 animate-pulse rounded-md bg-surface-3" />
      <div className="h-4 w-full max-w-xl animate-pulse rounded-md bg-surface-3" />
      <div className="mt-4 h-56 animate-pulse rounded-lg bg-surface-2" />
      <div className="h-40 animate-pulse rounded-lg bg-surface-2" />
    </div>
  );
}
