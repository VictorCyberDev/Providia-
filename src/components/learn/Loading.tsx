import { Skeleton } from "@/components/ui/States";

/** Meaningful loading states: the shape of the page that is about to appear, announced once to assistive technology. */
export function ReadingSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" className="mx-auto flex max-w-[720px] flex-col gap-5 px-5 pb-20 pt-8">
      <span className="sr-only">{label}</span>
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-10 w-4/5" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-11/12" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-3/4" />
    </div>
  );
}

export function CardsSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" className="mx-auto max-w-[1100px] px-5 pb-20 pt-8">
      <span className="sr-only">{label}</span>
      <Skeleton className="mb-6 h-10 w-2/3 max-w-md" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-44" />)}
      </div>
    </div>
  );
}
